import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEchoes } from '@rift/rules';
import { createPgPlayHistory } from '../../services/api/src/modules/progression/index.ts';
import { freshDb, skip } from './helper.mjs';

async function withHistory(fn) {
  const { db, done } = await freshDb();
  try {
    await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now()), ('p2', 'anonymous', now())");
    const proof = (id, player, rift, type, effort) => db.query(
      `INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, status) VALUES ($1, $2, $3, $4, $5, $1, 'approved')`,
      [id, player, rift, type, effort]);
    const grant = (id, player, at) => db.query(
      "INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, 40, 'verdict', $3)", [id, player, at]);
    const trial = (id, status, passedAt) => db.query(
      `INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
       VALUES ($1, 'p1', 'E', 'D', $2, $1, '2026-12-01T00:00Z', '2026-12-08T00:00Z', $3)`, [id, status, passedAt]);
    await proof('pf-late', 'p1', 'kitchen-wipe', 'chore', 3);
    await proof('pf-early', 'p1', 'desk-clear', 'chore', 1);
    await proof('pf-unpaid', 'p1', 'bins-out', 'chore', 2);
    await proof('pf-other', 'p2', 'desk-clear', 'chore', 1);
    await grant('pf-late', 'p1', '2026-12-03T21:30:00Z');
    await grant('pf-early', 'p1', '2026-12-02T06:15:00Z');
    await grant('pf-other', 'p2', '2026-12-01T09:00:00Z');
    await trial('trial-passed', 'passed', '2026-12-04T10:00:00Z');
    await trial('trial-open', 'open', null);
    await fn(createPgPlayHistory(db));
  } finally { await done(); }
}

test('a player\'s paid clears and passed trials come back oldest first', { skip }, () => withHistory(async (history) => {
  assert.deepEqual(await history.read('p1'), [
    { id: 'pf-early', kind: 'rift_clear', at: '2026-12-02T06:15:00.000Z', riftId: 'desk-clear', taskType: 'chore', effort: 1 },
    { id: 'pf-late', kind: 'rift_clear', at: '2026-12-03T21:30:00.000Z', riftId: 'kitchen-wipe', taskType: 'chore', effort: 3 },
    { id: 'trial-passed', kind: 'rank_trial_pass', at: '2026-12-04T10:00:00.000Z', rank: 'D' },
  ]);
}));

test('unpaid proofs, open trials and other players\' events are left out; an unknown player is null', { skip }, () => withHistory(async (history) => {
  const ids = (await history.read('p1')).map((e) => e.id);
  assert.equal(ids.includes('pf-unpaid') || ids.includes('trial-open') || ids.includes('pf-other'), false);
  assert.deepEqual((await history.read('p2')).map((e) => e.id), ['pf-other']);
  assert.equal(await history.read('ghost'), null);
}));

test('the history feeds the shared Echo rules: the first clear seals First Seal, the passed trial Trial Victor', { skip }, () => withHistory(async (history) => {
  assert.deepEqual(evaluateEchoes(await history.read('p1')), [
    { id: 'first-seal', momentIds: ['pf-early'] },
    { id: 'trial-victor', momentIds: ['trial-passed'] },
  ]);
}));
