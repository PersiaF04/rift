import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { isModuleEnabled, startApi } from '../../services/api/src/main.ts';

test('isModuleEnabled defaults ON in staging and respects explicit 1/0 flags', () => {
  assert.equal(isModuleEnabled({}, 'RUN_NOTIFIER'), false);
  assert.equal(isModuleEnabled({ FLY_APP_NAME: 'rift-staging-api' }, 'RUN_NOTIFIER'), true);
  assert.equal(isModuleEnabled({ RIFT_ENV: 'staging' }, 'RUN_REALTIME'), true);
  assert.equal(isModuleEnabled({ FLY_APP_NAME: 'rift-staging-api', RUN_REALTIME: '0' }, 'RUN_REALTIME'), false);
  assert.equal(isModuleEnabled({ RUN_NOTIFIER: '1', RUN_REALTIME: '1' }, 'RUN_NOTIFIER'), true);
  assert.equal(isModuleEnabled({ FLY_APP_NAME: 'rift-staging-api' }, 'RUN_WORKERS'), true);
  assert.equal(isModuleEnabled({ RIFT_ENV: 'staging', RUN_WORKERS: 'false' }, 'RUN_WORKERS'), false);
});

test('startApi combines notifier and realtime on shared pubsub and reports all three modules in /readyz', async () => {
  const dep = createNetServer();
  await new Promise((r) => dep.listen(0, '127.0.0.1', r));
  const depPort = dep.address().port;
  const baseEnv = {
    PORT: '0',
    HOST: '127.0.0.1',
    DATABASE_URL: `postgres://rift:rift@127.0.0.1:${depPort}/rift`,
    REDIS_URL: `redis://127.0.0.1:${depPort}`,
    RUN_NOTIFIER: '1',
    RUN_REALTIME: '1',
  };
  const api = startApi(baseEnv);
  await new Promise((r) => api.server.once('listening', r));
  try {
    assert.ok(api.notifier && api.realtime && api.bus);
    assert.equal(api.notifier.bus, api.bus);
    assert.equal(api.realtime.bus, api.bus);
    const res = await fetch(`http://127.0.0.1:${api.server.address().port}/readyz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      status: 'ready',
      modules: { api: 'ready', notifier: 'ready', realtime: 'ready', workers: 'disabled' },
    });
  } finally {
    await api.stop();
  }

  const noRedis = startApi({ ...baseEnv, REDIS_URL: '' });
  await new Promise((r) => noRedis.server.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${noRedis.server.address().port}/readyz`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.status, 'not ready');
    assert.equal(body.modules.api, 'ready');
    assert.equal(body.modules.realtime, 'not ready');
  } finally {
    await noRedis.stop();
    await new Promise((r) => dep.close(r));
  }
});

test('startApi runs the proof workers in-process when RUN_WORKERS=1; /readyz reports them, not ready without a database', async () => {
  const dep = createNetServer();
  await new Promise((r) => dep.listen(0, '127.0.0.1', r));
  const env = { PORT: '0', HOST: '127.0.0.1', RUN_WORKERS: '1', WORKERS_INTERVAL_MS: '3600000' };
  for (const [extra, code, state] of [[{ DATABASE_URL: `postgres://rift:rift@127.0.0.1:${dep.address().port}/rift` }, 200, 'ready'], [{}, 503, 'not ready']]) {
    const api = startApi({ ...env, ...extra });
    await new Promise((r) => api.server.once('listening', r));
    try {
      assert.equal(api.workers?.name, state === 'ready' ? 'workers' : undefined);
      const res = await fetch(`http://127.0.0.1:${api.server.address().port}/readyz`);
      assert.equal(res.status, code);
      assert.equal((await res.json()).modules.workers, state);
    } finally { await api.stop(); }
  }
  await new Promise((r) => dep.close(r));
});
