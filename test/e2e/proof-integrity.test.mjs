import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { buildAuditQueue } from '../../apps/mobile/src/audit/sample.ts';
import { sealProof, submitProof } from '../../apps/mobile/src/lens/proof.ts';
import { isRedacted, redact } from '../../apps/mobile/src/lens/redact.ts';
import { createReplayLens } from '../../apps/mobile/src/providers/replay/ReplayLens.ts';
import { createReplayProvider } from '../../apps/mobile/src/providers/replay/ReplayProvider.ts';
import { afterSend, appealView, initialAppeal, verdictLines } from '../../apps/mobile/src/result/verdict.ts';
import { applyAward, xpFor } from '../../packages/rules/src/index.ts';
import { loadFixtures, loadReplay, requireRecordings } from '../../scripts/proof-eval/fixture.ts';
import { consumeNonce, createFakeVerifier, createMemoryNonceStore, issueNonce } from '../../services/api/src/modules/proof/index.ts';

const FIXTURES_DIR = fileURLToPath(new URL('../../fixtures/proof', import.meta.url));
const fsPort = { readFile: (p) => readFile(p, 'utf8') };

// Replay bridge: Devin capture + replay provider -> Claude nonce/attestation intake -> replay judging + @rift/rules XP.
function createIntegrityHarness({ playerId = 'p1', verifier = createFakeVerifier(), scenario = 'normal' } = {}) {
  const clock = { t: 1_700_000_000_000 };
  const nonceDeps = { store: createMemoryNonceStore(), now: () => clock.t, ttlMs: 300_000 };
  const base = createReplayProvider({ scenario, sleep: async () => {} });
  const receipts = new Map(), verdicts = new Map(), uploads = [];

  const provider = {
    ...base,
    getProofNonce: async (riftId) => ({ ok: true, value: await issueNonce(nonceDeps, playerId, riftId) }),
    async submitProof(submission, key) {
      uploads.push(submission);
      if (receipts.has(key)) return receipts.get(key);
      if (!submission.nonce || !submission.attestation) return { ok: false, error: { kind: 'invalid', message: 'missing_binding' } };
      const check = await verifier.verify(submission.attestation, submission.nonce);
      if (!check.ok) return { ok: false, error: { kind: 'invalid', message: check.reason } };
      if (!(await consumeNonce(nonceDeps, playerId, submission.riftId, submission.nonce))) {
        return { ok: false, error: { kind: 'invalid', message: 'nonce_rejected' } };
      }
      const res = await base.submitProof(submission, key);
      if (res.ok) {
        receipts.set(key, res);
        verdicts.set(res.value.proofId, { proofId: res.value.proofId, status: 'pending_verification', estimateSeconds: 30 });
      }
      return res;
    },
    getVerdict: async (proofId) => (verdicts.has(proofId) ? { ok: true, value: verdicts.get(proofId) } : base.getVerdict(proofId)),
  };
  return { clock, nonceDeps, provider, uploads, verdicts };
}

async function capturePair(lens, clock) {
  const [rawBefore, rawAfter] = [await lens.capture(), await lens.capture()];
  const before = (await redact({ ...rawBefore, capturedAt: new Date(clock.t).toISOString() }, lens.detect))?.frame ?? null;
  const after = (await redact({ ...rawAfter, capturedAt: new Date(clock.t + 1000).toISOString() }, lens.detect))?.frame ?? null;
  return { rawBefore, rawAfter, before, after };
}

test('happy path: capture, redaction, nonce+attestation intake, replay judge and server XP award', async () => {
  const [fixtures, replay] = await Promise.all([loadFixtures(FIXTURES_DIR, fsPort), loadReplay(`${FIXTURES_DIR}/replay.json`, fsPort)]);
  requireRecordings(fixtures, replay);

  const { clock, provider, verdicts } = createIntegrityHarness();
  const lens = createReplayLens(), riftId = 'rift-desk';
  const nonce = (await provider.getProofNonce(riftId)).value;
  const { before, after } = await capturePair(lens, clock);
  assert.ok(isRedacted(before) && isRedacted(after));

  const proof = await sealProof({
    riftId, nonce, before, after, now: new Date(clock.t + 2000),
    attest: async (n) => ({ kind: 'app_attest', nonce: n, token: 'valid-token' }),
  });
  const key = randomUUID();
  const first = await submitProof(provider, proof, key);
  assert.equal(first.ok, true);
  assert.equal(first.value.status, 'pending_verification');
  assert.deepEqual(await submitProof(provider, proof, key), first, 'idempotent retry replays original receipt');

  const fx = fixtures.find((f) => f.id === 's-g1');
  assert.equal(replay.verdicts[fx.id].verdict, 'approve');
  const award = xpFor(fx.taskType, 2);
  assert.deepEqual(applyAward({ rank: 'E', totalXp: 480 }, award), { rank: 'E', totalXp: 505 });

  verdicts.set(first.value.proofId, { proofId: first.value.proofId, status: 'approved', xpAwarded: award });
  const verdict = (await provider.getVerdict(first.value.proofId)).value;
  assert.deepEqual(verdictLines(verdict), ['Approved, 25 XP']);
  assert.equal(initialAppeal(verdict), null);
});

test('nonce and attestation binding reject replay, race, expiry, cross-scope, mismatch and time-travel', async () => {
  const { clock, nonceDeps, provider } = createIntegrityHarness();
  const lens = createReplayLens(), riftId = 'rift-desk';
  const nonce = (await provider.getProofNonce(riftId)).value;
  const { before, after } = await capturePair(lens, clock);

  assert.equal(await sealProof({ riftId, nonce, before, after: { ...after, capturedAt: new Date(clock.t - 1000).toISOString() }, now: new Date(clock.t) }), null);
  assert.equal(await sealProof({ riftId, nonce, before, after, now: new Date(clock.t), attest: async () => ({ kind: 'app_attest', nonce: 'other', token: 't' }) }), null);

  // Cross-player, cross-Rift, and attestation failures at intake must not burn the nonce
  assert.equal(await consumeNonce(nonceDeps, 'p2', riftId, nonce.value), false);
  assert.equal(await consumeNonce(nonceDeps, 'p1', 'rift-other', nonce.value), false);
  assert.deepEqual(
    await submitProof(provider, { riftId, nonce: nonce.value, before, after, attestation: { kind: 'app_attest', nonce: 'other', token: 't' } }, randomUUID()),
    { ok: false, error: { kind: 'invalid', message: 'nonce_mismatch' } },
  );
  const badVer = createIntegrityHarness({ verifier: createFakeVerifier({ reason: 'bad_token' }) });
  const badNonce = (await badVer.provider.getProofNonce(riftId)).value;
  const badProof = await sealProof({ riftId, nonce: badNonce, before, after, now: new Date(badVer.clock.t) });
  assert.deepEqual(await submitProof(badVer.provider, badProof, randomUUID()), { ok: false, error: { kind: 'invalid', message: 'bad_token' } });
  assert.equal(await consumeNonce(badVer.nonceDeps, 'p1', riftId, badNonce.value), true);

  // Concurrent replay race: exactly one winner; subsequent replay with a new key fails
  const proof = await sealProof({ riftId, nonce, before, after, now: new Date(clock.t + 2000) });
  const race = await Promise.all([1, 2, 3, 4].map(() => submitProof(provider, proof, randomUUID())));
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal((await submitProof(provider, proof, randomUUID())).ok, false);

  // Expiry rejected at both capture and intake
  const expNonce = (await provider.getProofNonce(riftId)).value;
  clock.t += 300_000;
  assert.equal(await sealProof({ riftId, nonce: expNonce, before, after, now: new Date(clock.t) }), null);
  assert.equal(await consumeNonce(nonceDeps, 'p1', riftId, expNonce.value), false);
});

test('redaction fails closed with zero uploads and audit evidence carries metadata only', async () => {
  const { clock, provider, uploads } = createIntegrityHarness();
  const lens = createReplayLens(), nonce = (await provider.getProofNonce('rift-desk')).value;
  const raw = await lens.capture();

  assert.equal(await redact(raw, async () => { throw new Error('detector crashed'); }), null);
  assert.equal(await redact(raw, async () => ({ surface: 'desk', regions: [{ kind: 'screen', box: { x: 0, y: 0, w: 0, h: 4 } }] })), null);
  assert.equal(await redact({ ...raw, rgba: raw.rgba.slice(4) }, lens.detect), null);

  const forged = { riftId: 'rift-desk', nonce: nonce.value, before: raw, after: raw, attestation: { kind: 'placeholder', nonce: nonce.value, token: null } };
  assert.deepEqual(await submitProof(provider, forged, randomUUID()), { ok: false, error: { kind: 'invalid', message: 'Unredacted frame' } });
  assert.equal(uploads.length, 0);

  const queue = buildAuditQueue([
    { id: 'p-pass', redactionVerdict: 'passed', regions: [{ kind: 'face', x: 8, y: 8, width: 18, height: 18 }], ts: new Date(clock.t).toISOString(), frame: raw },
    { id: 'p-fail', redactionVerdict: 'failed', regions: [], ts: new Date(clock.t).toISOString(), rgba: raw.rgba },
  ], 1);
  assert.equal(queue.failureRate, 0.5);
  assert.equal(queue.rows.length, 2);
  for (const row of queue.rows) assert.deepEqual(Object.keys(row).sort(), ['proofId', 'regionCount', 'regionKinds', 'ts', 'verdict']);
});

test('judging transitions: rejection appeal lifecycle, vendor-outage pending fallback, offline/error recovery', async () => {
  const replay = await loadReplay(`${FIXTURES_DIR}/replay.json`, fsPort);
  assert.equal(replay.verdicts['s-c1'].verdict, 'reject');

  const rejectedProvider = createReplayProvider({ scenario: 'rejected', sleep: async () => {} });
  const v0 = (await rejectedProvider.getVerdict('proof-c1')).value;
  assert.match(verdictLines(v0)[0], /^Rejected:/);
  assert.equal(appealView(initialAppeal(v0)).action, 'Appeal');
  assert.equal(appealView({ kind: 'sending' }).busy, true);

  const appealKey = randomUUID();
  const a1 = await rejectedProvider.appeal('proof-c1', appealKey);
  assert.deepEqual(await rejectedProvider.appeal('proof-c1', appealKey), a1);
  assert.equal(appealView(afterSend(a1)).title, 'Appeal sent');
  assert.equal(appealView(initialAppeal((await rejectedProvider.getVerdict('proof-c1')).value)).title, 'Appeal already open');

  const pending = { proofId: 'proof-outage', status: 'pending_verification', estimateSeconds: 45 };
  assert.deepEqual(verdictLines(pending), ['Pending verification', 'The server expects a verdict in about 45 seconds']);
  assert.equal(initialAppeal(pending), null);

  const offline = createReplayProvider({ scenario: 'offline', sleep: async () => {} });
  const outage = createReplayProvider({ scenario: 'error', sleep: async () => {} });
  assert.equal(appealView(afterSend(await offline.appeal('proof-c1', randomUUID()))).action, 'Send appeal again');
  assert.equal(appealView(afterSend(await outage.appeal('proof-c1', randomUUID()))).action, 'Try again');
});
