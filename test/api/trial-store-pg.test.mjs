import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgProgressReader, createPgTrialStore, getActiveTrial, recordTrialProof, startTrial } from '../../services/api/src/modules/progression/index.ts';
import { dbIdempotency, inIdempotentTx } from '../../services/api/src/idempotency.ts';
import { freshDb, skip } from './helper.mjs';

const NOW = 1_800_000_000_000;

async function withStore(fn, { xp = 600 } = {}) {
  const { db, done } = await freshDb();
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
    await db.query(`INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status)
      VALUES ('pf0', 'p1', 'r1', 'chore', 2, 'pf0', 'approved')`);
    await db.query("INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ('pf0', 'p1', $1, 'verdict', now())", [xp]);
    let clock = NOW, ids = 0;
    const deps = { store: createPgTrialStore(db), now: () => clock, newId: () => `trial-${++ids}` };
    await fn({ db, deps, tick: (ms) => { clock += ms; } });
  } finally { await done(); }
}

test('getPlayer derives rank and XP; an unknown player is null', { skip }, () => withStore(async ({ deps }) => {
  assert.deepEqual(await deps.store.getPlayer('p1'), { rank: 'E', totalXp: 600 });
  assert.equal(await deps.store.getPlayer('ghost'), null);
}));

test('a started trial round-trips and the same start key returns it', { skip }, () => withStore(async ({ deps }) => {
  const started = await startTrial(deps, 'p1', 'k1');
  assert.equal(started.ok, true);
  assert.deepEqual(await deps.store.findById(started.trial.id), started.trial);
  assert.deepEqual(await getActiveTrial(deps, 'p1'), started.trial);
  assert.deepEqual(await startTrial(deps, 'p1', 'k1'), started);
}));

test('concurrent starts with different keys leave one open trial', { skip }, () => withStore(async ({ db, deps }) => {
  const results = await Promise.all([startTrial(deps, 'p1', 'a'), startTrial(deps, 'p1', 'b')]);
  assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
  const open = await db.query("SELECT count(*)::int AS n FROM rank_trials WHERE player_id = 'p1' AND status = 'open'");
  assert.equal(open.rows[0].n, 1);
}));

test('passing every task promotes the rank and writes the outbox row once', { skip }, () => withStore(async ({ db, deps }) => {
  const { trial } = await startTrial(deps, 'p1', 'k1');
  const first = await recordTrialProof(deps, 'p1', trial.id, 't1', 'pf1');
  assert.deepEqual([first.ok, first.promoted, first.trial.tasks[0].status], [true, false, 'approved']);
  const last = await recordTrialProof(deps, 'p1', trial.id, 't2', 'pf2');
  assert.deepEqual([last.promoted, last.trial.status], [true, 'passed']);
  assert.equal((await deps.store.findById(trial.id)).status, 'passed');
  assert.equal((await createPgProgressReader(db, () => NOW).read('p1')).rank, 'D');
  assert.deepEqual(await recordTrialProof(deps, 'p1', trial.id, 't2', 'pf2'), { ok: true, trial: last.trial, promoted: false });
  const outbox = await db.query("SELECT payload FROM outbox WHERE topic = 'progression.rank_promoted'");
  assert.deepEqual(outbox.rows.map((r) => [r.payload.trialId, r.payload.toRank]), [[trial.id, 'D']]);
}));

test('a lapsed trial is stored as expired when next read', { skip }, () => withStore(async ({ deps, tick }) => {
  const { trial } = await startTrial(deps, 'p1', 'k1');
  tick(trial.expiresAt - NOW + 1);
  assert.equal(await getActiveTrial(deps, 'p1'), null);
  assert.equal((await deps.store.findById(trial.id)).status, 'expired');
}));

test('a player below the D threshold cannot start a trial', { skip }, () => withStore(async ({ deps }) => {
  assert.deepEqual(await startTrial(deps, 'p1', 'k1'), { ok: false, reason: 'below_threshold' });
}, { xp: 100 }));

test('equal passed_at stamps keep the highest passed rank, in the store and the progress reader', { skip }, () => withStore(async ({ db, deps }) => {
  for (const [id, from, target] of [['td', 'E', 'D'], ['tc', 'D', 'C']]) {
    await db.query(`INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
      VALUES ($1, 'p1', $2, $3, 'passed', $1, $4, $4, $4)`, [id, from, target, new Date(NOW)]);
  }
  assert.equal((await deps.store.getPlayer('p1')).rank, 'C');
  assert.equal((await createPgProgressReader(db, () => NOW).read('p1')).rank, 'C');
}));

test('a start commits with its Idempotency-Key reply, and a failed effect rolls both back', { skip }, () => withStore(async ({ db, deps }) => {
  const idem = dbIdempotency(db);
  const keyed = { ...deps, store: createPgTrialStore(inIdempotentTx(db)) };
  const count = async (sql) => (await db.query(sql)).rows[0].n;
  await assert.rejects(idem('trial p1', 'k0', async () => { await startTrial(keyed, 'p1', 'k0'); throw new Error('after the write'); }), /after the write/);
  assert.equal(await count("SELECT count(*)::int AS n FROM rank_trials WHERE player_id = 'p1'"), 0);
  assert.equal(await count("SELECT count(*)::int AS n FROM idempotency_keys WHERE key = 'k0'"), 0);
  const first = await idem('trial p1', 'k1', () => startTrial(keyed, 'p1', 'k1'));
  const replay = await idem('trial p1', 'k1', () => startTrial(keyed, 'p1', 'k1'));
  assert.deepEqual([first.replayed, replay.replayed, replay.response], [false, true, first.response]);
  assert.equal(await count("SELECT count(*)::int AS n FROM rank_trials WHERE player_id = 'p1'"), 1);
}));
