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

test('each refusal names its first problem, envelope before props, in a fixed order', () => {
  const error = (event) => parseAnalyticsEvent(event).error;
  assert.equal(error({ ...base, extra: 1, eventId: 'x' }), 'disallowed field: extra');
  assert.equal(error({ ...base, eventId: 'x', eventName: 'nope', subjectId: 'y' }), 'invalid eventId');
  assert.equal(error({ ...base, eventName: 'nope', subjectId: 'y' }), 'unknown eventName');
  assert.equal(error({ ...base, subjectId: 'y', occurredAt: 'z' }), 'invalid subjectId');
  assert.equal(error({ ...base, occurredAt: '2026-13-45T99:00:00.000Z', schemaVersion: '0' }), 'invalid occurredAt');
  assert.equal(error({ ...base, schemaVersion: '0', props: 1 }), 'unsupported schemaVersion');
  assert.equal(error({ ...base, props: [] }), 'props must be an object');
  assert.equal(error({ ...base, props: { platform: 'beos', durationMs: -1 } }), 'invalid enum prop: platform');
  assert.equal(error({ ...base, props: { durationMs: Infinity } }), 'invalid numeric prop: durationMs');
  assert.equal(error({ ...base, props: { isOffline: 'no' } }), 'invalid boolean prop: isOffline');
  assert.equal(error({ ...base, props: { note: 1 } }), 'disallowed prop: note');
});

test('the parsed event is the one checked: each envelope field is read once', () => {
  let reads = 0;
  const names = ['first_rift_cleared', 'arbitrary_event'];
  const event = { ...base };
  Object.defineProperty(event, 'eventName', { enumerable: true, get: () => names[Math.min(reads++, 1)] });
  const parsed = parseAnalyticsEvent(event);
  assert.deepEqual([parsed.ok, parsed.value?.eventName, reads], [true, 'first_rift_cleared', 1]);
});
