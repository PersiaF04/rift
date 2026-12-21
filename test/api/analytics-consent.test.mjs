import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_SCHEMA_VERSION } from '../../packages/contracts/src/events.ts';
import { createAnalyticsEmitter } from '../../services/api/src/analytics/events.ts';

const validEvent = {
  eventId: 'evt_consent_01',
  eventName: 'install',
  subjectId: 'subj_anon_01',
  occurredAt: '2026-12-21T14:05:00Z',
  schemaVersion: EVENT_SCHEMA_VERSION,
  props: { platform: 'android', surface: 'mobile' },
};

function makeHarness() {
  const consents = new Map();
  const sent = [];
  const consentStore = {
    async getConsent(id) { return consents.get(id) ?? 'unset'; },
    async setConsent(rec) { consents.set(rec.subjectId, rec.analytics); },
  };
  return { emitter: createAnalyticsEmitter({ consentStore, sink: { async write(ev) { sent.push(ev); } } }), consentStore, sent };
}

test('no event is sent when consent is unset, denied or revoked', async () => {
  const { emitter, consentStore, sent } = makeHarness();
  assert.deepEqual(await emitter.emit(validEvent), { sent: false, reason: 'no_consent' });
  await consentStore.setConsent({ subjectId: validEvent.subjectId, analytics: 'denied', updatedAt: validEvent.occurredAt });
  assert.deepEqual(await emitter.emit(validEvent), { sent: false, reason: 'no_consent' });
  await consentStore.setConsent({ subjectId: validEvent.subjectId, analytics: 'granted', updatedAt: validEvent.occurredAt });
  assert.equal((await emitter.emit(validEvent)).sent, true);
  await consentStore.setConsent({ subjectId: validEvent.subjectId, analytics: 'denied', updatedAt: validEvent.occurredAt });
  assert.deepEqual(await emitter.emit(validEvent), { sent: false, reason: 'no_consent' });
  assert.equal(sent.length, 1);
});

test('invalid events are rejected before checking consent or writing to sink', async () => {
  const { emitter, consentStore, sent } = makeHarness();
  await consentStore.setConsent({ subjectId: validEvent.subjectId, analytics: 'granted', updatedAt: validEvent.occurredAt });
  const res = await emitter.emit({ ...validEvent, props: { freeText: 'private note' } });
  assert.equal(res.sent, false);
  assert.equal(res.reason, 'invalid_event');
  assert.equal(sent.length, 0);
});
