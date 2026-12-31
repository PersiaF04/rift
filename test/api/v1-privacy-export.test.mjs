import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { EXPORT_RETENTION_MS, exportRequest, exportRequestRoutes, toReceipt } from '../../services/api/src/privacy/index.ts';
import { createHttpProvider, createMemoryTokenStore } from '../../apps/mobile/src/providers/http/HttpProvider.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('export-secret-export-secret-export-00', () => 0);
const AT = Date.UTC(2026, 11, 31, 9);
const auth = (player, key) => ({ authorization: `Bearer ${sessions.issue(player)}`, ...(key ? { 'idempotency-key': key } : {}) });
const receipt = (exportId) => ({ exportId, expiresAt: new Date(AT + EXPORT_RETENTION_MS).toISOString(), formats: ['json', 'images'] });

/** A store that knows `players` and keeps every recorded request; ids count up from ex-1. */
function deps(players = ['p1']) {
  const recorded = [];
  let n = 0;
  const store = { async record(req) { if (!players.includes(req.playerId)) return false; recorded.push(req); return true; } };
  return { recorded, deps: { store, sessions, newId: () => `ex-${++n}`, now: () => AT } };
}

test('a request expires seven days after it is made and its receipt names both formats', () => {
  const req = exportRequest('p1', 'ex-1', AT);
  assert.deepEqual(req, { exportId: 'ex-1', playerId: 'p1', requestedAt: AT, expiresAt: AT + 7 * 24 * 3600 * 1000 });
  assert.deepEqual(toReceipt(req), receipt('ex-1'));
});

test("POST records the caller's export and answers 202 with the app's DataExportReceipt", async () => {
  const d = deps();
  await withV1(exportRequestRoutes(d.deps), async (call) => {
    assert.deepEqual(await call('/v1/privacy/export', { headers: auth('p1', 'export-key-1') }), { status: 202, body: receipt('ex-1') });
    assert.deepEqual(d.recorded.map((r) => [r.exportId, r.playerId]), [['ex-1', 'p1']]);
  });
});

test('a retried key replays its receipt and records nothing; a new key is a new export', async () => {
  const d = deps();
  await withV1(exportRequestRoutes(d.deps), async (call) => {
    const first = await call('/v1/privacy/export', { headers: auth('p1', 'export-key-1') });
    assert.deepEqual(await call('/v1/privacy/export', { headers: auth('p1', 'export-key-1') }), first);
    assert.deepEqual((await call('/v1/privacy/export', { headers: auth('p1', 'export-key-2') })).body, receipt('ex-2'));
    assert.equal(d.recorded.length, 2);
  });
});

test('no token is 401, no key is 400, an unknown player is 404; none of them records a request', async () => {
  const d = deps();
  await withV1(exportRequestRoutes(d.deps), async (call) => {
    assert.equal((await call('/v1/privacy/export', { headers: { 'idempotency-key': 'export-key-9' } })).status, 401);
    assert.equal((await call('/v1/privacy/export', { headers: auth('p1') })).status, 400);
    assert.deepEqual(await call('/v1/privacy/export', { headers: auth('ghost', 'export-key-3') }),
      { status: 404, body: { error: { code: 'not_found', message: 'not_found' } } });
    assert.equal(d.recorded.length, 0);
  });
});

test("the app's HttpProvider exportData gets its receipt from this route", async () => {
  await withV1(exportRequestRoutes(deps().deps), async (call) => {
    const tokens = createMemoryTokenStore();
    await tokens.set(sessions.issue('p1'));
    const app = createHttpProvider({ baseUrl: 'http://app.invalid', tokens, fetch: async (url, init) => {
      const res = await call(new URL(url).pathname, { method: init.method, body: init.body, headers: init.headers });
      return new Response(JSON.stringify(res.body), { status: res.status });
    } });
    assert.deepEqual(await app.exportData('export-app-1'), { ok: true, value: receipt('ex-1') });
  });
});

test('postgres: createV1 records the export and its outbox event together; a replay adds neither', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'export-wiring-secret-export-wiring-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init);
  const { token, playerId } = await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': 'export-anon-1' } }).then((r) => r.json());
  const post = () => at('/v1/privacy/export', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'idempotency-key': 'export-pg-1' } });
  const res = await post();
  const body = await res.json();
  assert.deepEqual([res.status, body.expiresAt, body.formats], [202, new Date(AT + EXPORT_RETENTION_MS).toISOString(), ['json', 'images']]);
  assert.deepEqual(await (await post()).json(), body);
  const rows = await db.query('SELECT id, player_id, status FROM data_exports');
  assert.deepEqual(rows.rows, [{ id: body.exportId, player_id: playerId, status: 'pending' }]);
  const events = await db.query("SELECT payload FROM outbox WHERE topic = 'privacy.export_requested'");
  assert.deepEqual(events.rows.map((r) => r.payload), [{ exportId: body.exportId, playerId }]);
});
