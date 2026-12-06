import { createServer as createHttpServer } from 'node:http';
import type { Server } from 'node:http';
import type { Db } from './db/ports.ts';

export interface ServerDeps {
  db: Db;
  clock: () => Date;
}

/** Liveness and readiness only; business endpoints are out of scope. */
export function createServer(deps: ServerDeps): Server {
  return createHttpServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && url === '/healthz') {
      return send(200, { status: 'ok', at: deps.clock().toISOString() });
    }
    if (req.method === 'GET' && url === '/readyz') {
      try {
        await deps.db.query('SELECT 1');
        return send(200, { status: 'ready' });
      } catch {
        return send(503, { status: 'not ready' });
      }
    }
    send(404, { error: 'not found' });
  });
}
