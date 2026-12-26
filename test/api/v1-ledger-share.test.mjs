import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import {
  createMemoryLedgerStore, createMemoryShareLinkStore, createPgLedgerStore, ledgerShareRoutes, narratePanel, webOrigin,
} from '../../services/api/src/ledger/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('share-secret-share-secret-share-0000', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const DAY = 86_400_000;
const panel = narratePanel({ eventId: 'e1', kind: 'rift.cleared', headline: 'Clear the desk', imageRef: null, impact: false, slots: { chore: 'Clear the desk', xp: 40 } });
const LEDGER = { id: 'led-1', playerId: 'p1', weekId: '2026-W52', panels: [panel], createdAt: '2026-12-26T08:00:00.000Z' };
const auth = (player, key) => ({ authorization: `Bearer ${sessions.issue(player)}`, ...(key ? { 'idempotency-key': key } : {}) });

async function memoryDeps() {
  const ledgers = createMemoryLedgerStore();
  await ledgers.save(LEDGER);
  let n = 0;
  return { ledgers, links: createMemoryShareLinkStore(), now: () => AT, random: () => `tok-${++n}` };
}

test('POST shares the caller’s own Ledger as the app’s LedgerShare, unlisted for 7 days', async () => {
  const links = await memoryDeps();
  await withV1(ledgerShareRoutes({ links, sessions, origin: 'https://rift.example' }), async (call) => {
    const res = await call('/v1/ledger/led-1/share', { headers: auth('p1', 'share-key-1') });
    assert.deepEqual(res, { status: 201, body: { shareId: 'tok-1', url: 'https://rift.example/ledger/tok-1', expiresAt: new Date(AT + 7 * DAY).toISOString() } });
    assert.equal((await links.links.get('tok-1'))?.privacy.visibility, 'unlisted');
  });
});

test('a retry with the same key replays the first link; a new key mints another', async () => {
  const links = await memoryDeps();
  await withV1(ledgerShareRoutes({ links, sessions, origin: 'https://rift.example' }), async (call) => {
    const first = await call('/v1/ledger/led-1/share', { headers: auth('p1', 'share-key-1') });
    assert.deepEqual(await call('/v1/ledger/led-1/share', { headers: auth('p1', 'share-key-1') }), first);
    assert.equal((await call('/v1/ledger/led-1/share', { headers: auth('p1', 'share-key-2') })).body.shareId, 'tok-2');
  });
});

test('someone else’s Ledger and a missing one are the same 404; no token is 401; no key is refused', async () => {
  const links = await memoryDeps();
  await withV1(ledgerShareRoutes({ links, sessions, origin: 'https://rift.example' }), async (call) => {
    const other = await call('/v1/ledger/led-1/share', { headers: auth('p2', 'share-key-3') });
    const missing = await call('/v1/ledger/led-9/share', { headers: auth('p1', 'share-key-4') });
    assert.deepEqual([other.status, other.body], [missing.status, missing.body]);
    assert.equal(other.status, 404);
    assert.equal((await call('/v1/ledger/led-1/share', { headers: { 'idempotency-key': 'share-key-5' } })).status, 401);
    assert.equal((await call('/v1/ledger/led-1/share', { headers: auth('p1') })).status, 400);
    assert.equal(await links.links.get('tok-1'), null, 'nothing was minted');
  });
});

test('WEB_ORIGIN must be a bare http(s) origin', () => {
  assert.equal(webOrigin('https://rift.example/'), 'https://rift.example');
  for (const bad of ['javascript:alert(1)', 'https://rift.example/app', 'https://rift.example/?x=1', 'not a url']) assert.throws(() => webOrigin(bad));
});

test('postgres: createV1 serves the share route only with WEB_ORIGIN', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  const serve = async (env) => {
    const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'share-wiring-secret-share-wiring-000', ...env }, () => AT) });
    await new Promise((r) => server.listen(0, r));
    t.after(() => new Promise((r) => server.close(r)));
    return (p, init) => fetch(`http://127.0.0.1:${server.address().port}${p}`, init);
  };
  const on = await serve({ WEB_ORIGIN: 'https://rift.example' });
  const { token, playerId } = await on('/v1/auth/anonymous', { method: 'POST', headers: { 'idempotency-key': 'share-anon-1' } }).then((r) => r.json());
  await createPgLedgerStore(db).save({ ...LEDGER, playerId });
  const share = (fetchIt, key) => fetchIt('/v1/ledger/led-1/share', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'idempotency-key': key } });
  const res = await share(on, 'share-pg-1');
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.url, `https://rift.example/ledger/${body.shareId}`);
  const row = await db.query('SELECT ledger_id, player_id FROM ledger_share_links WHERE token = $1', [body.shareId]);
  assert.deepEqual(row.rows, [{ ledger_id: 'led-1', player_id: playerId }]);
  assert.equal((await share(await serve({}), 'share-pg-2')).status, 404);
});
