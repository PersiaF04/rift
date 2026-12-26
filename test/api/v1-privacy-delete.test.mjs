import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { DELETION_CONFIRMATION, HARD_DELETE_WINDOW_MS, createMemoryDeletionStore } from '../../services/api/src/account/deletion.ts';
import { deletionRoutes } from '../../services/api/src/account/routes.ts';
import { createHttpProvider, createMemoryTokenStore } from '../../apps/mobile/src/providers/http/HttpProvider.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('delete-secret-delete-secret-delete-00', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const auth = (player, key) => ({ authorization: `Bearer ${sessions.issue(player)}`, ...(key ? { 'idempotency-key': key } : {}) });
const confirmed = JSON.stringify({ confirmation: DELETION_CONFIRMATION });
const RECEIPT = { scheduledAt: new Date(AT).toISOString(), hardDeleteBy: new Date(AT + HARD_DELETE_WINDOW_MS).toISOString() };

test('POST schedules the caller’s deletion and answers the app’s DeleteReceipt', async () => {
  const mem = createMemoryDeletionStore();
  await withV1(deletionRoutes({ store: mem.store, sessions, now: () => AT }), async (call) => {
    assert.deepEqual(await call('/v1/privacy/delete', { body: confirmed, headers: auth('p1', 'delete-key-1') }), { status: 202, body: RECEIPT });
    assert.deepEqual(mem.outbox.map((e) => [e.type, e.payload.playerId]), [['account.deletion_requested', 'p1']]);
  });
});

test('a retry with the same key replays the receipt; a second request with a new key is 409 already_scheduled', async () => {
  const mem = createMemoryDeletionStore();
  await withV1(deletionRoutes({ store: mem.store, sessions, now: () => AT }), async (call) => {
    const first = await call('/v1/privacy/delete', { body: confirmed, headers: auth('p1', 'delete-key-1') });
    assert.deepEqual(await call('/v1/privacy/delete', { body: confirmed, headers: auth('p1', 'delete-key-1') }), first);
    for (const body of ['{}', JSON.stringify({ confirmation: 'DELETE' })]) {
      const replay = await call('/v1/privacy/delete', { body, headers: auth('p1', 'delete-key-1') });
      assert.deepEqual([replay.status, replay.body.error.code], [400, 'confirmation_mismatch'], `no replay without the phrase: ${body}`);
    }
    const again = await call('/v1/privacy/delete', { body: confirmed, headers: auth('p1', 'delete-key-2') });
    assert.deepEqual([again.status, again.body.error.code], [409, 'already_scheduled']);
    assert.equal(mem.outbox.length, 1, 'one request, one event');
  });
});

test('no phrase or a wrong one is 400; no token is 401; no key is refused; nothing is scheduled', async () => {
  const mem = createMemoryDeletionStore();
  await withV1(deletionRoutes({ store: mem.store, sessions, now: () => AT }), async (call) => {
    for (const body of ['{}', JSON.stringify({ confirmation: 'DELETE' }), JSON.stringify({ confirmation: 1 })]) {
      const res = await call('/v1/privacy/delete', { body, headers: auth('p1', `delete-bad-${body.length}`) });
      assert.deepEqual([res.status, res.body.error.code], [400, 'confirmation_mismatch'], body);
    }
    assert.equal((await call('/v1/privacy/delete', { body: confirmed, headers: { 'idempotency-key': 'delete-key-9' } })).status, 401);
    assert.equal((await call('/v1/privacy/delete', { body: confirmed, headers: auth('p1') })).status, 400);
    assert.equal(mem.outbox.length, 0);
  });
});

test('the app’s HttpProvider deleteAccount gets its receipt from this route', async () => {
  const mem = createMemoryDeletionStore();
  await withV1(deletionRoutes({ store: mem.store, sessions, now: () => AT }), async (call) => {
    const tokens = createMemoryTokenStore();
    await tokens.set(sessions.issue('p1'));
    const app = createHttpProvider({ baseUrl: 'http://app.invalid', tokens, fetch: async (url, init) => {
      const res = await call(new URL(url).pathname, { method: init.method, body: init.body, headers: init.headers });
      return new Response(JSON.stringify(res.body), { status: res.status });
    } });
    assert.deepEqual(await app.deleteAccount('delete-app-1'), { ok: true, value: RECEIPT });
  });
});

test('postgres: createV1 serves POST /v1/privacy/delete on account_deletions', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'delete-wiring-secret-delete-wiring-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => new Promise((r) => server.close(r)));
  const at = (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init);
  const { token, playerId } = await at('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': 'delete-anon-1' } }).then((r) => r.json());
  const res = await at('/v1/privacy/delete', { method: 'POST', body: confirmed, headers: { authorization: `Bearer ${token}`, 'idempotency-key': 'delete-pg-1' } });
  assert.deepEqual([res.status, await res.json()], [202, RECEIPT]);
  const rows = await db.query('SELECT player_id, status FROM account_deletions');
  assert.deepEqual(rows.rows, [{ player_id: playerId, status: 'pending' }]);
});
