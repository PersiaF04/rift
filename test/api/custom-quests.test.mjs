import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TASK_TYPES, MAX_TITLE_LENGTH, createVerificationGate, allowedProofKinds,
  validateCustomQuest, createMemoryCustomQuestStore, createCustomQuest,
} from '../../services/api/src/modules/quests-rota/index.ts';

const mk = (gated = []) => {
  let seq = 0;
  const store = createMemoryCustomQuestStore();
  return { store, deps: { store, gate: createVerificationGate(gated), now: () => 1_700_000_000_000, id: () => `q-${++seq}` } };
};
const base = (over = {}) => ({
  playerId: 'p1', title: 'Wipe kitchen counters', taskType: 'chore', effort: 1, proofKind: 'housemate', idempotencyKey: 'key-1', ...over,
});

test('gate defaults fail-closed: camera is not offered for any ungated task type', () => {
  const gate = createVerificationGate();
  for (const t of TASK_TYPES) {
    const kinds = allowedProofKinds(t, gate);
    assert.ok(!kinds.includes('camera'), `${t} should not offer camera`);
    assert.ok(kinds.includes('housemate'), `${t} should offer housemate`);
  }
  assert.deepEqual(allowedProofKinds('coding', gate), ['housemate', 'linked_service']);
  assert.deepEqual(allowedProofKinds('reading', gate), ['housemate', 'recall']);
  assert.deepEqual(allowedProofKinds('__proto__', gate), []);
});

test('gate offers camera only for task types that passed it', () => {
  const gate = createVerificationGate(['chore']);
  assert.deepEqual(allowedProofKinds('chore', gate), ['camera', 'housemate']);
  assert.ok(!allowedProofKinds('workout', gate).includes('camera'));
  assert.ok(!allowedProofKinds('coding', gate).includes('camera'));
});

test('cannot create a camera-proof quest for an ungated task type and nothing is stored', async () => {
  const { deps, store } = mk(['chore']);
  assert.deepEqual(await createCustomQuest(deps, base({ taskType: 'workout', proofKind: 'camera' })), { ok: false, reason: 'camera_not_gated' });
  assert.deepEqual(await store.listByPlayer('p1'), []);
});

test('can create a camera-proof quest when the task type passes the gate', async () => {
  const { deps, store } = mk(['chore']);
  const res = await createCustomQuest(deps, base({ proofKind: 'camera' }));
  assert.equal(res.ok, true);
  assert.equal(res.quest.proofKind, 'camera');
  assert.equal(res.quest.createdAt, new Date(1_700_000_000_000).toISOString());
  assert.equal((await store.listByPlayer('p1')).length, 1);
});

test('rejects disallowed proof kinds for a task type and invalid fields', () => {
  const gate = createVerificationGate(['chore']);
  const cases = [
    [{ taskType: 'chore', proofKind: 'linked_service' }, 'proof_kind_not_allowed'],
    [{ taskType: 'workout', proofKind: 'recall' }, 'proof_kind_not_allowed'],
    [{ playerId: '   ' }, 'invalid_player_id'],
    [{ title: '' }, 'invalid_title'],
    [{ title: 'x'.repeat(MAX_TITLE_LENGTH + 1) }, 'invalid_title'],
    [{ title: 'Wipe\u0000counters' }, 'invalid_title'],
    [{ taskType: 'unknown' }, 'invalid_task_type'],
    [{ effort: 4 }, 'invalid_effort'],
    [{ proofKind: 'magic' }, 'invalid_proof_kind'],
    [{ idempotencyKey: ' ' }, 'invalid_idempotency_key'],
  ];
  for (const [over, reason] of cases) assert.deepEqual(validateCustomQuest(base(over), gate), { ok: false, reason });
});

test('validation trims text fields and rejects non-string or non-integer values', () => {
  const gate = createVerificationGate();
  assert.deepEqual(validateCustomQuest(base({ playerId: ' p1 ', title: '  Dust shelves ', idempotencyKey: ' k ', effort: 3 }), gate),
    { ok: true, value: { playerId: 'p1', title: 'Dust shelves', taskType: 'chore', effort: 3, proofKind: 'housemate', idempotencyKey: 'k' } });
  assert.deepEqual(validateCustomQuest(base({ title: ' '.repeat(3) + 'x'.repeat(MAX_TITLE_LENGTH) + ' ' }), gate).ok, true);
  const cases = [[{ playerId: 7 }, 'invalid_player_id'], [{ title: null }, 'invalid_title'], [{ effort: '2' }, 'invalid_effort'], [{ effort: 1.5 }, 'invalid_effort'], [{ idempotencyKey: 1 }, 'invalid_idempotency_key'], [{ proofKind: 'camera' }, 'camera_not_gated']];
  for (const [over, reason] of cases) assert.deepEqual(validateCustomQuest(base(over), gate), { ok: false, reason });
});

test('idempotent create returns the first quest on retry without duplicating', async () => {
  const { deps, store } = mk();
  const a = await createCustomQuest(deps, base({ title: '  Read chapter 4  ', taskType: 'reading', proofKind: 'recall', idempotencyKey: 'k1' }));
  const b = await createCustomQuest(deps, base({ title: '  Read chapter 4  ', taskType: 'reading', proofKind: 'recall', idempotencyKey: 'k1' }));
  const c = await createCustomQuest(deps, base({ title: 'Solve two-sum', taskType: 'coding', proofKind: 'linked_service', idempotencyKey: 'k2' }));
  assert.equal(a.ok && b.ok && c.ok, true);
  assert.equal(a.quest.title, 'Read chapter 4');
  assert.deepEqual(a.quest, b.quest);
  assert.notEqual(a.quest.id, c.quest.id);
  assert.equal((await store.listByPlayer('p1')).length, 2);
});
