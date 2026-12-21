import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_PROVIDERS, replayKey, verifyCodingSubmission, createFakeCodingService, createReplayCodingService,
  SYSTEM_DESIGN_RUBRIC_V1, getRubric, scoreSystemDesign,
} from '../../services/api/src/modules/learning/index.ts';

test('fake linked-service verifies accepted submission and respects since cutoff', async () => {
  const svc = createFakeCodingService({
    accepted: [{ provider: 'codeforces_api', accountId: 'u1', problemId: '1A', submissionId: 'sub-1', acceptedAt: '2026-12-21T10:00:00.000Z', language: 'ts' }],
  });
  assert.deepEqual(
    await verifyCodingSubmission(svc, { provider: 'codeforces_api', accountId: 'u1', problemId: '1A', since: '2026-12-21T09:00:00.000Z' }),
    { status: 'accepted', submissionId: 'sub-1', acceptedAt: '2026-12-21T10:00:00.000Z', language: 'ts' },
  );
  assert.deepEqual(
    await verifyCodingSubmission(svc, { provider: 'codeforces_api', accountId: 'u1', problemId: '1A', since: '2026-12-21T11:00:00.000Z' }),
    { status: 'not_found' },
  );
  assert.deepEqual(await verifyCodingSubmission(svc, { provider: 'github', accountId: 'u1', problemId: '1A' }), { status: 'not_found' });
});

test('vendor outage holds coding proof as pending_verification and rejects non-official providers', async () => {
  const failing = createFakeCodingService({ throwError: new Error('503 upstream') });
  assert.deepEqual(
    await verifyCodingSubmission(failing, { provider: 'github', accountId: 'u1', problemId: 'two-sum' }),
    { status: 'pending_verification', reason: 'vendor_unavailable' },
  );
  assert.ok(!OFFICIAL_PROVIDERS.includes('scrape'));
  await assert.rejects(verifyCodingSubmission(failing, { provider: 'scrape', accountId: 'u1', problemId: 'two-sum' }), /unsupported coding provider/);
});

test('replay linked-service serves recorded responses and ignores inherited keys', async () => {
  const q = { provider: 'oauth_api', accountId: 'u2', problemId: 'lru-cache' };
  const svc = createReplayCodingService({ [replayKey(q)]: { status: 'accepted', submissionId: 'r-9', acceptedAt: '2026-12-21T12:00:00.000Z' } });
  assert.deepEqual(await verifyCodingSubmission(svc, q), { status: 'accepted', submissionId: 'r-9', acceptedAt: '2026-12-21T12:00:00.000Z' });
  assert.deepEqual(await verifyCodingSubmission(svc, { ...q, since: '2026-12-21T13:00:00.000Z' }), { status: 'not_found' });
  assert.deepEqual(await verifyCodingSubmission(svc, { provider: 'oauth_api', accountId: '__proto__', problemId: 'x' }), { status: 'not_found' });
});

test('system design rubric is versioned and scores weighted pass/fail deterministically', () => {
  assert.equal(getRubric('1.0.0'), SYSTEM_DESIGN_RUBRIC_V1);
  assert.throws(() => getRubric('9.9.9'), /unknown rubric version/);
  const pass = scoreSystemDesign({ requirements: 4, architecture: 3, scalability: 3, reliability: 2 });
  assert.equal(pass.rubricVersion, '1.0.0');
  assert.equal(pass.score, 0.7143);
  assert.equal(pass.passed, true);
  assert.equal(pass.breakdown.length, 4);
  const fail = scoreSystemDesign({ requirements: 4, architecture: 2, scalability: 2, reliability: 2 });
  assert.equal(fail.score, 0.5714);
  assert.equal(fail.passed, false);
});

test('system design rubric rejects missing, unknown or out-of-range criterion scores', () => {
  assert.throws(() => scoreSystemDesign({ requirements: 3, architecture: 3, scalability: 3 }), /missing rubric criterion/);
  assert.throws(() => scoreSystemDesign({ requirements: 3, architecture: 3, scalability: 3, reliability: 3, extra: 1 }), /unknown rubric criterion/);
  assert.throws(() => scoreSystemDesign({ requirements: 5, architecture: 3, scalability: 3, reliability: 3 }), /invalid score/);
  assert.throws(() => scoreSystemDesign({ requirements: -1, architecture: 3, scalability: 3, reliability: 3 }), /invalid score/);
  assert.throws(() => scoreSystemDesign({ requirements: Number.NaN, architecture: 3, scalability: 3, reliability: 3 }), /invalid score/);
});
