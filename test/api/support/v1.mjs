import { createServer } from '../../../services/api/src/server.ts';
import { createRouter } from '../../../services/api/src/http/router.ts';

const db = { query: async () => ({ rows: [] }), tx: async (f) => f(db) };

/** In-memory stand-in for the Postgres idempotency port: concurrent retries share the first effect. */
export function memoryIdempotency() {
  const seen = new Map();
  return async (scope, key, effect) => {
    const k = `${scope}|${key}`;
    if (seen.has(k)) return { response: await seen.get(k), replayed: true };
    const p = effect();
    seen.set(k, p);
    try { return { response: await p, replayed: false }; } catch (e) { seen.delete(k); throw e; }
  };
}

/** Serves `routes` under the real server and router; `fn(call)` runs against it. */
export async function withV1(routes, fn) {
  const server = createServer({ db, clock: () => new Date(0), v1: createRouter(routes, { idempotency: memoryIdempotency() }) });
  await new Promise((r) => server.listen(0, r));
  const call = async (path, { method = 'POST', body = '{}', headers = {} } = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, body: method === 'GET' ? undefined : body, headers });
    return { status: res.status, body: await res.json() };
  };
  try { await fn(call); } finally { await new Promise((r) => server.close(r)); }
}
