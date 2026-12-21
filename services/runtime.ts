import { createServer } from 'node:http';
import { connect } from 'node:net';
import { pathToFileURL } from 'node:url';
export type Env = Record<string, string | undefined>;
export const dbUrlOf = (e: Env) =>
  e.DATABASE_URL ?? (e.PGHOST ? `postgres://${encodeURIComponent(e.PGUSER ?? '')}:${encodeURIComponent(e.PGPASSWORD ?? '')}@${e.PGHOST}:${e.PGPORT || '5432'}/${encodeURIComponent(e.PGDATABASE ?? '')}` : undefined);
export function probeTcp(urlStr: string | undefined, timeoutMs = 1500): Promise<void> {
  if (!urlStr) return Promise.reject(new Error('missing url'));
  const { hostname, port, protocol } = new URL(urlStr);
  return new Promise((resolve, reject) => {
    const s = connect({ host: hostname, port: Number(port) || (protocol.startsWith('redis') ? 6379 : 5432) });
    s.setTimeout(timeoutMs, () => { s.destroy(); reject(new Error('timeout')); });
    s.once('connect', () => { s.end(); resolve(); });
    s.once('error', (err) => { s.destroy(); reject(err); });
  });
}
export interface PubSubBus {
  readonly redisUrl: string | undefined;
  publish(channel: string, payload: string): Promise<void>;
  subscribe(channel: string, handler: (payload: string) => void): () => void;
  checkReady(): Promise<void>;
  close(): Promise<void>;
}
export function createPubSub(redisUrl: string | undefined): PubSubBus {
  const listeners = new Map<string, Set<(payload: string) => void>>();
  return {
    redisUrl,
    async publish(channel, payload) {
      for (const fn of listeners.get(channel) ?? []) fn(payload);
    },
    subscribe(channel, handler) {
      const set = listeners.get(channel) ?? new Set();
      set.add(handler);
      listeners.set(channel, set);
      return () => { set.delete(handler); };
    },
    checkReady: () => probeTcp(redisUrl),
    async close() { listeners.clear(); },
  };
}
export function startService(
  opts: { name: string; defaultPort: number; checks?: (e: Env) => (string | undefined)[]; checkReady?: () => Promise<void> },
  env: Env = process.env,
) {
  const check = opts.checkReady ?? (async () => { await Promise.all((opts.checks?.(env) ?? []).map((u) => probeTcp(u))); });
  const server = createServer(async (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && path === '/healthz') return send(200, { status: 'ok', service: opts.name });
    if (req.method === 'GET' && path === '/readyz') {
      try { await check(); return send(200, { status: 'ready', service: opts.name }); }
      catch { return send(503, { status: 'not ready', service: opts.name }); }
    }
    send(404, { error: 'not found' });
  });
  server.listen(Number(env.PORT ?? opts.defaultPort), env.HOST ?? '0.0.0.0');
  return { server, stop: () => new Promise<void>((r) => server.close(() => r())) };
}
export function bindSignals(metaUrl: string, start: () => { stop: () => Promise<void> }) {
  if (!process.argv[1] || metaUrl !== pathToFileURL(process.argv[1]).href) return;
  const { stop } = start();
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => { void stop().finally(() => process.exit(0)); });
}
