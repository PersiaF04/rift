import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotifier } from '../../services/notifier/src/notifier.ts';

function fakeStore(targetsByPlayer = {}) {
  const inbox = new Map(), rows = new Map();
  let seq = 0;
  const key = (id, token) => `${id}:${token}`;
  return {
    inbox, rows,
    async saveInbox(e) { if (inbox.has(e.eventId)) return 'duplicate'; inbox.set(e.eventId, e); return 'created'; },
    async targetsFor(playerId) { return targetsByPlayer[playerId] ?? []; },
    async claimDelivery(event, target, nowMs, leaseMs) {
      const k = key(event.eventId, target.token), cur = rows.get(k);
      if (cur && (cur.status === 'sent' || (cur.status === 'sending' && cur.leaseUntil > nowMs))) return null;
      const claimId = ++seq;
      rows.set(k, { event, target, status: 'sending', leaseUntil: nowMs + leaseMs, claimId });
      return claimId;
    },
    async markSent(id, token, claimId) { const r = rows.get(key(id, token)); if (r?.claimId === claimId) r.status = 'sent'; },
    async markFailed(event, target, claimId, lastError) {
      const r = rows.get(key(event.eventId, target.token));
      if (r?.claimId === claimId) Object.assign(r, { status: 'failed', leaseUntil: 0, lastError });
    },
    async listPending(limit, nowMs) {
      return [...rows.values()].filter((r) => r.status === 'failed' || (r.status === 'sending' && r.leaseUntil <= nowMs)).slice(0, limit);
    },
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
  fcmDown = false;
  assert.deepEqual(await notifier.flushPending(), { sent: 1, skipped: 0, failed: 0 });
  assert.deepEqual(await notifier.notify(sample()), { inbox: 'duplicate', sent: 0, skipped: 2, failed: 0 });
  assert.deepEqual(apnsSent, [['ios-1', 'evt-1']]);
  assert.deepEqual(fcmSent, [['and-1', 'evt-1']]);
});

test('fenced lease recovers expired claims and ignores late failures; markSent error never marks failed', async () => {
  let t = 1000, rejectFirst, onStart;
  const started = new Promise((r) => { onStart = r; });
  const store = fakeStore({ p1: [{ platform: 'fcm', token: 'and-1' }] }), sent = [];
  const notifier = createNotifier({
    store, apns: { send: async () => {} }, now: () => t, leaseMs: 500,
    fcm: { send: async (_t, e) => { if (!rejectFirst) return new Promise((_, rej) => { rejectFirst = rej; onStart(); }); sent.push(e.eventId); } },
  });
  const stale = notifier.notify(sample('evt-race'));
  await started;
  t += 500;
  assert.deepEqual(await notifier.flushPending(), { sent: 1, skipped: 0, failed: 0 });
  rejectFirst(new Error('late timeout'));
  await stale;
  assert.equal(store.rows.get('evt-race:and-1').status, 'sent');
  assert.deepEqual(await notifier.flushPending(), { sent: 0, skipped: 0, failed: 0 });
  store.markSent = async () => { throw new Error('db'); };
  await assert.rejects(notifier.notify(sample('evt-db')), /db/);
  assert.equal(store.rows.get('evt-db:and-1').status, 'sending');
});
