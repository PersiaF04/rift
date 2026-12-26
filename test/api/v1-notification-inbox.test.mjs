import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { createPgInbox, inboxRoutes } from '../../services/api/src/notifications/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('inbox-secret-inbox-secret-inbox-0000', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const PATH = '/v1/notifications/inbox';
const ITEM = {
  id: 'n-1', kind: 'rift_waiting', title: 'A Rift is waiting', body: 'Empty the sink is open.',
  createdAt: '2026-12-26T09:00:00.000Z', read: false, target: { kind: 'rift_waiting', riftId: 'rift-sink' },
};
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });

test('GET lists the caller’s own inbox and needs a bearer token', () => {
  const asked = [];
  const store = { async list(p) { asked.push(p); return p === 'p1' ? [ITEM] : []; } };
  return withV1(inboxRoutes({ store, sessions }), async (call) => {
    assert.deepEqual(await call(PATH, { method: 'GET', headers: auth('p1') }), { status: 200, body: [ITEM] });
    assert.deepEqual(await call(PATH, { method: 'GET', headers: auth('p2') }), { status: 200, body: [] });
    assert.equal((await call(PATH, { method: 'GET' })).status, 401);
    assert.deepEqual(asked, ['p1', 'p2']);
  });
});

test('postgres: createV1 mounts the inbox for a signed-in player', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'inbox-wiring-secret-inbox-wiring-000' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token, playerId } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'inbox-anon-1' } }).then((r) => r.json());
  const get = () => fetch(url(PATH), { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json());
  assert.deepEqual(await get(), []);
  const { createdAt: _, read: __, ...entry } = ITEM;
  await createPgInbox(db).add(playerId, { ...entry, at: AT });
  assert.deepEqual(await get(), [ITEM]);
});
