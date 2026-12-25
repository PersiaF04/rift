import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_STAGING_API_URL, resolveSmokeConfig, runStagingSmoke } from '../../scripts/ci/staging-smoke.mjs';

const jsonRes = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('resolveSmokeConfig skips only when staging env/URL is absent, defaults to Fly URL when ready, and validates URLs', () => {
  assert.deepEqual(resolveSmokeConfig({}), { skip: true, reason: 'staging environment/URL is not configured' });
  assert.deepEqual(resolveSmokeConfig({ STAGING_ENV_READY: 'false' }), { skip: true, reason: 'staging environment/URL is not configured' });
  assert.equal(resolveSmokeConfig({ STAGING_ENV_READY: 'true' }).baseUrl, DEFAULT_STAGING_API_URL);
  assert.throws(() => resolveSmokeConfig({ STAGING_API_URL: 'not-a-url' }), /Invalid STAGING_API_URL/);
  assert.throws(() => resolveSmokeConfig({ STAGING_API_URL: 'ftp://rift-staging-api.fly.dev' }), /http or https/);
  assert.throws(() => resolveSmokeConfig({ STAGING_API_URL: 'http://rift-staging-api.fly.dev', STAGING_SMOKE_TOKEN: 'sec' }), /requires an https/);
  for (const host of ['localhost:8080', '127.0.0.1']) assert.equal(resolveSmokeConfig({ STAGING_API_URL: `http://${host}`, STAGING_SMOKE_TOKEN: 'sec' }).token, 'sec');
  assert.equal(resolveSmokeConfig({ STAGING_API_URL: 'http://rift-staging-api.fly.dev', STAGING_SMOKE_TOKEN: '  ' }).token, null);
  const fallbacks = resolveSmokeConfig({ STAGING_API_URL: 'https://x.test', STAGING_SMOKE_TIMEOUT_MS: '-5', STAGING_SMOKE_POLL_MS: '1.5', STAGING_SMOKE_MAX_POLLS: '3' });
  assert.deepEqual([fallbacks.timeoutMs, fallbacks.pollMs, fallbacks.maxPolls], [10_000, 1_000, 3]);
  const cfg = resolveSmokeConfig({ STAGING_API_URL: 'https://rift-staging-api.fly.dev///', STAGING_SMOKE_TOKEN: 'sec' });
  assert.deepEqual({ skip: cfg.skip, baseUrl: cfg.baseUrl, token: cfg.token, maxPolls: cfg.maxPolls }, { skip: false, baseUrl: DEFAULT_STAGING_API_URL, token: 'sec', maxPolls: 20 });
});

test('runStagingSmoke skips cleanly when absent and fails fast on HTTP error', async () => {
  let called = 0;
  const result = await runStagingSmoke({}, { fetch: async () => { called++; return jsonRes({}); } });
  assert.deepEqual(result, { ok: true, skipped: true, reason: 'staging environment/URL is not configured', steps: [] });
  assert.equal(called, 0);
  await assert.rejects(
    runStagingSmoke({ STAGING_API_URL: DEFAULT_STAGING_API_URL }, { fetch: async () => jsonRes({}, 503) }),
    /GET \/healthz failed with HTTP 503/,
  );
});

test('runStagingSmoke executes health, anonymous sign-in, open Rift, proof submission and XP check', async () => {
  const seen = [];
  let verdictPolls = 0;
  const routes = {
    '/healthz': () => jsonRes({ status: 'ok' }),
    '/readyz': () => jsonRes({ status: 'ready' }),
    '/v1/auth/anonymous': () => jsonRes({ playerId: 'anon-1', token: 'tok-1' }, 201),
    '/v1/quests/board': () => jsonRes({ rifts: [{ id: 'rift-desk', title: 'Clear desk' }] }),
    '/v1/rifts/rift-desk/accept': () => jsonRes({ riftId: 'rift-desk', startedAt: '2026-12-21T00:00:00Z' }),
    '/v1/rifts/rift-desk/nonce': () => jsonRes({ value: 'nonce-1', expiresAt: '2026-12-21T00:05:00Z' }),
    '/v1/proofs': () => jsonRes({ proofId: 'proof-1', status: 'pending_verification' }, 202),
    '/v1/proofs/proof-1/verdict': () => (++verdictPolls === 1
      ? jsonRes({ proofId: 'proof-1', status: 'pending_verification', estimateSeconds: 1 })
      : jsonRes({ proofId: 'proof-1', status: 'approved', xpAwarded: 40 })),
    '/v1/player/status': () => jsonRes({ rank: 'E', xp: 40, xpToNextRank: 460 }),
  };
  let keys = 0;
  const result = await runStagingSmoke(
    { STAGING_API_URL: DEFAULT_STAGING_API_URL, STAGING_SMOKE_POLL_MS: '1', STAGING_SMOKE_MAX_POLLS: '3' },
    {
      fetch: async (url, init = {}) => {
        const path = new URL(url).pathname;
        seen.push({ method: init.method ?? 'GET', path, headers: init.headers });
        return routes[path] ? routes[path]() : jsonRes({ error: 'not found' }, 404);
      },
      uuid: () => `key-${++keys}`, sleep: async () => {},
    },
  );
  assert.deepEqual(result, {
    ok: true, skipped: false, steps: ['health', 'sign_in_anonymous', 'open_rift', 'submit_proof', 'see_xp'],
    playerId: 'anon-1', riftId: 'rift-desk', proofId: 'proof-1', xpAwarded: 40, totalXp: 40, rank: 'E',
  });
  assert.equal(seen.filter((r) => r.method === 'POST' && r.path !== '/v1/rifts/rift-desk/nonce').every((r) => Boolean(r.headers['idempotency-key'])), true);
  assert.equal(seen.find((r) => r.path === '/v1/player/status').headers.authorization, 'Bearer tok-1');
});

test('deploy-staging chains smoke after deploy and staging-smoke binds to staging environment', () => {
  const deployYml = readFileSync('.github/workflows/deploy-staging.yml', 'utf8');
  const smokeYml = readFileSync('.github/workflows/staging-smoke.yml', 'utf8');
  for (const pat of [/smoke:\s*\n\s*needs: \[check-secrets, deploy\]/, /uses: \.\/\.github\/workflows\/staging-smoke\.yml/, /staging_url: \$\{\{ needs\.deploy\.outputs\.api_url \}\}/]) assert.match(deployYml, pat);
  for (const pat of [/workflow_call:/, /workflow_dispatch:/, /environment: staging/, /STAGING_API_URL/, /node scripts\/ci\/staging-smoke\.mjs/]) assert.match(smokeYml, pat);
});

test('runStagingSmoke names the step that broke, and gives up on a verdict still pending after maxPolls', async () => {
  const happy = {
    '/healthz': () => ({ status: 'ok' }), '/readyz': () => ({ status: 'ready' }),
    '/v1/auth/anonymous': () => ({ playerId: 'anon-1', accessToken: 'tok-1' }),
    '/v1/quests/board': () => ({ rifts: [{ id: 'rift-desk' }] }),
    '/v1/rifts/rift-desk/accept': () => ({ riftId: 'rift-desk' }),
    '/v1/rifts/rift-desk/nonce': () => ({ value: 'nonce-1' }),
    '/v1/proofs': () => ({ proofId: 'proof-1' }),
    '/v1/proofs/proof-1/verdict': () => ({ status: 'approved', xpAwarded: 40 }),
    '/v1/player/status': () => ({ rank: 'E', xp: 40 }),
  };
  const run = (overrides, counts = {}) => runStagingSmoke(
    { STAGING_API_URL: DEFAULT_STAGING_API_URL, STAGING_SMOKE_MAX_POLLS: '3' },
    { fetch: async (url) => { const path = new URL(url).pathname; counts[path] = (counts[path] ?? 0) + 1; return jsonRes({ ...happy, ...overrides }[path]()); }, uuid: () => 'k', sleep: async () => {} },
  );
  assert.equal((await run({})).steps.length, 5, 'accessToken works as the bearer too');
  const cases = [
    [{ '/healthz': () => ({ status: 'down' }) }, /healthz did not return status ok/],
    [{ '/readyz': () => ({}) }, /readyz did not return status ready/],
    [{ '/v1/auth/anonymous': () => ({ playerId: 'anon-1' }) }, /anonymous sign-in missing playerId or token/],
    [{ '/v1/quests/board': () => ({ rifts: [] }) }, /quest board returned no rifts/],
    [{ '/v1/rifts/rift-desk/accept': () => ({ riftId: 'other' }) }, /open rift response mismatch/],
    [{ '/v1/rifts/rift-desk/nonce': () => ({}) }, /proof nonce missing value/],
    [{ '/v1/proofs': () => ({}) }, /proof submission missing proofId/],
    [{ '/v1/proofs/proof-1/verdict': () => ({ status: 'rejected' }) }, /unexpected verdict: rejected/],
    [{ '/v1/player/status': () => ({ rank: 'E', xp: 10 }) }, /player status did not reflect awarded XP/],
  ];
  for (const [overrides, message] of cases) await assert.rejects(run(overrides), message);
  const counts = {};
  await assert.rejects(run({ '/v1/proofs/proof-1/verdict': () => ({ status: 'pending_verification' }) }, counts), /unexpected verdict: pending_verification/);
  assert.equal(counts['/v1/proofs/proof-1/verdict'], 3);
});
