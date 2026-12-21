import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { Db } from './db/ports.ts';
import type { FlagEvaluator } from './flags/index.ts';
import { traced } from './telemetry/http.ts';
import type { Handler } from './telemetry/http.ts';
import type { Telemetry } from './telemetry/telemetry.ts';

export interface ServerDeps {
  db: Db;
  clock: () => Date;
  telemetry?: Telemetry;
  flags?: FlagEvaluator;
}

const ROUTES = new Set(['/healthz', '/readyz', '/flags']);

export function routeOf(req: IncomingMessage): string | undefined {
  const path = (req.url ?? '').split('?')[0];
  return req.method === 'GET' && ROUTES.has(path) ? path : undefined;
}

/** Liveness and readiness only; business endpoints are out of scope. */
export function createServer(deps: ServerDeps): Server {
  const handler: Handler = async (req, res, log) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const route = routeOf(req);
    if (route === '/healthz') {
      return send(200, { status: 'ok', at: deps.clock().toISOString() });
    }
    if (route === '/readyz') {
      try {
        await deps.db.query('SELECT 1');
        return send(200, { status: 'ready' });
      } catch {
        log('warn', 'readiness check failed');
        return send(503, { status: 'not ready' });
      }
    }
    if (route === '/flags' && deps.flags) {
      const playerId = new URL(req.url ?? '/flags', 'http://localhost').searchParams.get('playerId')?.trim();
      if (!playerId) return send(400, { error: 'playerId required' });
      try {
        const flags = await deps.flags.evaluateAll(playerId);
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ flags }));
      } catch {
        log('warn', 'flag evaluation failed');
        send(503, { error: 'flags unavailable' });
      }
      return;
    }
    send(404, { error: 'not found' });
  };
  const t = deps.telemetry;
  return createHttpServer(t ? traced(t, routeOf, handler, deps.clock) : (req, res) => handler(req, res, () => {}));
}
