import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { startApi } from '../../services/api/src/main.ts';
import { startWorkers } from '../../services/workers/src/main.ts';
import { startNotifier } from '../../services/notifier/src/main.ts';
import { startRealtime } from '../../services/realtime/src/main.ts';

test('Dockerfile builds all four non-root Node 22 service targets', () => {
  const df = readFileSync('Dockerfile', 'utf8');
  assert.match(df, /^FROM node:22-alpine AS base/m);
  assert.match(df, /^USER node$/m);
  for (const t of ['api', 'workers', 'notifier', 'realtime']) {
    assert.match(df, new RegExp(`FROM base AS ${t}`));
    assert.match(df, new RegExp(`services/${t}/src/main\\.ts`));
  }
});
test('docker-compose wires postgres, redis and all four services; .env.example lists names only', () => {
  const compose = readFileSync('docker-compose.yml', 'utf8');
  for (const s of ['postgres:', 'redis:', 'api:', 'workers:', 'notifier:', 'realtime:']) assert.ok(compose.includes(`  ${s}`), s);
  assert.match(compose, /condition: service_healthy/);
  assert.match(compose, /\/readyz/);
  const env = readFileSync('.env.example', 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  assert.ok(env.length >= 6);
  for (const line of env) assert.match(line, /^[A-Z0-9_]+=$/, line);
});
test('all four service entrypoints serve /healthz and check dependencies on /readyz', async () => {
  const dep = createNetServer();
  await new Promise((r) => dep.listen(0, '127.0.0.1', r));
  const depUrl = `postgres://u:p@127.0.0.1:${dep.address().port}/rift`;
  try {
    for (const start of [startApi, startWorkers, startNotifier, startRealtime]) {
      for (const [env, ready] of [[{ PORT: '0', HOST: '127.0.0.1' }, 503], [{ PORT: '0', HOST: '127.0.0.1', DATABASE_URL: depUrl, REDIS_URL: depUrl.replace('postgres', 'redis') }, 200]]) {
        const s = start(env);
        await new Promise((r) => s.server.once('listening', r));
        assert.equal((await fetch(`http://127.0.0.1:${s.server.address().port}/healthz`)).status, 200);
        assert.equal((await fetch(`http://127.0.0.1:${s.server.address().port}/readyz`)).status, ready);
        await s.stop();
      }
    }
  } finally { await new Promise((r) => dep.close(r)); }
});
