import test from 'node:test';
import assert from 'node:assert/strict';
import { formatHouseChatEvent } from '../../services/notifier/src/house-chat/format.ts';
import { createHouseChatSink } from '../../services/notifier/src/house-chat/dispatcher.ts';

function fakeStore(links) {
  const delivered = new Set();
  return { delivered, getLink: async (id) => links[id] ?? null, hasDelivered: async (p) => delivered.has(p), recordDelivery: async (p) => void delivered.add(p) };
}

const rotaEv = { pos: 1, type: 'rota.published', payload: { householdId: 'h1', week: '2026-W52', turns: [{ day: 'Mon', member: 'Sam', chore: 'Bins' }] } };
const turnEv = { pos: 2, type: 'rota.turn', payload: { householdId: 'h1', day: 'Tue', member: 'Persia', chore: 'Dishes', status: 'swapped' } };
const resultEv = {
  pos: 3, type: 'proof.judged',
  payload: { householdId: 'h1', member: 'Sam', chore: 'Bins', verdict: 'approved', xp: 40, proofImageUrl: 'https://cdn.example/p.jpg', media: ['secret'] },
};

test('formats rota, turns and results as text and never includes proof images', () => {
  assert.equal(formatHouseChatEvent(rotaEv.type, rotaEv.payload).text, 'Rota set for 2026-W52.\nMon: Sam — Bins');
  assert.equal(formatHouseChatEvent(turnEv.type, turnEv.payload).text, 'Persia: Dishes (Tue) is swapped.');
  const res = formatHouseChatEvent(resultEv.type, resultEv.payload);
  assert.equal(res.text, 'Sam cleared Bins (+40 XP).');
  assert.ok(!res.text.includes('cdn.example') && !res.text.includes('secret'));
  assert.equal(formatHouseChatEvent('proof.judged', { householdId: 'h1', member: 'Sam', chore: 'data:image/png;base64,AAA', verdict: 'approved' }), null);
  assert.equal(formatHouseChatEvent('proof.judged', { householdId: 'h1', member: 'Sam', chore: 'Bins', verdict: 'rejected' }).text, "Sam's Bins was rejected. Appeal is open.");
  assert.equal(formatHouseChatEvent('proof.judged', { householdId: 'h1', member: 'Sam', chore: 'Bins', verdict: 'pending' }).text, "Sam's Bins is pending verification.");
  assert.equal(formatHouseChatEvent('xp.awarded', { householdId: 'h1' }), null);
});

test('skips households without opt-in or without a linked chat', async () => {
  const sent = [];
  const store = fakeStore({ h1: { householdId: 'h1', channel: 'telegram', chatId: 't-1', chatOptIn: false, isTestChat: true } });
  const sink = createHouseChatSink({ store, transports: { telegram: { send: async (m) => void sent.push(m) } } });
  await sink.apply(rotaEv);
  await sink.apply({ ...rotaEv, pos: 9, payload: { ...rotaEv.payload, householdId: 'h-none' } });
  assert.deepEqual(sent, []);
});

test('blocks live chats and unapproved test chat IDs until launch', async () => {
  const sent = [], transport = { send: async (m) => void sent.push(m) };
  const liveStore = fakeStore({ h1: { householdId: 'h1', channel: 'whatsapp', chatId: 'wa-live', chatOptIn: true, isTestChat: false } });
  await createHouseChatSink({ store: liveStore, transports: { whatsapp: transport } }).apply(rotaEv);
  assert.deepEqual(sent, []);

  const testStore = fakeStore({ h1: { householdId: 'h1', channel: 'telegram', chatId: 'tg-other', chatOptIn: true, isTestChat: true } });
  await createHouseChatSink({ store: testStore, transports: { telegram: transport }, allowedTestChatIds: new Set(['tg-test']) }).apply(rotaEv);
  assert.deepEqual(sent, []);

  await createHouseChatSink({ store: liveStore, transports: { whatsapp: transport }, allowLiveChats: true }).apply(rotaEv);
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0]).sort(), ['channel', 'chatId', 'idempotencyKey', 'text']);
});

test('dedupes by outbox pos, retries after transport failure, and throws on missing transport', async () => {
  const sent = [];
  let failOnce = true;
  const store = fakeStore({ h1: { householdId: 'h1', channel: 'telegram', chatId: 'tg-test', chatOptIn: true, isTestChat: true } });
  const transport = { send: async (m) => { if (failOnce) { failOnce = false; throw new Error('down'); } sent.push(m); } };
  const sink = createHouseChatSink({ store, transports: { telegram: transport }, allowedTestChatIds: new Set(['tg-test']) });

  await assert.rejects(sink.apply(resultEv), /down/);
  assert.equal(store.delivered.size, 0);
  await sink.apply(resultEv);
  await sink.apply(resultEv);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].idempotencyKey, 'house-chat:3');

  const noTransportSink = createHouseChatSink({ store: fakeStore({ h1: { householdId: 'h1', channel: 'whatsapp', chatId: 'wa-1', chatOptIn: true, isTestChat: true } }), transports: {} });
  await assert.rejects(noTransportSink.apply(turnEv), /No house-chat transport/);
});

test('formatter drops incomplete or unknown events and defaults a turn to due', () => {
  const h = { householdId: 'h1' };
  const cases = [
    [['rota.turn', { ...h, day: 'Tue', member: 'Sam', chore: 'Bins' }], 'Sam: Bins (Tue) is due.'],
    [['rota.turn', { ...h, day: 'Tue', member: 'Sam', chore: 'Bins', status: 'late' }], null],
    [['rota.turn', { ...h, day: 'Tue', member: 'Sam', chore: 'Bins', status: null }], null],
    [['rota.turn', { ...h, day: 'Tue', member: 'Sam' }], null],
    [['rota.published', { ...h, week: '2026-W52', turns: [] }], null],
    [['rota.published', { ...h, week: '2026-W52', turns: [{ day: 'Mon', member: 'Sam', chore: 'Bins' }, { day: 'Tue', member: 'Ana' }] }], null],
    [['rota.published', { ...h, turns: [{ day: 'Mon', member: 'Sam', chore: 'Bins' }] }], null],
    [['proof.judged', { ...h, member: 'Sam', chore: 'Bins', verdict: 'approved', xp: -5 }], 'Sam cleared Bins.'],
    [['proof.judged', { ...h, member: 'Sam', chore: 'Bins', verdict: 'approved', xp: 0 }], 'Sam cleared Bins (+0 XP).'],
    [['proof.judged', { ...h, member: 'Sam', chore: 'Bins', verdict: 'maybe' }], null],
    [['proof.judged', { ...h, member: 'Sam', chore: 'Bins' }], null],
    [['proof.judged', { member: 'Sam', chore: 'Bins', verdict: 'pending' }], null],
    [['toString', { ...h }], null],
    [['rota.turn', ['h1']], null],
  ];
  for (const [[type, payload], text] of cases) {
    assert.equal(formatHouseChatEvent(type, payload)?.text ?? null, text, `${type} ${JSON.stringify(payload)}`);
  }
});
