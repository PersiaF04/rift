import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';
import { createFlagEvaluator, createMemoryFlagStore, createSqlFlagStore, evaluateFlag } from '../../services/api/src/flags/index.ts';

const onboarding = {
  key: 'onboarding_copy', enabled: true, variants: ['control', 'direct'],
  rolloutPct: 100, fallback: 'control', overrides: { 'qa-1': 'direct' },
};

test('evaluateFlag: kill switch, override, prototype safety, and deterministic variants', () => {
  assert.deepEqual(evaluateFlag({ ...onboarding, enabled: false }, 'qa-1'), { key: 'onboarding_copy', enabled: false, variant: 'control', reason: 'disabled' });
  assert.deepEqual(evaluateFlag(onboarding, 'qa-1'), { key: 'onboarding_copy', enabled: true, variant: 'direct', reason: 'override' });
  assert.equal(evaluateFlag(onboarding, 'toString').reason, 'variant');
  assert.deepEqual(evaluateFlag({ ...onboarding, rolloutPct: 0 }, 'p1'), { key: 'onboarding_copy', enabled: false, variant: 'control', reason: 'rollout' });
  assert.deepEqual(evaluateFlag(onboarding, 'player-42'), evaluateFlag(onboarding, 'player-42'));
  const seen = new Set(Array.from({ length: 40 }, (_, i) => evaluateFlag(onboarding, `p-${i}`).variant));
  assert.deepEqual(seen, new Set(['control', 'direct']));
});

test('flag changes take effect without a deploy after TTL or refresh, and stale cache survives outage', async () => {
  let now = 1_000, fail = false;
  const mem = createMemoryFlagStore([onboarding]);
  const store = { load: async () => { if (fail) throw new Error('db down'); return mem.load(); } };
  const flags = createFlagEvaluator({ store, now: () => now, ttlMs: 5_000 });

  assert.equal((await flags.evaluate('onboarding_copy', 'qa-1')).variant, 'direct');
  assert.deepEqual(await flags.evaluate('unknown_flag', 'qa-1', 'default'), { key: 'unknown_flag', enabled: false, variant: 'default', reason: 'missing' });

  mem.set({ ...onboarding, enabled: false });
  assert.equal((await flags.evaluate('onboarding_copy', 'qa-1')).enabled, true);
  now += 5_000;
  assert.equal((await flags.evaluate('onboarding_copy', 'qa-1')).enabled, false);

  mem.set({ ...onboarding, enabled: true, overrides: { 'qa-1': 'control' } });
  await flags.refresh();
  assert.equal((await flags.evaluate('onboarding_copy', 'qa-1')).variant, 'control');

  fail = true;
  now += 5_000;
  assert.equal((await flags.evaluate('onboarding_copy', 'qa-1')).variant, 'control');
});

test('createSqlFlagStore maps feature_flags rows', async () => {
  const db = { query: async () => ({ rows: [{ key: 'camera_ar', enabled: true, variants: ['on'], rollout_pct: 50, fallback: 'off', overrides: { p1: 'on' } }] }) };
  const map = await createSqlFlagStore(db).load();
  assert.deepEqual(map.get('camera_ar'), { key: 'camera_ar', enabled: true, variants: ['on'], rolloutPct: 50, fallback: 'off', overrides: { p1: 'on' } });
});

test('GET /flags serves live flag updates on a running server without restart', async () => {
  let now = 0;
  const store = createMemoryFlagStore([{ ...onboarding, overrides: { p1: 'control' } }]);
  const flags = createFlagEvaluator({ store, now: () => now, ttlMs: 1_000 });
  const ok = { query: async () => ({ rows: [] }), tx: async (f) => f(ok) };
  const server = createServer({ db: ok, clock: () => new Date(now), flags });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/flags`)).status, 400);
    const r1 = await fetch(`${base}/flags?playerId=p1`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('cache-control'), 'no-store');
    assert.equal((await r1.json()).flags.onboarding_copy.variant, 'control');
    store.set({ ...onboarding, overrides: { p1: 'direct' } });
    now += 1_000;
    assert.equal((await (await fetch(`${base}/flags?playerId=p1`)).json()).flags.onboarding_copy.variant, 'direct');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('evaluateFlag: a rolled-out flag with no variants serves its fallback', () => {
  assert.deepEqual(evaluateFlag({ ...onboarding, variants: [], overrides: undefined }, 'p1'), { key: 'onboarding_copy', enabled: true, variant: 'control', reason: 'variant' });
});
