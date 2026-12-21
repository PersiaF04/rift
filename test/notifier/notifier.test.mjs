import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotifier } from '../../services/notifier/src/notifier.ts';

function fakeStore(targetsByPlayer = {}) {
  const inbox = new Map(), status = new Map(), pending = new Map();
  const key = (id, token) => `${id}:${token}`;
  return {
    inbox, pending,
    async saveInbox(e) { if (inbox.has(e.eventId)) return 'duplicate'; inbox.set(e.eventId, e); return 'created'; },
    async targetsFor(playerId) { return targetsByPlayer[playerId] ?? []; },
    async claimDelivery(id, token) {
      const cur = status.get(key(id, token));
      if (cur === 'sending' || cur === 'sent') return false;
      status.set(key(id, token), 'sending');
      return true;
    },
    async markSent(id, token) { status.set(key(id, token), 'sent'); pending.delete(key(id, token)); },
    async markFailed(event, target, lastError) {
      status.set(key(event.eventId, target.token), 'failed');
      pending.set(key(event.eventId, target.token), { event, target, lastError });
    },
    async listPending(limit) { return [...pending.values()].slice(0, limit); },
  };
}

const sample = (eventId = 'evt-1') => ({
  eventId, playerId: 'p1', kind: 'proof_judged', title: 'Proof sealed',
  body: '+40 XP', deepLink: 'rift://result/r1', createdAt: '2026-12-06T12:00:00Z',
});
const targets = { p1: [{ platform: 'apns', token: 'ios-1' }, { platform: 'fcm', token: 'and-1' }] };

test('routes APNs and FCM and mirrors every push in the in-app inbox', async () => {
  const store = fakeStore(targets), apnsSent = [], fcmSent = [];
  const notifier = createNotifier({
    store,
    apns: { send: async (t, e) => void apnsSent.push([t.token, e.eventId]) },
    fcm: { send: async (t, e) => void fcmSent.push([t.token, e.eventId]) },
  });
  assert.deepEqual(await notifier.notify(sample()), { inbox: 'created', sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(apnsSent, [['ios-1', 'evt-1']]);
  assert.deepEqual(fcmSent, [['and-1', 'evt-1']]);
  assert.equal(store.inbox.get('evt-1').deepLink, 'rift://result/r1');
});

test('dedups repeated and concurrent deliveries for the same event id', async () => {
  const store = fakeStore(targets), calls = [];
  const sender = { send: async (t, e) => { await Promise.resolve(); calls.push([t.token, e.eventId]); } };
  const notifier = createNotifier({ store, apns: sender, fcm: sender });
  await Promise.all([notifier.notify(sample()), notifier.notify(sample())]);
  assert.deepEqual(await notifier.notify(sample()), { inbox: 'duplicate', sent: 0, skipped: 2, failed: 0 });
  assert.equal(calls.length, 2);
  assert.equal(store.inbox.size, 1);
});

test('vendor outage keeps inbox and retries failed push without duplicating healthy vendor', async () => {
  const store = fakeStore(targets), apnsSent = [], fcmSent = [];
  let fcmDown = true;
  const notifier = createNotifier({
    store,
    apns: { send: async (t, e) => void apnsSent.push([t.token, e.eventId]) },
    fcm: { send: async (t, e) => { if (fcmDown) throw new Error('503'); fcmSent.push([t.token, e.eventId]); } },
  });
  assert.deepEqual(await notifier.notify(sample()), { inbox: 'created', sent: 1, skipped: 0, failed: 1 });
  assert.equal(store.inbox.size, 1);
  assert.equal(store.pending.size, 1);

  fcmDown = false;
  assert.deepEqual(await notifier.flushPending(), { sent: 1, skipped: 0, failed: 0 });
  assert.deepEqual(await notifier.notify(sample()), { inbox: 'duplicate', sent: 0, skipped: 2, failed: 0 });
  assert.deepEqual(apnsSent, [['ios-1', 'evt-1']]);
  assert.deepEqual(fcmSent, [['and-1', 'evt-1']]);
  assert.equal(store.pending.size, 0);
  assert.equal(store.inbox.size, 1);
});

test('saves to in-app inbox even when the player has no push devices', async () => {
  const store = fakeStore({}), noop = { send: async () => { throw new Error('unexpected'); } };
  assert.deepEqual(await createNotifier({ store, apns: noop, fcm: noop }).notify(sample('evt-2')), {
    inbox: 'created', sent: 0, skipped: 0, failed: 0,
  });
  assert.equal(store.inbox.size, 1);
});
