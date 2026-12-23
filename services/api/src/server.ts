import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { Db } from './db/ports.ts';
import type { FlagEvaluator } from './flags/index.ts';
import type { Router } from './http/router.ts';
import { traced } from './telemetry/http.ts';
import type { Handler } from './telemetry/http.ts';
import type { Telemetry } from './telemetry/telemetry.ts';

export type ModuleHealth = 'ready' | 'not ready' | 'disabled';
export type ModuleCheck = (() => Promise<void>) | 'disabled';

export interface ServerDeps {
  db: Db;
  clock: () => Date;
  telemetry?: Telemetry;
  flags?: FlagEvaluator;
  modules?: Record<string, ModuleCheck>;
  /** The `/v1` business API; absent means only health and flags are served. */
  v1?: Router;
}

async function checkModule(check: ModuleCheck): Promise<ModuleHealth> {
  if (check === 'disabled') return 'disabled';
  try { await check(); return 'ready'; } catch { return 'not ready'; }
}

async function evaluateReadiness(db: Db, modules: Record<string, ModuleCheck>) {
  const entries = await Promise.all([
    checkModule(async () => { await db.query('SELECT 1'); }).then((s) => ['api', s] as const),
    ...Object.entries(modules).map(async ([k, fn]) => [k, await checkModule(fn)] as const),
  ]);
  const state = Object.fromEntries(entries) as Record<string, ModuleHealth>;
  const ok = Object.values(state).every((s) => s === 'ready' || s === 'disabled');
  return { ok, modules: state };
}

const ROUTES = new Set(['/healthz', '/readyz', '/flags']);

export function routeOf(req: IncomingMessage): string | undefined {
  const [path = ''] = (req.url ?? '').split('?');
  return req.method === 'GET' && ROUTES.has(path) ? path : undefined;
}

async function handleReadyz(
  deps: ServerDeps,
  send: (status: number, body: unknown) => void,
  log: Parameters<Handler>[2],
) {
  if (deps.modules) {
    const resBody = await evaluateReadiness(deps.db, deps.modules);
    if (!resBody.ok) log('warn', 'readiness check failed');
    return send(resBody.ok ? 200 : 503, { status: resBody.ok ? 'ready' : 'not ready', modules: resBody.modules });
  }
  try {
    await deps.db.query('SELECT 1');
    return send(200, { status: 'ready' });
  } catch {
    log('warn', 'readiness check failed');
    return send(503, { status: 'not ready' });
  }
}

/** Liveness, readiness and flags, plus the `/v1` business routes when a router is given. */
export function createServer(deps: ServerDeps): Server {
  const fallback: Handler = async (req, res, log) => {
    if (deps.v1 && await deps.v1.handle(req, res, log)) return;
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  };
  const handler: Handler = async (req, res, log) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const route = routeOf(req);
    if (route === '/healthz') {
      return send(200, { status: 'ok', at: deps.clock().toISOString() });
    }
    if (route === '/readyz') return handleReadyz(deps, send, log);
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
    return fallback(req, res, log);
  };
  const t = deps.telemetry;
  const routeTemplate = (req: IncomingMessage) => routeOf(req) ?? deps.v1?.routeOf(req);
  return createHttpServer(t ? traced(t, routeTemplate, handler, deps.clock) : (req, res) => handler(req, res, () => {}));
}
