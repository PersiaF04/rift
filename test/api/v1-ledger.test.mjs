import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { createMemoryLedgerStore, createPgLedgerStore, ledgerRoutes, narratePanel, weekOf } from '../../services/api/src/ledger/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('ledger-secret-ledger-secret-ledger-00', () => 0);
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const cleared = narratePanel({ eventId: 'e1', kind: 'rift.cleared', headline: 'Cleared: Desk', imageRef: 'redacted:proof-1', impact: true, slots: { title: 'Desk', xp: 30 } });
const ranked = narratePanel({ eventId: 'e2', kind: 'rank.changed', headline: 'Rank D', imageRef: null, impact: false, slots: { from: 'E', to: 'D' } });
const ledger = (id, weekId, playerId = 'p1') => ({ id, playerId, weekId, panels: [cleared, ranked], createdAt: '2026-12-06T22:00:00.000Z' });

test('weekOf is the Monday an ISO week starts on, across year ends; other ids pass through', () => {
  assert.equal(weekOf('2026-W49'), '2026-11-30');
  assert.equal(weekOf('2026-W01'), '2025-12-29');
  assert.equal(weekOf('2027-W01'), '2027-01-04');
  assert.equal(weekOf('2020-W53'), '2020-12-28');
  assert.equal(weekOf('week-7'), 'week-7');
});

test("GET /v1/ledger serves the caller's newest week in the app's shape, null before the first, 401 without a token", async () => {
  const store = createMemoryLedgerStore();
  await store.save(ledger('led-48', '2026-W48'));
  await store.save(ledger('led-49', '2026-W49'));
  await store.save(ledger('theirs', '2026-W50', 'p2'));
  return withV1(ledgerRoutes({ store, sessions }), async (call) => {
    const get = (headers) => call('/v1/ledger', { method: 'GET', headers });
    assert.deepEqual(await get(auth('p1')), { status: 200, body: { id: 'led-49', weekOf: '2026-11-30', status: 'ready', panels: [
      { id: 'e1', kind: 'rift_clear', title: 'Cleared: Desk', narration: cleared.narration, impact: cleared.impactLabel, redactedRef: 'redacted:proof-1' },
      { id: 'e2', kind: 'rank_up', title: 'Rank D', narration: ranked.narration },
    ] } });
    assert.deepEqual(await get(auth('p3')), { status: 200, body: null });
    assert.equal((await get({})).status, 401);
  });
});

test('postgres: createV1 mounts GET /v1/ledger for a signed-in player', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'ledger-wiring-secret-ledger-wiring-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { playerId, token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'ledger-anon-1' } }).then((r) => r.json());
  const get = () => fetch(url('/v1/ledger'), { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.equal(await get(), null);
  await createPgLedgerStore(db).save(ledger('led-w49', '2026-W49', playerId));
  assert.deepEqual([(await get()).id, (await get()).panels.length], ['led-w49', 2]);
});
