import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { Log } from '../telemetry/log.ts';

/** A failure the client may see: `{ error: { code, message } }` with this status. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  /** Extra response headers, such as Retry-After on a 429. */
  readonly headers: Record<string, string>;
  constructor(status: number, code: string, message: string = code, headers: Record<string, string> = {}) {
    super(message);
    this.headers = headers;
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export type Reply = { status: number; body: unknown };
export interface RouteCtx { params: Record<string, string>; body: unknown; headers: IncomingHttpHeaders }
/** The methods the apps send (`HttpProvider`): PUT replaces a resource, DELETE removes one; both take keys like POST. */
export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
/** Methods whose JSON body the router parses; a GET or DELETE body is never read. */
const BODY_METHODS: ReadonlySet<Method> = new Set(['POST', 'PUT']);
export interface Route {
  method: Method;
  path: string;
  /** Requires an Idempotency-Key header; the reply is stored with the key and replayed on retries. */
  idempotent?: boolean;
  /** Who is calling (checked before any replay); an idempotent reply is stored per caller and concrete path. */
  principal?(ctx: RouteCtx): string;
  handle(ctx: RouteCtx): Promise<Reply>;
  /** Runs after the stored reply on first call and on replay, so values like tokens are never stored. */
  finish?(body: unknown): unknown;
}
export type Idempotency = <T>(scope: string, key: string, effect: () => Promise<T>) => Promise<{ response: T; replayed: boolean }>;
export interface Router {
  routeOf(req: IncomingMessage): string | undefined;
  handle(req: IncomingMessage, res: ServerResponse, log: Log): Promise<boolean>;
}

export const MAX_BODY_BYTES = 64 * 1024;
const KEY_RE = /^[A-Za-z0-9_.:-]{8,128}$/;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'payload_too_large');
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new HttpError(400, 'invalid_json'); }
  if (holdsNul(body)) throw new HttpError(400, 'invalid_text', 'text cannot contain U+0000');
  return body;
}

/** Postgres `text` and `jsonb` (the stored reply too) can't hold U+0000, so a body with one is refused before any
 * store sees it, rather than failing its insert with a 500. Checks every string and key at any depth, with an explicit
 * stack: a body nested thousands deep still fits MAX_BODY_BYTES and would overflow a recursive walk (another 500). */
function holdsNul(body: unknown): boolean {
  const todo: unknown[] = [body];
  while (todo.length > 0) {
    const v = todo.pop();
    if (typeof v === 'string') { if (v.includes('\u0000')) return true; }
    else if (Array.isArray(v)) todo.push(...v);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k.includes('\u0000')) return true; todo.push(x); }
  }
  return false;
}

function compile(route: Route) {
  const parts = route.path.split('/');
  return (method: string, path: string): Record<string, string> | undefined => {
    const segs = path.split('/');
    if (method !== route.method || segs.length !== parts.length) return undefined;
    const params: Record<string, string> = {};
    for (const [i, part] of parts.entries()) {
      const seg = segs[i];
      if (part.startsWith(':')) {
        if (!seg) return undefined;
        try { params[part.slice(1)] = decodeURIComponent(seg); } catch { return undefined; }
      } else if (part !== seg) return undefined;
    }
    return params;
  };
}

async function dispatch(route: Route, params: Record<string, string>, req: IncomingMessage, idempotency: Idempotency, path: string): Promise<Reply> {
  const ctx = { params, body: BODY_METHODS.has(route.method) ? await readJson(req) : {}, headers: req.headers };
  if (!route.idempotent) return route.handle(ctx);
  const who = route.principal?.(ctx);
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !KEY_RE.test(key)) throw new HttpError(400, 'idempotency_key_required');
  const scope = who === undefined ? `${route.method} ${route.path}` : `${route.method} ${path} ${who}`;
  return (await idempotency(scope, key, () => route.handle(ctx))).response;
}

/** The `/v1` business API: JSON in and out, one error envelope, idempotency keys on effectful routes. */
export function createRouter(routes: Route[], deps: { idempotency: Idempotency }): Router {
  const table = routes.map((r) => ({ route: r, match: compile(r) }));
  const find = (req: IncomingMessage) => {
    const [path = ''] = (req.url ?? '').split('?');
    for (const { route, match } of table) {
      const params = match(req.method ?? 'GET', path);
      if (params) return { route, params, path };
    }
    return undefined;
  };
  const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { ...headers, 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  return {
    routeOf: (req) => find(req)?.route.path,
    async handle(req, res, log) {
      if (!(req.url ?? '').startsWith('/v1/')) return false;
      const found = find(req);
      try {
        if (!found) throw new HttpError(404, 'not_found');
        const reply = await dispatch(found.route, found.params, req, deps.idempotency, found.path);
        send(res, reply.status, found.route.finish ? found.route.finish(reply.body) : reply.body);
      } catch (err) {
        if (err instanceof HttpError) return send(res, err.status, { error: { code: err.code, message: err.message } }, err.headers), true;
        log('error', 'v1 route failed');
        send(res, 500, { error: { code: 'internal', message: 'internal error' } });
      }
      return true;
    },
  };
}
