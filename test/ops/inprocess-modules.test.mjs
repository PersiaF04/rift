import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createConnection, createServer as createNetServer } from 'node:net';
import { createPubSub } from '../../services/runtime.ts';
import { createNotifierModule } from '../../services/notifier/src/main.ts';
import { createRealtimeModule, REALTIME_CHANNEL, startRealtime } from '../../services/realtime/src/main.ts';

test('notifier and realtime modules share a PubSubBus, check readiness, and upgrade /ws', async () => {
  const dep = createNetServer();
  await new Promise((r) => dep.listen(0, '127.0.0.1', r));
  const depPort = dep.address().port;
  const env = { DATABASE_URL: `postgres://rift:rift@127.0.0.1:${depPort}/rift`, REDIS_URL: `redis://127.0.0.1:${depPort}` };
  const bus = createPubSub(env.REDIS_URL);
  const notifier = createNotifierModule(env, bus);
  const realtime = createRealtimeModule(env, bus);
  const http = createHttpServer();
  realtime.attach(http);
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  try {
    assert.equal(notifier.bus, bus);
    assert.equal(realtime.bus, bus);
    await notifier.checkReady();
    await realtime.checkReady();
    const ws = createConnection({ host: '127.0.0.1', port: http.address().port });
    await new Promise((r) => ws.once('connect', r));
    const handshake = new Promise((r) => ws.once('data', (c) => r(c.toString('utf8'))));
    ws.write('GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
    assert.match(await handshake, /101 Switching Protocols/);
    const frame = new Promise((r) => ws.once('data', (c) => r(c.toString('utf8'))));
    await bus.publish(REALTIME_CHANNEL, '{"type":"xp"}');
    assert.ok((await frame).includes('{"type":"xp"}'));
    ws.destroy();
  } finally {
    await realtime.stop();
    await notifier.stop();
    await bus.close();
    http.closeAllConnections();
    await new Promise((r) => http.close(r));
    await new Promise((r) => dep.close(r));
  }
});

test('realtime checkReady fails when REDIS_URL is missing and startRealtime stops with active /ws client', async () => {
  const mod = createRealtimeModule({});
  await assert.rejects(() => mod.checkReady());
  await mod.stop();
  const rt = startRealtime({ PORT: '0', HOST: '127.0.0.1' });
  await new Promise((r) => rt.server.once('listening', r));
  const ws = createConnection({ host: '127.0.0.1', port: rt.server.address().port });
  await new Promise((r) => ws.once('connect', r));
  const hs = new Promise((r) => ws.once('data', (c) => r(c.toString('utf8'))));
  ws.write('GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
  assert.match(await hs, /101 Switching Protocols/);
  await rt.stop();
  ws.destroy();
});
