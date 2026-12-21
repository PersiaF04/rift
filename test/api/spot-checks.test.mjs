import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SPOT_CHECK_RATE, configureSampleRate, createMemorySpotCheckStore,
  decideSpotCheck, getSampleRate, maybeSampleProof,
} from '../../services/api/src/modules/households/spot-checks.ts';

const mk = (rolls = [0.1, 0.5]) => {
  let i = 0; let id = 0;
  return { store: createMemorySpotCheckStore(), now: () => 1_700_000_000_000, random: () => rolls[Math.min(i++, rolls.length - 1)], newId: () => `sc-${++id}` };
};

test('sample rate defaults, is configurable per household, and rejects invalid values', async () => {
  const deps = mk();
  assert.equal(await getSampleRate(deps, 'h1'), DEFAULT_SPOT_CHECK_RATE);
  await configureSampleRate(deps, 'h1', 0.5);
  assert.equal(await getSampleRate(deps, 'h1'), 0.5);
  assert.equal(await getSampleRate(deps, 'h2'), DEFAULT_SPOT_CHECK_RATE);
  for (const bad of [-0.01, 1.01, Number.NaN, Infinity]) await assert.rejects(() => configureSampleRate(deps, 'h1', bad), RangeError);
});

test('sampling honours rate 0, rate 1, boundary roll >= rate, and picks a non-submitter', async () => {
  const d0 = mk([0]); await configureSampleRate(d0, 'h1', 0);
  assert.deepEqual(await maybeSampleProof(d0, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k1' }), { sampled: false });
  const dSkip = mk([0.25, 0.01]); await configureSampleRate(dSkip, 'h1', 0.25);
  assert.deepEqual(await maybeSampleProof(dSkip, { householdId: 'h1', proofId: 'p2', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k2' }), { sampled: false });
  assert.deepEqual(await maybeSampleProof(dSkip, { householdId: 'h1', proofId: 'p2', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k2' }), { sampled: false });
  const d1 = mk([0.99, 0.6]); await configureSampleRate(d1, 'h1', 1);
  const res = await maybeSampleProof(d1, { householdId: 'h1', proofId: 'p3', submitterId: 'u1', memberIds: ['u1', 'u2', 'u3'], idempotencyKey: 'k3' });
  assert.equal(res.sampled, true);
  assert.equal(res.spotCheck.reviewerId, 'u3');
  assert.equal(res.spotCheck.status, 'pending');
});

test('solo household skips sampling; submitter is never assigned; sampling is idempotent per key and proof', async () => {
  const deps = mk([0, 0]);
  await configureSampleRate(deps, 'h1', 1);
  assert.deepEqual(await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p0', submitterId: 'u1', memberIds: ['u1'], idempotencyKey: 'k0' }), { sampled: false });
  const a = await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u1', 'u2'], idempotencyKey: 'k1' });
  const b = await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k1' });
  const c = await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k2' });
  assert.equal(a.sampled && b.sampled && c.sampled, true);
  assert.equal(a.spotCheck.reviewerId, 'u2');
  assert.equal(a.spotCheck.id, b.spotCheck.id);
  assert.equal(a.spotCheck.id, c.spotCheck.id);
});

test('only assigned reviewer can decide; concurrent decisions have one winner and retries are idempotent', async () => {
  const deps = mk([0, 0]);
  await configureSampleRate(deps, 'h1', 1);
  const s = await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u2'], idempotencyKey: 'k1' });
  assert.equal(s.sampled, true);
  assert.deepEqual(await decideSpotCheck(deps, { spotCheckId: s.spotCheck.id, reviewerId: 'u1', decision: 'confirmed', idempotencyKey: 'd0' }), { ok: false, code: 'forbidden' });
  const race = await Promise.all(['d1', 'd2', 'd3'].map((k, idx) => decideSpotCheck(deps, {
    spotCheckId: s.spotCheck.id, reviewerId: 'u2', decision: idx === 0 ? 'confirmed' : 'rejected', idempotencyKey: k,
  })));
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal(race.filter((r) => !r.ok && r.code === 'already_decided').length, 2);
  const win = race.find((r) => r.ok);
  assert.ok(win && win.ok);
  const replay = await decideSpotCheck(deps, { spotCheckId: s.spotCheck.id, reviewerId: 'u2', decision: 'confirmed', idempotencyKey: win.spotCheck.decideIdempotencyKey });
  assert.equal(replay.ok, true);
  assert.equal(replay.spotCheck.status, win.spotCheck.status);
});

test('self-spot-check fails closed: store rejects reviewer = submitter and sampling never self-assigns', async () => {
  const store = createMemorySpotCheckStore();
  const base = { id: 'x', householdId: 'h1', proofId: 'p9', submitterId: 'u1', reviewerId: 'u1', status: 'pending', note: null,
    sampleIdempotencyKey: 'k9', decideIdempotencyKey: null, createdAt: 0, decidedAt: null };
  await assert.rejects(store.insert(base), /reviewer_id <> submitter_id/);
  assert.equal(await store.findSample('k9', 'p9'), null);
  const deps = mk([0, 0]);
  await configureSampleRate(deps, 'h1', 1);
  const s = await maybeSampleProof(deps, { householdId: 'h1', proofId: 'p1', submitterId: 'u1', memberIds: ['u1', 'u1'], idempotencyKey: 'k1' });
  assert.deepEqual(s, { sampled: false });
});
