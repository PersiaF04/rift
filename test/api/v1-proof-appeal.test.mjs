import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgProofLookup } from '../../services/api/src/modules/proof/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { freshDb, skip } from './helper.mjs';

const REJECTED = '00000000-0000-4000-8000-0000000000a1';
const PENDING = '00000000-0000-4000-8000-0000000000a2';
const HOUSE = '00000000-0000-4000-8000-0000000000b1';

test('postgres: the lookup reads the proof, maps intake states and adds the owner’s open household', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const proof = (id, status) => db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, 'p1', 'rift-sink', 'chore', 2, $1, $2)", [id, status]);
  await proof(REJECTED, 'rejected');
  await proof(PENDING, 'awaiting_confirmation');
  const lookup = createPgProofLookup(db);
  assert.deepEqual(await lookup.find(REJECTED), { proofId: REJECTED, playerId: 'p1', status: 'rejected', taskType: 'chore', effort: 2 });
  assert.equal((await lookup.find(PENDING)).status, 'pending_verification', 'only a rejected proof can be appealed');
  assert.equal(await lookup.find('00000000-0000-4000-8000-0000000000ff'), null);
  await db.query("INSERT INTO households (id, name) VALUES ($1, 'Flat 4')", [HOUSE]);
  await db.query("INSERT INTO members (household_id, player_id) VALUES ($1, 'p1')", [HOUSE]);
  assert.equal((await lookup.find(REJECTED)).householdId, HOUSE);
  await db.query('UPDATE households SET closed_at = now() WHERE id = $1', [HOUSE]);
  assert.equal((await lookup.find(REJECTED)).householdId, undefined, 'a closed household routes to the council');
});

test('postgres: createV1 mounts the app’s POST /v1/proofs/:id/appeal; a retry replays, and the appeal is listed', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'appeal-wiring-secret-appeal-wiring-0' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token, playerId } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'appeal-anon-1' } }).then((r) => r.json());
  await db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, $2, 'rift-sink', 'chore', 2, 'k', 'rejected')", [REJECTED, playerId]);
  const bearer = { authorization: `Bearer ${token}` };
  const appeal = () => fetch(url(`/v1/proofs/${REJECTED}/appeal`), { method: 'POST', headers: { ...bearer, 'idempotency-key': 'appeal-key-1' } });
  const first = await appeal();
  const body = await first.json();
  assert.deepEqual([first.status, body.proofId, body.status, body.route], [201, REJECTED, 'open', 'council']);
  const again = await appeal();
  assert.deepEqual([again.status, (await again.json()).appealId], [200, body.appealId]);
  const list = await fetch(url('/v1/appeals'), { headers: bearer }).then((r) => r.json());
  assert.deepEqual(list.map((a) => a.appealId), [body.appealId]);
  assert.equal((await fetch(url(`/v1/appeals/${body.appealId}`), { headers: bearer })).status, 200);
});
