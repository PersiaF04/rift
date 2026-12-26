import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { createMemoryCustomQuestStore, createVerificationGate, questRoutes } from '../../services/api/src/modules/quests-rota/index.ts';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { DB_URL, freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('quests-secret-quests-secret-quests-0', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const NEW = { title: 'Read a chapter', kind: 'reading', effort: 2, cadence: 'weekly', proofKind: 'recall' };
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const deps = () => {
  let seq = 0;
  const store = createMemoryCustomQuestStore();
  return { store, routes: questRoutes({ store, gate: createVerificationGate(), sessions, now: () => AT, id: () => `q-${++seq}` }) };
};

test('POST /v1/quests answers 201 with the app\'s Rift, replays its key and adds one quest per key', () => {
  const { store, routes } = deps();
  return withV1(routes, async (call) => {
    const add = (body, key, player = 'p1') => call('/v1/quests', { body: JSON.stringify(body), headers: { ...auth(player), 'idempotency-key': key } });
    const rift = { id: 'q-1', title: 'Read a chapter', kind: 'reading', effort: 2, xpPreview: 30, proofKind: 'recall', sample: false };
    assert.deepEqual(await add(NEW, 'quest-key-1'), { status: 201, body: rift });
    assert.deepEqual(await add({ ...NEW, title: 'Something else' }, 'quest-key-1'), { status: 201, body: rift });
    assert.equal((await add({ ...NEW, kind: 'chore', proofKind: 'housemate', effort: 1 }, 'quest-key-2')).body.xpPreview, 10);
    await add(NEW, 'quest-key-1', 'p2');
    assert.deepEqual((await store.listByPlayer('p1')).map((q) => q.id), ['q-1', 'q-2']);
    assert.deepEqual((await store.listByPlayer('p2')).map((q) => q.playerId), ['p2']);
  });
});

test('POST /v1/quests needs a bearer token and a key; a bad body is a 422 with its reason and adds nothing', () => {
  const { store, routes } = deps();
  return withV1(routes, async (call) => {
    const add = (body, key, headers = auth('p1')) => call('/v1/quests', { body: JSON.stringify(body), headers: { ...headers, ...(key ? { 'idempotency-key': key } : {}) } });
    assert.equal((await add(NEW, 'quest-key-3', {})).status, 401);
    assert.deepEqual([(await add(NEW)).status, (await add(NEW)).body.error.code], [400, 'idempotency_key_required']);
    const cases = [[{ ...NEW, kind: 'study' }, 'invalid_quest'], [{ ...NEW, cadence: 'monthly' }, 'invalid_quest'], [null, 'invalid_quest'],
      [{ ...NEW, title: '  ' }, 'invalid_title'], [{ ...NEW, effort: 4 }, 'invalid_effort'], [{ ...NEW, proofKind: 'camera' }, 'camera_not_gated'],
      [{ ...NEW, proofKind: 'linked_service' }, 'proof_kind_not_allowed']];
    for (const [i, [body, code]] of cases.entries()) {
      const res = await add(body, `quest-bad-${i}`);
      assert.deepEqual([res.status, res.body.error.code], [422, code], JSON.stringify(body));
    }
    const nul = await add({ ...NEW, title: 'Read\u0000a chapter' }, 'quest-bad-nul');
    assert.deepEqual([nul.status, nul.body.error.code], [400, 'invalid_text'], 'the router refuses U+0000 before the route');
    assert.deepEqual(await store.listByPlayer('p1'), []);
  });
});

test('postgres: createV1 mounts POST /v1/quests on custom_quests, inside the idempotency transaction', { skip, timeout: 20_000 }, async (t) => {
  const { schema, done } = await freshDb();
  // One connection: an insert outside the key's transaction would wait forever for a second checkout.
  const db = createPgDb(DB_URL, { schema, max: 1 });
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'quests-wiring-secret-quests-wiring-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await db.close(); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const token = createSessionSigner('quests-wiring-secret-quests-wiring-0', () => AT).issue('p1');
  const headers = { authorization: `Bearer ${token}`, 'idempotency-key': 'quests-add-1', 'content-type': 'application/json' };
  const res = await fetch(url('/v1/quests'), { method: 'POST', headers, body: JSON.stringify(NEW) });
  const body = await res.json();
  assert.equal(res.status, 201);
  assert.deepEqual({ ...body, id: 'x' }, { id: 'x', title: 'Read a chapter', kind: 'reading', effort: 2, xpPreview: 30, proofKind: 'recall', sample: false });
  const { rows } = await db.query('SELECT id, title, task_type FROM custom_quests');
  assert.deepEqual(rows, [{ id: body.id, title: 'Read a chapter', task_type: 'reading' }]);
});
