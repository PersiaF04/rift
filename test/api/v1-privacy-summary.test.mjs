import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { privacySummary, privacySummaryRoutes } from '../../services/api/src/privacy/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('privacy-secret-privacy-secret-000000', () => 0);
const PATH = '/v1/privacy/summary';
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });

test('the summary reads like the replay provider: handle and rank, counts, and no household key without one', () => {
  assert.deepEqual(privacySummary({ handle: 'mira', redactedProofCount: 3, householdName: 'Flat 4' }, 'D'),
    { profile: '@mira, Rank D', redactedProofCount: 3, householdName: 'Flat 4', auditRowCount: 0 });
  assert.deepEqual(privacySummary({ handle: null, redactedProofCount: 0, householdName: null }, 'E'),
    { profile: 'none', redactedProofCount: 0, auditRowCount: 0 });
});

test('GET answers the caller’s own summary, 404 for an unknown player and 401 without a token', () => {
  const asked = [];
  const facts = { async read(p) { asked.push(p); return { handle: 'mira', redactedProofCount: 1, householdName: null }; } };
  const progress = { async read(p) { return p === 'p1' ? { rank: 'C' } : null; } };
  return withV1(privacySummaryRoutes({ facts, progress, sessions }), async (call) => {
    assert.deepEqual(await call(PATH, { method: 'GET', headers: auth('p1') }),
      { status: 200, body: { profile: '@mira, Rank C', redactedProofCount: 1, auditRowCount: 0 } });
    assert.equal((await call(PATH, { method: 'GET', headers: auth('ghost') })).status, 404);
    assert.equal((await call(PATH, { method: 'GET' })).status, 401);
    assert.deepEqual(asked, ['p1'], 'facts are read only for a known player');
  });
});

test('postgres: createV1 mounts the summary; only the caller’s proofs with frames and their open household count', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'privacy-wiring-secret-privacy-wiring' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const signIn = (key) => fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': key } }).then((r) => r.json());
  const me = await signIn('privacy-anon-1');
  const other = await signIn('privacy-anon-2');
  const get = () => fetch(url(PATH), { headers: { authorization: `Bearer ${me.token}` } }).then((r) => r.json());
  assert.deepEqual(await get(), { profile: 'none', redactedProofCount: 0, auditRowCount: 0 });

  await db.query("INSERT INTO player_profiles (player_id, handle, timezone, energy_pattern, updated_at) VALUES ($1, 'mira', 'Europe/London', 'evening', now())", [me.playerId]);
  const proof = (id, player) => db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key) VALUES ($1, $2, 'rift-sink', 'dishes', 2, $1)", [id, player]);
  await proof('pr-1', me.playerId); await proof('pr-2', me.playerId); await proof('pr-3', other.playerId);
  for (const [sha, id] of [['a', 'pr-1'], ['b', 'pr-1'], ['c', 'pr-3']]) await db.query('INSERT INTO proof_frames (sha256, proof_id) VALUES ($1, $2)', [sha, id]);
  const house = async (id, name, closed) => {
    await db.query('INSERT INTO households (id, name, closed_at) VALUES ($1, $2, $3)', [id, name, closed ? new Date() : null]);
    await db.query('INSERT INTO members (household_id, player_id) VALUES ($1, $2)', [id, me.playerId]);
  };
  await house('00000000-0000-4000-8000-000000000001', 'Old flat', true);
  await house('00000000-0000-4000-8000-000000000002', 'Flat 4', false);
  // pr-2 has no uploaded frame and pr-3 is another player's; the closed household is skipped.
  assert.deepEqual(await get(), { profile: '@mira, Rank E', redactedProofCount: 1, householdName: 'Flat 4', auditRowCount: 0 });
});
