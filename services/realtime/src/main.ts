import { createHash } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { bindSignals, createPubSub, dbUrlOf, probeTcp, startService, type Env, type PubSubBus } from '../../runtime.ts';

export const REALTIME_CHANNEL = 'rift:realtime';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const head = payload.length < 126
    ? Buffer.from([0x81, payload.length])
    : Buffer.from([0x81, 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
  return Buffer.concat([head, payload]);
}

function acceptUpgrade(req: IncomingMessage, socket: Duplex, clients: Set<Duplex>) {
  const path = (req.url ?? '').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if ((path !== '/ws' && path !== '/realtime') || typeof key !== 'string') { socket.destroy(); return; }
  const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  clients.add(socket);
  socket.once('close', () => clients.delete(socket));
  socket.once('error', () => clients.delete(socket));
}

export interface RealtimeModule {
  readonly name: 'realtime';
  readonly bus: PubSubBus;
  attach(server: Server): void;
  checkReady(): Promise<void>;
  stop(): Promise<void>;
}

export function createRealtimeModule(env: Env = process.env, sharedBus?: PubSubBus): RealtimeModule {
  const bus = sharedBus ?? createPubSub(env.REDIS_URL);
  const clients = new Set<Duplex>();
  const unsub = bus.subscribe(REALTIME_CHANNEL, (msg) => {
    const frame = encodeTextFrame(msg);
    for (const sock of clients) if (!sock.destroyed) sock.write(frame);
  });
  return {
    name: 'realtime',
    bus,
    attach(server) { server.on('upgrade', (req, sock) => acceptUpgrade(req, sock, clients)); },
    async checkReady() { await Promise.all([probeTcp(dbUrlOf(env)), bus.checkReady()]); },
    async stop() {
      unsub();
      for (const sock of clients) sock.destroy();
      clients.clear();
      if (!sharedBus) await bus.close();
    },
  };
}

export function startRealtime(env: Env = process.env) {
  const mod = createRealtimeModule(env);
  const svc = startService({ name: mod.name, defaultPort: 3003, checkReady: () => mod.checkReady() }, env);
  mod.attach(svc.server);
  return { server: svc.server, stop: async () => { await svc.stop(); await mod.stop(); } };
}
bindSignals(import.meta.url, startRealtime);
