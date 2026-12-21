import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { consumeBoth, CONSUME_BOTH_LUA } from '../../services/api/src/limits/bucket.ts';

function fakeRedis(noscriptOnce = false) {
  const store = new Map();
  let loads = 0;
  let miss = noscriptOnce;
  const read = (k, cap, rate, now) => {
    const s = store.get(k) ?? { t: cap, ts: now };
    return Math.min(cap, Math.max(0, s.t + (Math.max(0, now - s.ts) / 1000) * rate));
  };
  return {
    get loads() { return loads; },
    async scriptLoad(src) { assert.equal(src, CONSUME_BOTH_LUA); loads++; return 'loaded-sha'; },
    async evalsha(_sha, [pk, dk], [pCap, pRate, dCap, dRate, cost, now]) {
      if (miss) { miss = false; throw new Error('NOSCRIPT No matching script'); }
      const pTok = read(pk, pCap, pRate, now);
      const dTok = read(dk, dCap, dRate, now);
      if (pTok >= cost && dTok >= cost) {
        store.set(pk, { t: pTok - cost, ts: now });
        store.set(dk, { t: dTok - cost, ts: now });
        return [1, 0];
      }
      const pw = pTok < cost ? Math.max(1, Math.ceil((cost - pTok) / pRate)) : 0;
      const dw = dTok < cost ? Math.max(1, Math.ceil((cost - dTok) / dRate)) : 0;
      return [0, Math.max(pw, dw)];
    },
  };
}

test('burst, refill, rounded-up retryAfterSec (>=1), no negative tokens, NOSCRIPT reload', async () => {
  const r = fakeRedis(true);
  const cfg = { player: { capacity: 2, refillPerSec: 0.5 }, device: { capacity: 3, refillPerSec: 1 }, cost: 1 };
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 1000 }), { allowed: true, retryAfterSec: 0 });
  assert.equal(r.loads, 1);
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 1000 }), { allowed: true, retryAfterSec: 0 });
  // Player exhausted (wait 2s), device still has 1 token and stays untouched on denial.
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 1000 }), { allowed: false, retryAfterSec: 2 });
  // Clock skew (now < ts) never goes negative; fractional wait rounds up with minimum 1.
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 500 }), { allowed: false, retryAfterSec: 2 });
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 2500 }), { allowed: false, retryAfterSec: 1 });
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1', nowMs: 3000 }), { allowed: true, retryAfterSec: 0 });
});

test('device denial leaves player untouched and returns the worse wait when both deny', async () => {
  const r = fakeRedis();
  const cfg = { player: { capacity: 2, refillPerSec: 1 }, device: { capacity: 1, refillPerSec: 0.2 }, cost: 1, nowMs: 1000 };
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1' }), { allowed: true, retryAfterSec: 0 });
  // Device denied (wait 5s), p2 stays untouched; p1 on fresh device still has 1 token.
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p2', deviceKey: 'rl:dev:d1' }), { allowed: false, retryAfterSec: 5 });
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d2' }), { allowed: true, retryAfterSec: 0 });
  // Now both p1 (wait 1s) and d1 (wait 5s) deny -> returns worse wait (5s).
  assert.deepEqual(await consumeBoth(r, { ...cfg, playerKey: 'rl:player:p1', deviceKey: 'rl:dev:d1' }), { allowed: false, retryAfterSec: 5 });
});

test('architecture model declares limits component and limits -> cache arrow', () => {
  const yaml = readFileSync(new URL('../../docs/architecture/architecture.yaml', import.meta.url), 'utf8');
  assert.match(yaml, /id:\s*limits[\s\S]*?parent:\s*api/);
  assert.match(yaml, /from:\s*limits,\s*to:\s*cache/);
});
