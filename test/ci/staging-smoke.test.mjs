import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveSmokeConfig, runStagingSmoke } from '../../scripts/ci/staging-smoke.mjs';

const jsonRes = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('resolveSmokeConfig skips cleanly when STAGING_API_URL is absent and validates URLs', () => {
  assert.deepEqual(resolveSmokeConfig({}), { skip: true, reason: 'STAGING_API_URL is not configured' });
  assert.deepEqual(resolveSmokeConfig({ STAGING_API_URL: '  ' }), { skip: true, reason: 'STAGING_API_URL is not configured' });
  assert.throws(() => resolveSmokeConfig({ STAGING_API_URL: 'not-a-url' }), /Invalid STAGING_API_URL/);
  assert.throws(() => resolveSmokeConfig({ STAGING_API_URL: 'ftp://staging.rift.app' }), /http or https/);
  const cfg = resolveSmokeConfig({ STAGING_API_URL: 'https://staging.rift.app///', STAGING_SMOKE_TOKEN: 'sec' });
  assert.equal(cfg.skip, false);
  assert.equal(cfg.baseUrl, 'https://staging.rift.app');
  assert.equal(cfg.token, 'sec');
});

test('runStagingSmoke skips cleanly with zero network calls and fails fast on HTTP error', async () => {
  let called = 0;
  const result = await runStagingSmoke({}, { fetch: async () => { called++; return jsonRes({}); } });
  assert.deepEqual(result, { ok: true, skipped: true, reason: 'STAGING_API_URL is not configured', steps: [] });
  assert.equal(called, 0);
  await assert.rejects(
    runStagingSmoke({ STAGING_API_URL: 'https://staging.rift.app' }, { fetch: async () => jsonRes({}, 503) }),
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
    '/v1/rifts': () => jsonRes({ rifts: [{ id: 'rift-desk', title: 'Clear desk' }] }),
    '/v1/rifts/rift-desk/accept': () => jsonRes({ riftId: 'rift-desk', startedAt: '2026-12-21T00:00:00Z' }),
    '/v1/rifts/rift-desk/proof-nonce': () => jsonRes({ value: 'nonce-1', expiresAt: '2026-12-21T00:05:00Z' }),
    '/v1/proofs': () => jsonRes({ proofId: 'proof-1', status: 'pending_verification' }, 202),
    '/v1/proofs/proof-1/verdict': () => (++verdictPolls === 1
      ? jsonRes({ proofId: 'proof-1', status: 'pending_verification', estimateSeconds: 1 })
      : jsonRes({ proofId: 'proof-1', status: 'approved', xpAwarded: 40 })),
    '/v1/players/me/status': () => jsonRes({ rank: 'E', xp: 40, xpToNextRank: 460 }),
  };
  let keys = 0;
  const result = await runStagingSmoke(
    { STAGING_API_URL: 'https://staging.rift.app', STAGING_SMOKE_POLL_MS: '1', STAGING_SMOKE_MAX_POLLS: '3' },
    {
      fetch: async (url, init = {}) => {
        const path = new URL(url).pathname;
        seen.push({ method: init.method ?? 'GET', path, headers: init.headers });
        return routes[path] ? routes[path]() : jsonRes({ error: 'not found' }, 404);
      },
      uuid: () => `key-${++keys}`,
      sleep: async () => {},
    },
  );
  assert.deepEqual(result, {
    ok: true, skipped: false, steps: ['health', 'sign_in_anonymous', 'open_rift', 'submit_proof', 'see_xp'],
    playerId: 'anon-1', riftId: 'rift-desk', proofId: 'proof-1', xpAwarded: 40, totalXp: 40, rank: 'E',
  });
  const mutating = seen.filter((r) => r.method === 'POST' && r.path !== '/v1/rifts/rift-desk/proof-nonce');
  assert.equal(mutating.every((r) => Boolean(r.headers['idempotency-key'])), true);
  assert.equal(seen.find((r) => r.path === '/v1/players/me/status').headers.authorization, 'Bearer tok-1');
});

test('staging-smoke workflow triggers post-deploy, reads env/secrets and runs smoke script', () => {
  const yml = readFileSync('.github/workflows/staging-smoke.yml', 'utf8');
  for (const pat of [/workflow_run:/, /workflow_call:/, /workflow_dispatch:/, /STAGING_API_URL/, /secrets\.STAGING_SMOKE_TOKEN/, /node scripts\/ci\/staging-smoke\.mjs/]) {
    assert.match(yml, pat);
  }
});
