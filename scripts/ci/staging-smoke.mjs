// Post-deploy staging smoke journey: health -> anonymous sign-in -> open Rift -> submit proof -> see XP (#365).
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const DEFAULT_STAGING_API_URL = 'https://rift-staging-api.fly.dev';
const RANKS = new Set(['E', 'D', 'C', 'B', 'A', 'S']);
const posInt = (raw, fallback) => (Number.isInteger(Number(raw)) && Number(raw) > 0 ? Number(raw) : fallback);

function parseHttpUrl(rawUrl) {
  let parsed;
  try { parsed = new URL(rawUrl); } catch { throw new Error('Invalid STAGING_API_URL: must be an http(s) URL'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Invalid STAGING_API_URL: must use http or https');
  return parsed;
}

/** A bearer token only travels over https, except to a loopback host. */
function assertTokenTransport(token, url) {
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (token && url.protocol !== 'https:' && !loopback) throw new Error('STAGING_SMOKE_TOKEN requires an https STAGING_API_URL');
}

export function resolveSmokeConfig(env = {}) {
  const rawUrl = env.STAGING_API_URL?.trim() || (env.STAGING_ENV_READY === 'true' ? DEFAULT_STAGING_API_URL : '');
  if (!rawUrl) return { skip: true, reason: 'staging environment/URL is not configured' };
  const parsed = parseHttpUrl(rawUrl);
  const token = env.STAGING_SMOKE_TOKEN?.trim() || null;
  assertTokenTransport(token, parsed);
  return {
    skip: false, baseUrl: rawUrl.replace(/\/+$/, ''), token,
    timeoutMs: posInt(env.STAGING_SMOKE_TIMEOUT_MS, 10_000), pollMs: posInt(env.STAGING_SMOKE_POLL_MS, 1_000),
    maxPolls: posInt(env.STAGING_SMOKE_MAX_POLLS, 20),
  };
}

const headersFor = ({ body, bearer, idempotent }, uuid) => ({
  accept: 'application/json',
  ...(body !== undefined && { 'content-type': 'application/json' }),
  ...(bearer && { authorization: `Bearer ${bearer}` }),
  ...(idempotent && { 'idempotency-key': uuid() }),
});

/** JSON over the staging API; any non-2xx response throws with its method, path and status. */
function createRequester(cfg, fetchFn, uuid) {
  return async (path, { method = 'GET', body, bearer = cfg.token, idempotent = false } = {}) => {
    const res = await fetchFn(`${cfg.baseUrl}${path}`, {
      method, headers: headersFor({ body, bearer, idempotent }, uuid),
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    if (!res.ok) throw new Error(`${method} ${path} failed with HTTP ${res.status}`);
    return res.json();
  };
}

async function checkHealth(req) {
  if ((await req('/healthz'))?.status !== 'ok') throw new Error('healthz did not return status ok');
  if ((await req('/readyz'))?.status !== 'ready') throw new Error('readyz did not return status ready');
}

async function signInAnonymous(req) {
  const auth = await req('/v1/auth/anonymous', { method: 'POST', body: {}, idempotent: true });
  const bearer = auth?.token ?? auth?.accessToken;
  if (!auth?.playerId || !bearer) throw new Error('anonymous sign-in missing playerId or token');
  return { playerId: auth.playerId, bearer };
}

async function openRift(req, bearer) {
  const riftId = (await req('/v1/quests/board', { bearer }))?.rifts?.[0]?.id;
  if (!riftId) throw new Error('quest board returned no rifts');
  const accepted = await req(`/v1/rifts/${encodeURIComponent(riftId)}/accept`, { method: 'POST', body: {}, bearer, idempotent: true });
  if (accepted?.riftId !== riftId) throw new Error('open rift response mismatch');
  return riftId;
}

async function submitProof(req, bearer, riftId) {
  const nonce = await req(`/v1/rifts/${encodeURIComponent(riftId)}/nonce`, { method: 'POST', body: {}, bearer });
  if (!nonce?.value) throw new Error('proof nonce missing value');
  const receipt = await req('/v1/proofs', {
    method: 'POST', bearer, idempotent: true,
    body: {
      riftId, kind: 'camera', beforeRef: 'redacted://smoke/before', afterRef: 'redacted://smoke/after',
      nonce: nonce.value, attestation: { kind: 'placeholder', nonce: nonce.value, token: null },
    },
  });
  if (!receipt?.proofId) throw new Error('proof submission missing proofId');
  return receipt.proofId;
}

/** Polls until the verdict leaves pending_verification, at most maxPolls times, then requires approved XP. */
async function awaitApproval(req, bearer, proofId, { maxPolls, pollMs }, sleep) {
  let verdict = null;
  for (let i = 0; i < maxPolls; i++) {
    verdict = await req(`/v1/proofs/${encodeURIComponent(proofId)}/verdict`, { bearer });
    if (verdict?.status !== 'pending_verification') break;
    if (i + 1 < maxPolls) await sleep(pollMs);
  }
  if (verdict?.status !== 'approved' || !(verdict.xpAwarded > 0)) throw new Error(`unexpected verdict: ${verdict?.status ?? 'missing'}`);
  return verdict;
}

async function seeXp(req, bearer, xpAwarded) {
  const status = await req('/v1/player/status', { bearer });
  if (!(status?.xp >= xpAwarded) || !RANKS.has(status?.rank)) throw new Error('player status did not reflect awarded XP');
  return status;
}

export async function runStagingSmoke(env = {}, deps = {}) {
  const cfg = typeof env.skip === 'boolean' ? env : resolveSmokeConfig(env);
  if (cfg.skip) return { ok: true, skipped: true, reason: cfg.reason, steps: [] };
  const { fetch: fetchFn = globalThis.fetch, uuid = randomUUID, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = deps;
  const req = createRequester(cfg, fetchFn, uuid);
  const steps = [];

  await checkHealth(req);
  steps.push('health');
  const { playerId, bearer } = await signInAnonymous(req);
  steps.push('sign_in_anonymous');
  const riftId = await openRift(req, bearer);
  steps.push('open_rift');
  const proofId = await submitProof(req, bearer, riftId);
  steps.push('submit_proof');
  const verdict = await awaitApproval(req, bearer, proofId, cfg, sleep);
  const status = await seeXp(req, bearer, verdict.xpAwarded);
  steps.push('see_xp');

  return { ok: true, skipped: false, steps, playerId, riftId, proofId, xpAwarded: verdict.xpAwarded, totalXp: status.xp, rank: status.rank };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const r = await runStagingSmoke(process.env);
    console.log(r.skipped
      ? `staging-smoke: skipped (${r.reason})`
      : `staging-smoke: passed (${r.steps.join(' -> ')}; +${r.xpAwarded} XP, total ${r.totalXp}, rank ${r.rank})`);
  } catch (err) {
    console.error(`staging-smoke: failed (${err instanceof Error ? err.message : String(err)})`);
    process.exit(1);
  }
}
