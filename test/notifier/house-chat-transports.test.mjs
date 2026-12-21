import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramTransport, telegramTransportFromEnv } from '../../services/notifier/src/house-chat/telegram.ts';
import { createWhatsAppTransport, whatsAppTransportFromEnv } from '../../services/notifier/src/house-chat/whatsapp.ts';

function fakeFetch(status = 200, body = { ok: true }) {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: status < 400, status, json: async () => body }; };
  return { fn, calls };
}
const allowed = new Set(['t-1', '447700900001']);
const msg = (channel, chatId, text = 'Sam cleared Bins (+40 XP).') => ({ channel, chatId, text, idempotencyKey: 'house-chat:3' });

test('telegram sends a text-only sendMessage and never a media method', async () => {
  const f = fakeFetch();
  await createTelegramTransport({ botToken: 'tok', fetch: f.fn, allowedTestChatIds: allowed }).send(msg('telegram', 't-1'));
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, 'https://api.telegram.org/bottok/sendMessage');
  assert.deepEqual(Object.keys(f.calls[0].body).sort(), ['chat_id', 'link_preview_options', 'text']);
  assert.equal(f.calls[0].body.text, 'Sam cleared Bins (+40 XP).');
  assert.doesNotMatch(f.calls[0].url, /send(Photo|Document|Video|MediaGroup)/);
});

test('whatsapp sends a type "text" message with bearer auth and no media fields', async () => {
  const f = fakeFetch();
  await createWhatsAppTransport({ accessToken: 'wa', phoneNumberId: 'pn1', fetch: f.fn, allowedTestChatIds: allowed }).send(msg('whatsapp', '447700900001'));
  const c = f.calls[0];
  assert.equal(c.url, 'https://graph.facebook.com/v21.0/pn1/messages');
  assert.equal(c.init.headers.authorization, 'Bearer wa');
  assert.deepEqual(c.body, { messaging_product: 'whatsapp', recipient_type: 'individual', to: '447700900001', type: 'text', text: { body: 'Sam cleared Bins (+40 XP).', preview_url: false } });
});

test('both transports block non-allowlisted chats before launch without calling the API', async () => {
  const f = fakeFetch();
  const tg = createTelegramTransport({ botToken: 'tok', fetch: f.fn, allowedTestChatIds: allowed });
  const wa = createWhatsAppTransport({ accessToken: 'wa', phoneNumberId: 'pn1', fetch: f.fn, allowedTestChatIds: allowed });
  await assert.rejects(tg.send(msg('telegram', 'live-chat')), { name: 'ChatTransportError', retryable: false });
  await assert.rejects(wa.send(msg('whatsapp', '447700900999')), /not an allowlisted test chat/);
  await assert.rejects(tg.send(msg('whatsapp', 't-1')), /telegram transport got a whatsapp message/);
  await assert.rejects(tg.send(msg('telegram', 't-1', '   ')), /empty/);
  await assert.rejects(wa.send(msg('whatsapp', '447700900001', 'x'.repeat(4097))), /too long/);
  assert.equal(f.calls.length, 0);
  const live = createTelegramTransport({ botToken: 'tok', fetch: f.fn, allowedTestChatIds: new Set(), allowLiveChats: true });
  await live.send(msg('telegram', 'live-chat'));
  assert.equal(f.calls.length, 1);
});

test('API errors are classified as retryable or not and never leak the token', async () => {
  const cases = [[500, true], [429, true], [400, false], [403, false]];
  for (const [status, retryable] of cases) {
    const tg = createTelegramTransport({ botToken: 'secret-tok', fetch: fakeFetch(status, { ok: false }).fn, allowedTestChatIds: allowed });
    await assert.rejects(tg.send(msg('telegram', 't-1')), (e) => e.retryable === retryable && !e.message.includes('secret-tok'));
    const wa = createWhatsAppTransport({ accessToken: 'secret-wa', phoneNumberId: 'pn1', fetch: fakeFetch(status, {}).fn, allowedTestChatIds: allowed });
    await assert.rejects(wa.send(msg('whatsapp', '447700900001')), (e) => e.retryable === retryable && !e.message.includes('secret-wa'));
  }
  const okFalse = createTelegramTransport({ botToken: 'tok', fetch: fakeFetch(200, { ok: false }).fn, allowedTestChatIds: allowed });
  await assert.rejects(okFalse.send(msg('telegram', 't-1')), /sendMessage failed \(200\)/);
  const boom = async () => { throw new Error('ECONNRESET https://api.telegram.org/botsecret-tok'); };
  const net = createTelegramTransport({ botToken: 'secret-tok', fetch: boom, allowedTestChatIds: allowed });
  await assert.rejects(net.send(msg('telegram', 't-1')), (e) => e.retryable === true && !e.message.includes('secret-tok'));
});

test('env factories read names from env, require tokens and default to test chats only', async () => {
  assert.throws(() => telegramTransportFromEnv({}, fakeFetch().fn), /TELEGRAM_BOT_TOKEN is not set/);
  assert.throws(() => whatsAppTransportFromEnv({ WHATSAPP_ACCESS_TOKEN: 'a' }, fakeFetch().fn), /WHATSAPP_PHONE_NUMBER_ID is not set/);
  const f = fakeFetch();
  const tg = telegramTransportFromEnv({ TELEGRAM_BOT_TOKEN: 'tok', HOUSE_CHAT_TEST_CHAT_IDS: ' t-1 , t-2 ' }, f.fn);
  await tg.send(msg('telegram', 't-2'));
  await assert.rejects(tg.send(msg('telegram', 'live')), /allowlisted/);
  const wa = whatsAppTransportFromEnv({ WHATSAPP_ACCESS_TOKEN: 'a', WHATSAPP_PHONE_NUMBER_ID: 'p', HOUSE_CHAT_ALLOW_LIVE: 'true' }, f.fn);
  await wa.send(msg('whatsapp', 'any'));
  assert.equal(f.calls.length, 2);
});
