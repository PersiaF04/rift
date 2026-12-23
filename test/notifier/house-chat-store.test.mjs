import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { createPgHouseChatStore } from '../../services/notifier/src/house-chat/pg-store.ts';
import { createHouseChatSink } from '../../services/notifier/src/house-chat/dispatcher.ts';
import { DB_URL, skip } from '../api/helper.mjs';

const SQL = readFileSync(new URL('../../services/api/db/house-chat.sql', import.meta.url), 'utf8');

async function withStore(fn) {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(DB_URL, { schema, max: 4 });
  try {
    await db.query(SQL);
    await fn(createPgHouseChatStore(db), db);
  } finally {
    await db.close();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
  }
}

const tg = { householdId: 'h1', channel: 'telegram', chatId: 'tg-test', linkedBy: 'p1' };

test('links a test chat opted out by default, then opts in and unlinks', { skip }, () => withStore(async (store) => {
  assert.equal(await store.getLink('h1'), null);
  const linked = await store.link({ ...tg, chatId: '  tg-test ' });
  assert.deepEqual(linked, { ok: true, link: { householdId: 'h1', channel: 'telegram', chatId: 'tg-test', chatOptIn: false, isTestChat: true } });
  assert.equal((await store.setOptIn('h1', true)).chatOptIn, true);
  assert.equal((await store.getLink('h1')).chatOptIn, true);
  assert.equal(await store.setOptIn('h-none', true), null);
  assert.equal(await store.unlink('h1'), true);
  assert.equal(await store.unlink('h1'), false);
  assert.equal(await store.getLink('h1'), null);
}));

test('relinking the same chat keeps opt-in; a different chat resets it', { skip }, () => withStore(async (store) => {
  await store.link(tg);
  await store.setOptIn('h1', true);
  assert.equal((await store.link(tg)).link.chatOptIn, true);
  const moved = await store.link({ ...tg, channel: 'whatsapp', chatId: 'wa-test' });
  assert.deepEqual(moved.link, { householdId: 'h1', channel: 'whatsapp', chatId: 'wa-test', chatOptIn: false, isTestChat: true });
}));

test('a chat belongs to one household and bad input is rejected before SQL', { skip }, () => withStore(async (store) => {
  await store.link(tg);
  assert.deepEqual(await store.link({ ...tg, householdId: 'h2' }), { ok: false, reason: 'chat_linked_elsewhere' });
  assert.equal(await store.getLink('h2'), null);
  assert.deepEqual(await store.link({ ...tg, chatId: '   ' }), { ok: false, reason: 'invalid_chat' });
  assert.deepEqual(await store.link({ ...tg, chatId: 'x'.repeat(129) }), { ok: false, reason: 'invalid_chat' });
  assert.deepEqual(await store.link({ ...tg, channel: 'sms' }), { ok: false, reason: 'invalid_chat' });
}));

test('concurrent links of one chat to two households: exactly one wins', { skip }, () => withStore(async (store) => {
  const results = await Promise.all(['h1', 'h2', 'h3'].map((householdId) => store.link({ ...tg, householdId })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => !r.ok && r.reason === 'chat_linked_elsewhere').length, 2);
}));

test('recordDelivery is idempotent and the sink dedupes redelivered outbox events', { skip }, () => withStore(async (store, db) => {
  assert.equal(await store.hasDelivered(7), false);
  await store.recordDelivery(7, 'h1');
  await store.recordDelivery(7, 'h1');
  assert.equal(await store.hasDelivered(7), true);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM house_chat_deliveries')).rows[0].n, 1);

  await store.link(tg);
  await store.setOptIn('h1', true);
  const sent = [];
  const sink = createHouseChatSink({ store, transports: { telegram: { send: async (m) => void sent.push(m) } }, allowedTestChatIds: new Set(['tg-test']) });
  const ev = { pos: 42, type: 'rota.turn', payload: { householdId: 'h1', day: 'Tue', member: 'Sam', chore: 'Dishes', status: 'claimed' } };
  await sink.apply(ev);
  await sink.apply(ev);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].idempotencyKey, 'house-chat:42');
  assert.equal(await store.hasDelivered(42), true);
}));
