import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import {
  UNTITLED_RIFT, appealListRoutes, createMemoryAppealStore, createPgAppealStore, decideAppeal, proofRiftTitles, raiseAppeal,
} from '../../services/api/src/modules/proof/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('appeals-secret-appeals-secret-appeal', () => 0);
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const proof = (proofId, playerId) => ({ proofId, playerId, status: 'rejected', taskType: 'chore', effort: 2 });
const T0 = Date.UTC(2026, 11, 5, 10);

test("GET /v1/appeals lists the caller's appeals in the app's AppealItem shape, newest change first", async () => {
  let t = T0, n = 0;
  const store = createMemoryAppealStore();
  const deps = { store, now: () => t, id: () => `ap-${++n}` };
  const raise = (proofId, playerId) => raiseAppeal(deps, { proof: proof(proofId, playerId), playerId, idempotencyKey: `k-${proofId}`, route: 'council' });
  await raise('pf-sink', 'p1'); await raise('pf-floor', 'p1'); await raise('pf-desk', 'p1'); await raise('theirs', 'p2');
  t += 60_000;
  await decideAppeal(deps, { appealId: 'ap-1', outcome: 'overturned', deciderId: 'c1', deciderKind: 'council', reason: 'Same sink, now empty.' });
  t += 60_000;
  await decideAppeal(deps, { appealId: 'ap-2', outcome: 'upheld', deciderId: 'c1', deciderKind: 'council', reason: 'Clothes in the corner.' });
  const asked = [];
  const titles = async (ids) => { asked.push(ids); return new Map([['pf-sink', 'Empty the sink'], ['pf-floor', 'Clear the floor']]); };
  return withV1(appealListRoutes({ store, titles, sessions }), async (call) => {
    const get = (headers) => call('/v1/appeals', { method: 'GET', headers });
    assert.deepEqual(await get(auth('p1')), { status: 200, body: [
      // Upheld: the reason, no XP key. Overturned: the reason and the XP paid. Open: neither, and no known title.
      { appealId: 'ap-2', proofId: 'pf-floor', riftTitle: 'Clear the floor', status: 'upheld', reason: 'Clothes in the corner.', updatedAt: '2026-12-05T10:02:00.000Z' },
      { appealId: 'ap-1', proofId: 'pf-sink', riftTitle: 'Empty the sink', status: 'overturned', reason: 'Same sink, now empty.', xpAwarded: (await store.get('ap-1')).xpAwarded, updatedAt: '2026-12-05T10:01:00.000Z' },
      { appealId: 'ap-3', proofId: 'pf-desk', riftTitle: UNTITLED_RIFT, status: 'open', updatedAt: '2026-12-05T10:00:00.000Z' },
    ] });
    assert.deepEqual(asked, [['pf-floor', 'pf-sink', 'pf-desk']]);
    // No appeals yet: an empty list, and no title lookup.
    assert.deepEqual(await get(auth('p3')), { status: 200, body: [] });
    assert.equal(asked.length, 1);
    assert.equal((await get({})).status, 401);
  });
});

test('proofRiftTitles maps proof to Rift to title and leaves out unknown Rifts', async () => {
  const titles = proofRiftTitles(async () => new Map([['pf-1', 'r-sink'], ['pf-2', 'r-custom']]), async () => new Map([['r-sink', 'Empty the sink']]));
  assert.deepEqual([...await titles(['pf-1', 'pf-2', 'pf-3'])], [['pf-1', 'Empty the sink']]);
});

test('postgres: createV1 mounts GET /v1/appeals with the catalogue title of the proof\'s Rift', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'appeals-wiring-secret-appeals-wiring' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { playerId, token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'appeals-anon-1' } }).then((r) => r.json());
  const get = () => fetch(url('/v1/appeals'), { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.deepEqual(await get(), []);
  await db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ('pf-pg', $1, 'kitchen-wipe-counters', 'chore', 1, 'k-pf', 'rejected')", [playerId]);
  const deps = { store: createPgAppealStore(db), now: () => T0, id: () => 'ap-pg' };
  await raiseAppeal(deps, { proof: { ...proof('pf-pg', playerId), effort: 1 }, playerId, idempotencyKey: `${playerId}:k-ap`, route: 'council' });
  assert.deepEqual(await get(), [{ appealId: 'ap-pg', proofId: 'pf-pg', riftTitle: 'Wipe kitchen counters and hob', status: 'open', updatedAt: '2026-12-05T10:00:00.000Z' }]);
});
