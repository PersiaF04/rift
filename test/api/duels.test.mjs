import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUEL_SETTLEMENT_ISOLATION, DUEL_TRANSITION_ISOLATION, applyDuelEvent, decideWinner, createWeeklyDuel, settleWeeklyDuel,
} from '../../services/api/src/modules/social/duels.ts';

function createMemoryDuelStore() {
  const duels = new Map(), byKey = new Map(), pairKeys = new Set(), results = new Map(), xp = new Map();
  const outbox = [], isolations = [];
  let tail = Promise.resolve();
  const pairKey = (w, a, b) => `${w}:${[a, b].sort().join(':')}`;
  const xpKey = (p, w) => `${w}:${p}`;

  return {
    outbox, isolations,
    setXp: (p, w, n) => { xp.set(xpKey(p, w), n); },
    async create(duel) {
      const existing = byKey.get(duel.idempotencyKey);
      if (existing) return { ...existing };
      const pk = pairKey(duel.weekKey, duel.challengerId, duel.opponentId);
      if (pairKeys.has(pk)) throw new Error('unique violation: weekly_duels pair');
      pairKeys.add(pk);
      const copy = { ...duel };
      duels.set(duel.id, copy);
      byKey.set(duel.idempotencyKey, copy);
      return { ...copy };
    },
    tx(isolation, fn) {
      isolations.push(isolation);
      const run = tail.then(() => fn({
        async lockDuel(id) { await Promise.resolve(); const d = duels.get(id); return d ? { ...d } : null; },
        async getResult(id) { const r = results.get(id); return r ? { ...r } : null; },
        async sumWeeklyXp(p, w) { await Promise.resolve(); return xp.get(xpKey(p, w)) ?? 0; },
        async saveResult(result) {
          if (results.has(result.duelId)) throw new Error('unique violation: duel_results');
          results.set(result.duelId, { ...result });
          duels.get(result.duelId).status = 'settled';
        },
        async saveLifecycle(d) { duels.set(d.id, { ...d }); },
        async enqueueOutbox(event) { outbox.push(event); },
      }));
      tail = run.then(() => {}, () => {});
      return run;
    },
  };
}

test('decideWinner is pure for challenger win, opponent win, and tie', () => {
  assert.deepEqual(decideWinner('a', 'b', 300, 120), { winnerId: 'a', outcome: 'challenger' });
  assert.deepEqual(decideWinner('a', 'b', 120, 300), { winnerId: 'b', outcome: 'opponent' });
  assert.deepEqual(decideWinner('a', 'b', 200, 200), { winnerId: null, outcome: 'tie' });
});

test('createWeeklyDuel is idempotent by client key and rejects self or duplicate pair', async () => {
  const deps = { store: createMemoryDuelStore(), now: () => 1000 };
  const input = { weekKey: '2026-W51', challengerId: 'p1', opponentId: 'p2', endsAt: 5000, idempotencyKey: 'k1' };
  const first = await createWeeklyDuel(deps, input);
  assert.equal((await createWeeklyDuel(deps, input)).id, first.id);
  await assert.rejects(createWeeklyDuel(deps, { ...input, opponentId: 'p1', idempotencyKey: 'k2' }), /self/);
  await assert.rejects(createWeeklyDuel(deps, { ...input, challengerId: 'p2', opponentId: 'p1', idempotencyKey: 'k3' }), /unique violation/);
});

test('duel race: concurrent settlements run at SERIALIZABLE and decide once', async () => {
  const store = createMemoryDuelStore();
  let t = 1000;
  const deps = { store, now: () => t };
  const duel = await createWeeklyDuel(deps, {
    weekKey: '2026-W51', challengerId: 'p1', opponentId: 'p2', endsAt: 5000, idempotencyKey: 'k-race',
  });
  await assert.rejects(settleWeeklyDuel(deps, duel.id), /pending, not active/);
  assert.equal((await applyDuelEvent(deps, duel.id, { type: 'accept', by: 'p2' })).ok, true);
  assert.deepEqual(store.isolations.splice(0), [DUEL_SETTLEMENT_ISOLATION, DUEL_TRANSITION_ISOLATION], 'the refused settle, then the accept');
  store.setXp('p1', '2026-W51', 420);
  store.setXp('p2', '2026-W51', 310);
  await assert.rejects(settleWeeklyDuel(deps, duel.id), /not ended/);

  t = 5000;
  const outcomes = await Promise.all([1, 2, 3, 4, 5].map(() => settleWeeklyDuel(deps, duel.id)));
  assert.equal(outcomes.filter((o) => o.decided).length, 1);
  assert.equal(store.outbox.length, 1);
  assert.equal(store.outbox[0].type, 'duel.decided');
  assert.ok(store.isolations.every((iso) => iso === DUEL_SETTLEMENT_ISOLATION));
  for (const { result } of outcomes) {
    assert.equal(result.winnerId, 'p1');
    assert.equal(result.isolation, 'SERIALIZABLE');
  }
  store.setXp('p2', '2026-W51', 999);
  const after = await settleWeeklyDuel(deps, duel.id);
  assert.equal(after.decided, false);
  assert.equal(after.result.winnerId, 'p1');
  assert.equal(store.outbox.length, 1);
});
