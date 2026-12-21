import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_SCHEMA_VERSION, parseAnalyticsEvent } from '../../packages/contracts/src/events.ts';

const base = {
  eventId: 'evt_01JABC1234',
  eventName: 'first_rift_cleared',
  subjectId: 'subj_9f8e7d6c',
  occurredAt: '2026-12-21T14:00:00.000Z',
  schemaVersion: EVENT_SCHEMA_VERSION,
  props: { platform: 'ios', taskType: 'dishes', durationMs: 4200, isOffline: false },
};

test('event schema accepts valid structured events with allowlisted props', () => {
  assert.deepEqual(parseAnalyticsEvent(base), { ok: true, value: base });
});

test('event schema rejects images, binary payloads and free text', () => {
  assert.equal(parseAnalyticsEvent({ ...base, image: 'data:image/png;base64,AAAA' }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { frame: new Uint8Array([1, 2, 3]) } }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { note: 'cleaned the sink' } }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { platform: 'free text here' } }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, subjectId: 'player@example.com' }).ok, false);
});

test('event schema rejects unknown events, bad dates/numbers, prototype keys and inherited props', () => {
  assert.equal(parseAnalyticsEvent({ ...base, eventName: 'arbitrary_event' }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, occurredAt: 'not-a-date' }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { durationMs: -1 } }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { durationMs: Number.NaN } }).ok, false);
  assert.equal(parseAnalyticsEvent({ ...base, props: { toString: 'ios' } }).ok, false);
  assert.equal(parseAnalyticsEvent(Object.create(base)).ok, false);
});
