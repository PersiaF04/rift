import test from 'node:test';
import assert from 'node:assert/strict';
import { createHouseChatAdmin } from '../../services/notifier/src/house-chat/admin.ts';
import { formatHouseChatEvent } from '../../services/notifier/src/house-chat/format.ts';

const ROLES = { 'h1:lead': 'lead', 'h1:mem': 'member', 'h2:other': 'lead' };
const roleOf = async (h, p) => ROLES[`${h}:${p}`] ?? null;

function fakeStore() {
  const links = new Map();
  const calls = [];
  return {
    calls,
    async link(input) { calls.push(['link', input]); const l = { householdId: input.householdId, channel: input.channel, chatId: input.chatId, chatOptIn: false, isTestChat: true }; links.set(input.householdId, l); return { ok: true, link: l }; },
    async unlink(h) { calls.push(['unlink', h]); return links.delete(h); },
    async setOptIn(h, v) { calls.push(['setOptIn', h, v]); const l = links.get(h); if (!l) return null; l.chatOptIn = v; return { ...l }; },
  };
}

const chat = { householdId: 'h1', channel: 'telegram', chatId: 'tg-test' };

test('a lead links, opts in and unlinks; linkedBy is the acting lead', async () => {
  const store = fakeStore();
  const admin = createHouseChatAdmin(store, roleOf);
  assert.equal((await admin.link('lead', { ...chat, linkedBy: 'mem' })).ok, true);
  assert.equal(store.calls[0][1].linkedBy, 'lead');
  assert.deepEqual(await admin.setOptIn('lead', 'h1', true), { ok: true, link: { ...chat, chatOptIn: true, isTestChat: true } });
  assert.deepEqual(await admin.unlink('lead', 'h1'), { ok: true, removed: true });
  assert.deepEqual(await admin.setOptIn('lead', 'h1', true), { ok: false, reason: 'not_linked' });
});

test('members and other households are forbidden and never reach the store', async () => {
  const store = fakeStore();
  const admin = createHouseChatAdmin(store, roleOf);
  for (const actor of ['mem', 'other', 'stranger']) {
    assert.deepEqual(await admin.link(actor, chat), { ok: false, reason: 'forbidden' });
    assert.deepEqual(await admin.setOptIn(actor, 'h1', true), { ok: false, reason: 'forbidden' });
    assert.deepEqual(await admin.unlink(actor, 'h1'), { ok: false, reason: 'forbidden' });
  }
  assert.deepEqual(store.calls, []);
});

test('house-chat text never carries proof images or private player ids', () => {
  const payload = {
    householdId: 'h1', member: 'Sam', chore: 'Dishes', verdict: 'approved', xp: 40,
    playerId: 'player-7f3a', proofId: 'proof-91c2', frameUrl: 'https://cdn.example/f.jpg',
    image: 'data:image/jpeg;base64,/9j/AAAA', nonce: 'n-55e1',
  };
  for (const verdict of ['approved', 'rejected', 'pending']) {
    const msg = formatHouseChatEvent('proof.judged', { ...payload, verdict });
    assert.ok(msg);
    for (const secret of ['player-7f3a', 'proof-91c2', 'cdn.example', 'base64', 'n-55e1']) assert.ok(!msg.text.includes(secret), secret);
  }
  assert.equal(formatHouseChatEvent('proof.judged', { ...payload, member: payload.image }), null);
});
