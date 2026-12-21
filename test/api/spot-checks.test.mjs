import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemorySpotCheckStore, configureSampleRate, maybeCreateSpotCheck, respondSpotCheck,
} from '../../services/api/src/modules/households/index.ts';

const members = [
  { playerId: 'ali', role: 'lead' },
  { playerId: 'sam', role: 'member' },
  { playerId: 'jo', role: 'member' },
];
const mk = (rolls = [0.1, 0.5]) => {
  let i = 0;
  return { store: createMemorySpotCheckStore(), now: () => 1_700_000_000_000, random: () => rolls[i++ % rolls.length] };
};

test('sample rate is configurable by lead, validated in [0, 1], and controls sampling', async () => {
  const deps = mk([0.4, 0.0]);
  assert.deepEqual(await configureSampleRate(deps, { householdId: 'h1', actorId: 'sam', members, sampleRate: 0.5 }), { ok: false, reason: 'forbidden' });
  await assert.rejects(() => configureSampleRate(deps, { householdId: 'h1', actorId: 'ali', members, sampleRate: 1.5 }), RangeError);
  assert.deepEqual(await configureSampleRate(deps, { householdId: 'h1', actorId: 'ali', members, sampleRate: 0.5 }), { ok: true, sampleRate: 0.5 });

  const hit = await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p1', proofOwnerId: 'ali', members });
  assert.ok(hit && hit.checkerId !== 'ali' && hit.status === 'pending');

  await configureSampleRate(deps, { householdId: 'h1', actorId: 'ali', members, sampleRate: 0 });
  assert.equal(await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p2', proofOwnerId: 'ali', members }), null);
});

test('never assigns proof owner and skips solo households', async () => {
  const deps = mk([0.0, 0.99]);
  assert.equal(await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p1', proofOwnerId: 'ali', members: [members[0]], sampleRate: 1 }), null);
  const sc = await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p2', proofOwnerId: 'ali', members, sampleRate: 1 });
  assert.ok(sc && (sc.checkerId === 'sam' || sc.checkerId === 'jo'));
});

test('self-check, non-member, and cross-household decisions fail closed', async () => {
  const deps = mk([0.0, 0.0]);
  const sc = await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p1', proofOwnerId: 'ali', members, sampleRate: 1 });
  assert.deepEqual(await respondSpotCheck(deps, { id: sc.id, householdId: 'h1', actorId: 'ali', members, decision: 'confirm', idempotencyKey: 'k1' }), { ok: false, reason: 'self_check' });
  assert.deepEqual(await respondSpotCheck(deps, { id: sc.id, householdId: 'h1', actorId: 'outsider', members, decision: 'confirm', idempotencyKey: 'k2' }), { ok: false, reason: 'forbidden' });
  assert.deepEqual(await respondSpotCheck(deps, { id: sc.id, householdId: 'h2', actorId: 'sam', members, decision: 'confirm', idempotencyKey: 'k3' }), { ok: false, reason: 'not_found' });
});

test('concurrent confirmations resolve to one winner and idempotency key replays safely', async () => {
  const deps = mk([0.0, 0.0]);
  const sc = await maybeCreateSpotCheck(deps, { householdId: 'h1', proofId: 'p1', proofOwnerId: 'ali', members, sampleRate: 1 });
  const [a, b] = await Promise.all([
    respondSpotCheck(deps, { id: sc.id, householdId: 'h1', actorId: 'sam', members, decision: 'confirm', idempotencyKey: 'k-sam' }),
    respondSpotCheck(deps, { id: sc.id, householdId: 'h1', actorId: 'jo', members, decision: 'question', idempotencyKey: 'k-jo' }),
  ]);
  const winners = [a, b].filter((r) => r.ok);
  const losers = [a, b].filter((r) => !r.ok);
  assert.equal(winners.length, 1);
  assert.equal(losers.length, 1);
  assert.equal(losers[0].reason, 'already_decided');

  const replay = await respondSpotCheck(deps, { id: sc.id, householdId: 'h1', actorId: winners[0].record.decidedBy, members, decision: winners[0].record.status === 'confirmed' ? 'confirm' : 'question', idempotencyKey: winners[0].record.decidedBy === 'sam' ? 'k-sam' : 'k-jo' });
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
});
