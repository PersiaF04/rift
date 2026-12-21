import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotifierModule, createHouseChatWorker, transportsFromEnv } from '../../services/notifier/src/main.ts';

function fakeOutbox(events) {
  let cursor = 0; const dead = [];
  return {
    dead, get cursorPos() { return cursor; },
    withLock: async (_c, fn) => fn(), cursor: async () => cursor,
    readAfter: async (after, limit) => events.filter((e) => e.pos > after).slice(0, limit),
    advance: async (_c, pos) => { cursor = pos; },
    deadLetter: async (_c, ev, err) => { dead.push({ pos: ev.pos, err }); cursor = ev.pos; },
  };
}
function fakeChatStore(links) {
  const delivered = new Set();
  return { delivered, getLink: async (id) => links[id] ?? null, hasDelivered: async (p) => delivered.has(p), recordDelivery: async (p) => void delivered.add(p) };
}
function fakeFetch(status = 200, body = { ok: true }) {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: status < 400, status, json: async () => body }; };
  return { fn, calls };
}

test('transportsFromEnv wires only configured channels', () => {
  const f = fakeFetch().fn;
  assert.deepEqual(Object.keys(transportsFromEnv({}, f)), []);
  assert.deepEqual(Object.keys(transportsFromEnv({ TELEGRAM_BOT_TOKEN: 't' }, f)), ['telegram']);
  assert.deepEqual(Object.keys(transportsFromEnv({ WHATSAPP_ACCESS_TOKEN: 'a', WHATSAPP_PHONE_NUMBER_ID: 'p' }, f)), ['whatsapp']);
  assert.deepEqual(Object.keys(transportsFromEnv({ TELEGRAM_BOT_TOKEN: 't', WHATSAPP_ACCESS_TOKEN: 'a', WHATSAPP_PHONE_NUMBER_ID: 'p' }, f)).sort(), ['telegram', 'whatsapp']);
});

test('house-chat worker relays outbox events to allowlisted test chats, text-only and idempotently', async () => {
  const f = fakeFetch();
  const outbox = fakeOutbox([
    { pos: 1, type: 'rota.published', payload: { householdId: 'h-tg', week: '2026-W52', turns: [{ day: 'Mon', member: 'Sam', chore: 'Bins' }] } },
    { pos: 2, type: 'proof.judged', payload: { householdId: 'h-wa', member: 'Ali', chore: 'Dishes', verdict: 'approved', xp: 30, proofImageUrl: 'https://cdn.example/secret.jpg' } },
    { pos: 3, type: 'rota.turn', payload: { householdId: 'h-off', day: 'Tue', member: 'Jo', chore: 'Floors', status: 'claimed' } },
  ]);
  const store = fakeChatStore({
    'h-tg': { householdId: 'h-tg', channel: 'telegram', chatId: 'tg-1', chatOptIn: true, isTestChat: true },
    'h-wa': { householdId: 'h-wa', channel: 'whatsapp', chatId: 'wa-1', chatOptIn: true, isTestChat: true },
    'h-off': { householdId: 'h-off', channel: 'telegram', chatId: 'tg-1', chatOptIn: false, isTestChat: true },
  });
  const env = { TELEGRAM_BOT_TOKEN: 'tok', WHATSAPP_ACCESS_TOKEN: 'wa', WHATSAPP_PHONE_NUMBER_ID: 'pn1', HOUSE_CHAT_TEST_CHAT_IDS: 'tg-1,wa-1' };
  const worker = createHouseChatWorker({ outbox, store, env, fetch: f.fn });
  assert.equal(await worker.relay.tick(), 3);
  assert.equal(outbox.cursorPos, 3);
  assert.deepEqual(outbox.dead, []);
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[0].url, /\/sendMessage$/);
  assert.equal(f.calls[1].body.type, 'text');
  assert.ok(!JSON.stringify(f.calls).includes('secret.jpg') && (await worker.relay.tick()) === 0);
});

test('house-chat worker dead-letters on transport failure and notifier module starts/stops it cleanly', async () => {
  const outbox = fakeOutbox([{ pos: 5, type: 'rota.turn', payload: { householdId: 'h1', day: 'Wed', member: 'Sam', chore: 'Bins', status: 'claimed' } }]);
  const store = fakeChatStore({ h1: { householdId: 'h1', channel: 'telegram', chatId: 'tg-1', chatOptIn: true, isTestChat: true } });
  const mod = createNotifierModule({ TELEGRAM_BOT_TOKEN: 'tok', HOUSE_CHAT_TEST_CHAT_IDS: 'tg-1' }, undefined, {
    houseChat: { outbox, store, fetch: fakeFetch(500, { ok: false }).fn, maxAttempts: 2, idleMs: 5, sleep: () => new Promise((r) => setTimeout(r, 5)) },
  });
  for (let i = 0; i < 40 && outbox.dead.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
  await mod.stop();
  assert.ok(mod.houseChat && outbox.dead.length === 1 && outbox.dead[0].pos === 5 && store.delivered.size === 0);
});
