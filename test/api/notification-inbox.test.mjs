import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPgInbox, INBOX_LIMIT, NOTIFICATION_KINDS } from '../../services/api/src/notifications/index.ts';
import { freshDb, skip } from './helper.mjs';

const SQL = readFileSync(new URL('../../services/api/db/notification-inbox.sql', import.meta.url), 'utf8');
const at = (minute) => Date.UTC(2026, 11, 26, 9, minute);
const entry = (id, minute, kind = 'rift_waiting') => ({
  id, kind, title: `t-${id}`, body: `b-${id}`, at: at(minute),
  target: kind === 'rift_waiting' ? { kind, riftId: 'rift-sink' } : { kind, rank: 'D' },
});

test('the inbox table allows exactly the app’s notification kinds', () => {
  const list = /kind IN \(([^)]*)\)/.exec(SQL)?.[1] ?? '';
  const allowed = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(allowed, [...NOTIFICATION_KINDS]);
});

test('postgres: a player’s inbox lists their items newest first, unread, as the app’s InboxItem', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now()), ('p2', 'anonymous', now())");
  const inbox = createPgInbox(db);
  assert.deepEqual(await inbox.list('p1'), []);
  assert.equal(await inbox.add('p1', entry('n-1', 0)), true);
  assert.equal(await inbox.add('p1', entry('n-2', 5, 'rank_up')), true);
  assert.equal(await inbox.add('p2', entry('n-3', 9)), true);
  assert.deepEqual(await inbox.list('p1'), [
    { id: 'n-2', kind: 'rank_up', title: 't-n-2', body: 'b-n-2', createdAt: '2026-12-26T09:05:00.000Z', read: false, target: { kind: 'rank_up', rank: 'D' } },
    { id: 'n-1', kind: 'rift_waiting', title: 't-n-1', body: 'b-n-1', createdAt: '2026-12-26T09:00:00.000Z', read: false, target: { kind: 'rift_waiting', riftId: 'rift-sink' } },
  ]);
  assert.deepEqual((await inbox.list('p1', 1)).map((i) => i.id), ['n-2']);
  await db.query("UPDATE notification_inbox SET read_at = now() WHERE id = 'n-1'");
  assert.equal((await inbox.list('p1'))[1].read, true);
});

test('postgres: a redelivered id changes nothing; a bad kind, target or player is refused', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  const inbox = createPgInbox(db);
  assert.equal(await inbox.add('p1', entry('n-1', 0)), true);
  assert.equal(await inbox.add('p1', { ...entry('n-1', 30), title: 'changed' }), false);
  assert.deepEqual((await inbox.list('p1')).map((i) => [i.id, i.title]), [['n-1', 't-n-1']]);
  await assert.rejects(inbox.add('p1', { ...entry('n-2', 1), kind: 'made_up' }), /check constraint/);
  await assert.rejects(inbox.add('p1', { ...entry('n-3', 1), target: { kind: 'rank_up', rank: 'D' } }), /check constraint/);
  await assert.rejects(inbox.add('nobody', entry('n-4', 1)), /foreign key/);
  for (let i = 0; i < INBOX_LIMIT + 2; i += 1) await inbox.add('p1', entry(`m-${i}`, i + 1));
  const items = await inbox.list('p1');
  assert.equal(items.length, INBOX_LIMIT);
  assert.equal(items[0].id, `m-${INBOX_LIMIT + 1}`);
});
