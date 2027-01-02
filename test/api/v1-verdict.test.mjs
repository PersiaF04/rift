import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { NO_REASON, createPgAppealStore, createPgVerdictReader, decideAppeal, raiseAppeal, toAppVerdict, verdictRoutes } from '../../services/api/src/modules/proof/index.ts';
import { loadMigrations, runMigrations } from '../../services/api/src/db/migrate.ts';
import { createPgTrialStore, recordTrialProof } from '../../services/api/src/modules/progression/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { createPgVerdictSink } from '../../services/workers/src/verdict-sink.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('verdict-secret-verdict-secret-verdi', () => 0);
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
/** Player p1 with approved proofs pf-a and pf-b and an open E to D trial tr-1 of two tasks. */
async function seedTrial(db) {
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'claimed', now())");
  for (const id of ['pf-a', 'pf-b']) {
    await db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, 'p1', 'r', 'chore', 2, $1, 'approved')", [id]);
  }
  const store = createPgTrialStore(db);
  await store.tx('p1', () => store.saveTrial({
    id: 'tr-1', playerId: 'p1', fromRank: 'E', targetRank: 'D', status: 'open', startKey: 'k-tr', startedAt: Date.now(),
    expiresAt: Date.now() + 60_000, passedAt: null,
    tasks: [{ id: 't1', taskType: 'chore', effort: 2, status: 'pending', proofId: null }, { id: 't2', taskType: 'study', effort: 2, status: 'pending', proofId: null }],
  }));
}
const row = (over = {}) => ({ proofId: 'pf-1', playerId: 'p1', status: 'pending_verification', reason: null, xpAwarded: 0, appeal: null, ...over });

test('a proof still being judged or awaiting a housemate reads as pending verification', () => {
  for (const status of ['pending_verification', 'awaiting_confirmation']) {
    assert.deepEqual(toAppVerdict(row({ status })), { proofId: 'pf-1', status: 'pending_verification' });
  }
});

test('an approval carries the XP its verdict paid', () => {
  assert.deepEqual(toAppVerdict(row({ status: 'approved', xpAwarded: 40 })), { proofId: 'pf-1', status: 'approved', xpAwarded: 40 });
});

test('the proof that passed a Rank Trial names the rank it reached, also when an appeal paid it', () => {
  assert.deepEqual(toAppVerdict(row({ status: 'approved', xpAwarded: 40, rankUp: 'D' })), { proofId: 'pf-1', status: 'approved', xpAwarded: 40, rankUp: 'D' });
  const overturned = row({ status: 'rejected', rankUp: 'C', appeal: { appealId: 'ap-1', status: 'overturned', xpAwarded: 25 } });
  assert.deepEqual(toAppVerdict(overturned), { proofId: 'pf-1', status: 'approved', xpAwarded: 25, rankUp: 'C' });
  // A rank is never announced on a verdict the player didn't get.
  assert.deepEqual(toAppVerdict(row({ status: 'pending_verification', rankUp: 'D' })), { proofId: 'pf-1', status: 'pending_verification' });
  assert.equal('rankUp' in toAppVerdict(row({ status: 'approved', rankUp: null })), false);
});

test("a rejection shows the judge's reason, or a fallback, and is always appealable", () => {
  assert.deepEqual(toAppVerdict(row({ status: 'rejected', reason: 'The sink is still full.' })),
    { proofId: 'pf-1', status: 'rejected', reason: 'The sink is still full.', appealable: true });
  assert.deepEqual(toAppVerdict(row({ status: 'rejected' })), { proofId: 'pf-1', status: 'rejected', reason: NO_REASON, appealable: true });
});

test('an open or upheld appeal keeps the rejection and names the appeal; an overturned one reads as approved', () => {
  const appealed = (status, xpAwarded = 0) => row({ status: 'rejected', reason: 'Wrong desk.', appeal: { appealId: 'ap-1', status, xpAwarded } });
  for (const status of ['open', 'upheld']) {
    assert.deepEqual(toAppVerdict(appealed(status)), { proofId: 'pf-1', status: 'rejected', reason: 'Wrong desk.', appealable: true, appealId: 'ap-1' });
  }
  assert.deepEqual(toAppVerdict(appealed('overturned', 25)), { proofId: 'pf-1', status: 'approved', xpAwarded: 25 });
});

test("GET /v1/proofs/:proofId/verdict answers only the proof's owner", async () => {
  const asked = [];
  const verdicts = { async find(id) { asked.push(id); return id === 'pf-1' ? row({ status: 'approved', xpAwarded: 40 }) : null; } };
  return withV1(verdictRoutes({ verdicts, sessions }), async (call) => {
    const get = (id, headers) => call(`/v1/proofs/${id}/verdict`, { method: 'GET', headers });
    assert.deepEqual(await get('pf-1', auth('p1')), { status: 200, body: { proofId: 'pf-1', status: 'approved', xpAwarded: 40 } });
    // Another player's proof looks exactly like one that does not exist.
    const notFound = { status: 404, body: { error: { code: 'proof_not_found', message: 'proof_not_found' } } };
    assert.deepEqual(await get('pf-1', auth('p2')), notFound);
    assert.deepEqual(await get('pf-none', auth('p1')), notFound);
    assert.equal((await get('pf-1', {})).status, 401);
    assert.deepEqual(asked, ['pf-1', 'pf-1', 'pf-none']);
  });
});

test('postgres: createV1 serves the verdict the sink wrote, then the appeal that overturned it', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'verdict-wiring-secret-verdict-wirin' }) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { playerId, token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'verdict-anon-1' } }).then((r) => r.json());
  const get = (id) => fetch(url(`/v1/proofs/${id}/verdict`), { headers: { authorization: `Bearer ${token}` } }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const seed = (id) => db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key) VALUES ($1, $2, 'r', 'chore', 2, $1)", [id, playerId]);
  await seed('pf-ok'); await seed('pf-no');
  assert.deepEqual(await get('pf-ok'), { status: 200, body: { proofId: 'pf-ok', status: 'pending_verification' } });

  const sink = createPgVerdictSink(db, () => 1_700_000_000_000);
  const verdict = (proofId, approved, reason) => sink.deliver({ messageId: `m-${proofId}`, proofId, approved, confidence: 0.9, vendorId: 'v1', reason });
  await verdict('pf-ok', true); await verdict('pf-no', false, 'The after photo shows a different desk.');
  const { rows: [paid] } = await db.query("SELECT xp FROM xp_grants WHERE proof_id = 'pf-ok'");
  assert.deepEqual(await get('pf-ok'), { status: 200, body: { proofId: 'pf-ok', status: 'approved', xpAwarded: paid.xp } });
  assert.deepEqual((await get('pf-no')).body, { proofId: 'pf-no', status: 'rejected', reason: 'The after photo shows a different desk.', appealable: true });

  const deps = { store: createPgAppealStore(db), now: () => 1_700_000_100_000, id: () => 'ap-pg' };
  const proof = { proofId: 'pf-no', playerId, status: 'rejected', taskType: 'chore', effort: 2 };
  await raiseAppeal(deps, { proof, playerId, idempotencyKey: `${playerId}:k-ap`, route: 'council' });
  assert.equal((await get('pf-no')).body.appealId, 'ap-pg');
  await decideAppeal(deps, { appealId: 'ap-pg', outcome: 'overturned', deciderId: 'c1', deciderKind: 'council', reason: 'Same desk, now clear.' });
  const { xpAwarded } = await deps.store.get('ap-pg');
  assert.ok(xpAwarded > 0);
  assert.deepEqual(await get('pf-no'), { status: 200, body: { proofId: 'pf-no', status: 'approved', xpAwarded } });
});

test('postgres: only the proof that passed its Rank Trial reads as a rank up', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'claimed', now())");
  for (const id of ['pf-a', 'pf-b', 'pf-plain']) {
    await db.query("INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, 'p1', 'r', 'chore', 2, $1, 'approved')", [id]);
  }
  const trials = { store: createPgTrialStore(db), now: () => Date.now() };
  const trial = {
    id: 'tr-1', playerId: 'p1', fromRank: 'E', targetRank: 'D', status: 'open', startKey: 'k-tr', startedAt: Date.now(),
    expiresAt: Date.now() + 60_000, passedAt: null,
    tasks: [{ id: 't1', taskType: 'chore', effort: 2, status: 'pending', proofId: null }, { id: 't2', taskType: 'study', effort: 2, status: 'pending', proofId: null }],
  };
  await trials.store.tx('p1', () => trials.store.saveTrial(trial));
  const reader = createPgVerdictReader(db);
  const rankUp = async (id) => (await reader.find(id)).rankUp;
  assert.equal((await recordTrialProof(trials, 'p1', 'tr-1', 't1', 'pf-a')).promoted, false);
  assert.equal(await rankUp('pf-a'), null, 'an open trial moves no rank');
  assert.equal((await recordTrialProof(trials, 'p1', 'tr-1', 't2', 'pf-b')).promoted, true);
  assert.equal(await rankUp('pf-b'), 'D');
  assert.equal(await rankUp('pf-a'), null, 'an earlier task of the passed trial did not move the rank');
  assert.equal(await rankUp('pf-plain'), null);
});

test('postgres: the passing proof reads as the rank up even when its transaction began before the earlier task', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await seedTrial(db);
  const store = createPgTrialStore(db);
  // The final task's transaction begins (fixing its now()) and then waits while the first task is approved.
  let release;
  const gate = new Promise((r) => { release = r; });
  const held = { ...db, tx: (fn, o) => db.tx(async (tx) => { await tx.query('SELECT 1'); await gate; return fn(tx); }, o) };
  const last = recordTrialProof({ store: createPgTrialStore(held), now: () => Date.now() }, 'p1', 'tr-1', 't2', 'pf-b');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await recordTrialProof({ store, now: () => Date.now() }, 'p1', 'tr-1', 't1', 'pf-a')).promoted, false);
  release();
  assert.equal((await last).promoted, true);
  const reader = createPgVerdictReader(db);
  assert.deepEqual([(await reader.find('pf-a')).rankUp, (await reader.find('pf-b')).rankUp], [null, 'D']);
});

test('postgres: the passing proof is stored with the pass, so tied approval times still name one proof', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await seedTrial(db);
  const deps = { store: createPgTrialStore(db), now: () => Date.now() };
  await recordTrialProof(deps, 'p1', 'tr-1', 't1', 'pf-a');
  await recordTrialProof(deps, 'p1', 'tr-1', 't2', 'pf-b');
  await db.query("UPDATE rank_trial_tasks SET approved_at = '2027-01-01T00:00:00Z' WHERE trial_id = 'tr-1'");
  const reader = createPgVerdictReader(db);
  assert.deepEqual([(await reader.find('pf-a')).rankUp, (await reader.find('pf-b')).rankUp], [null, 'D']);
});

test('postgres: trials passed before the column take their single latest task, and a tie names none', { skip }, async (t) => {
  const { db, done } = await freshDb({ migrate: false });
  t.after(done);
  const files = await loadMigrations();
  // Everything up to the column's migration (and its index, which needs the column) is already applied.
  await runMigrations(db, files.filter((f) => !f.name.startsWith('rank_trials_passing_proof')));
  const legacy = async (trial, times) => {
    await db.query(`INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
      VALUES ($1, 'p1', 'E', 'D', 'passed', $1, now(), now(), now())`, [trial]);
    for (const [i, time] of times.entries()) {
      await db.query("INSERT INTO rank_trial_tasks (trial_id, task_id, task_type, effort, proof_id, approved_at) VALUES ($1, $2, 'chore', 2, $3, $4)",
        [trial, `t${i + 1}`, `${trial}-pf${i + 1}`, time]);
    }
  };
  await legacy('tr-old', ['2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z']);
  await legacy('tr-tie', ['2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z']);
  await runMigrations(db, files);
  const { rows } = await db.query('SELECT id, passing_proof_id FROM rank_trials ORDER BY id');
  assert.deepEqual(rows.map((r) => [r.id, r.passing_proof_id]), [['tr-old', 'tr-old-pf2'], ['tr-tie', null]]);
});

test('postgres: a trial an older API passed without passing_proof_id still names its single latest task', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await seedTrial(db);
  const deps = { store: createPgTrialStore(db), now: () => Date.now() };
  await recordTrialProof(deps, 'p1', 'tr-1', 't1', 'pf-a');
  await recordTrialProof(deps, 'p1', 'tr-1', 't2', 'pf-b');
  // What an instance without the column's writer leaves behind once the backfill has already run.
  await db.query("UPDATE rank_trials SET passing_proof_id = NULL WHERE id = 'tr-1'");
  const reader = createPgVerdictReader(db);
  const ranks = async () => [(await reader.find('pf-a')).rankUp, (await reader.find('pf-b')).rankUp];
  assert.deepEqual(await ranks(), [null, 'D']);
  await db.query("UPDATE rank_trial_tasks SET approved_at = '2027-01-01T00:00:00Z' WHERE trial_id = 'tr-1'");
  assert.deepEqual(await ranks(), [null, null], 'a tie names no proof rather than two');
  await db.query("UPDATE rank_trials SET passing_proof_id = 'pf-a' WHERE id = 'tr-1'");
  assert.deepEqual(await ranks(), ['D', null], 'a stored passing proof wins over the fallback');
});
