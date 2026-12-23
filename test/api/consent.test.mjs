import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_AGE, checkAgeGate, normalizeRegion, createMemoryConsentStore, recordConsent, checkConsent } from '../../services/api/src/consent/index.ts';

const mk = () => {
  const state = { now: new Date('2026-12-21T12:00:00.000Z'), versions: { terms: '2026-12-01', privacy: '2026-12-01' } };
  const store = createMemoryConsentStore();
  return { state, store, deps: { store, now: () => state.now, currentVersions: () => state.versions } };
};

test('age gate blocks under-13 and allows exact 13th birthday', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');
  assert.equal(MIN_AGE, 13);
  assert.deepEqual(checkAgeGate('2013-12-22', now), { allowed: false, reason: 'under_age' });
  assert.deepEqual(checkAgeGate('2013-12-21', now), { allowed: true, age: 13 });
  assert.deepEqual(checkAgeGate('2013-12-20', now), { allowed: true, age: 13 });
});

test('age gate handles leap-day births and rejects invalid or future dates', () => {
  assert.deepEqual(checkAgeGate('2012-02-29', new Date('2025-02-28T23:59:59.000Z')), { allowed: false, reason: 'under_age' });
  assert.deepEqual(checkAgeGate('2012-02-29', new Date('2025-03-01T00:00:00.000Z')), { allowed: true, age: 13 });
  assert.deepEqual(checkAgeGate('2025-02-29', new Date('2026-12-21T00:00:00.000Z')), { allowed: false, reason: 'invalid_birth_date' });
  assert.deepEqual(checkAgeGate('2026-12-22', new Date('2026-12-21T00:00:00.000Z')), { allowed: false, reason: 'invalid_birth_date' });
  assert.deepEqual(checkAgeGate('not-a-date', new Date('2026-12-21T00:00:00.000Z')), { allowed: false, reason: 'invalid_birth_date' });
  const now = new Date('2026-12-01T00:00:00.000Z');
  assert.deepEqual(checkAgeGate('2027-01-01', now), { allowed: false, reason: 'invalid_birth_date' });
  assert.deepEqual(checkAgeGate('2026-12-02', now), { allowed: false, reason: 'invalid_birth_date' });
  assert.deepEqual(checkAgeGate('2026-12-01', now), { allowed: false, reason: 'under_age' });
  assert.deepEqual(checkAgeGate('2013-11-30', now), { allowed: true, age: 13 });
  assert.deepEqual(checkAgeGate('2013-12-02', now), { allowed: false, reason: 'under_age' });
  assert.deepEqual(checkAgeGate('1990-01-31', now), { allowed: true, age: 36 });
});

test('region normalizes ISO alpha-2 and rejects invalid, alias, or non-ASCII codes', () => {
  assert.equal(normalizeRegion(' gb '), 'GB');
  assert.equal(normalizeRegion('US'), 'US');
  assert.equal(normalizeRegion('UK'), null);
  assert.equal(normalizeRegion('ZZ'), null);
  assert.equal(normalizeRegion('ß'), null);
  assert.equal(normalizeRegion('USA'), null);
  assert.equal(normalizeRegion('1A'), null);
  assert.equal(normalizeRegion(''), null);
});

test('recordConsent blocks under-13, bad region, and stale versions without storing', async () => {
  const { deps, store } = mk();
  const base = { playerId: 'p1', birthDate: '2010-05-01', region: 'gb', termsVersion: '2026-12-01', privacyVersion: '2026-12-01' };
  assert.deepEqual(await recordConsent(deps, { ...base, birthDate: '2014-01-01' }), { ok: false, reason: 'under_age' });
  assert.deepEqual(await recordConsent(deps, { ...base, region: 'UKK' }), { ok: false, reason: 'invalid_region' });
  assert.deepEqual(await recordConsent(deps, { ...base, termsVersion: '2025-01-01' }), { ok: false, reason: 'stale_version' });
  assert.equal(await store.latest('p1'), null);
});

test('recordConsent stores version, region and timestamp idempotently', async () => {
  const { deps, state } = mk();
  const input = { playerId: 'p1', birthDate: '2000-01-01', region: 'de', termsVersion: '2026-12-01', privacyVersion: '2026-12-01' };
  const first = await recordConsent(deps, input);
  assert.equal(first.ok, true);
  assert.deepEqual(first.record, {
    playerId: 'p1', region: 'DE', termsVersion: '2026-12-01', privacyVersion: '2026-12-01', acceptedAt: '2026-12-21T12:00:00.000Z',
  });
  state.now = new Date('2026-12-21T13:00:00.000Z');
  const dup = await recordConsent(deps, input);
  assert.equal(dup.ok, true);
  assert.equal(dup.record.acceptedAt, '2026-12-21T12:00:00.000Z');
});

test('consent is re-asked when terms or privacy version changes, keeping history', async () => {
  const { deps, state, store } = mk();
  assert.deepEqual(await checkConsent(deps, 'p1'), { ok: false, needsConsent: ['terms', 'privacy'], record: null });
  await recordConsent(deps, { playerId: 'p1', birthDate: '2000-01-01', region: 'US', termsVersion: '2026-12-01', privacyVersion: '2026-12-01' });
  assert.equal((await checkConsent(deps, 'p1')).ok, true);

  state.versions = { terms: '2027-01-01', privacy: '2026-12-01' };
  assert.deepEqual((await checkConsent(deps, 'p1')).needsConsent, ['terms']);

  state.versions = { terms: '2026-12-01', privacy: '2027-01-01' };
  assert.deepEqual((await checkConsent(deps, 'p1')).needsConsent, ['privacy']);

  state.versions = { terms: '2027-01-01', privacy: '2027-01-01' };
  assert.deepEqual((await checkConsent(deps, 'p1')).needsConsent, ['terms', 'privacy']);

  state.now = new Date('2027-01-02T09:00:00.000Z');
  await recordConsent(deps, { playerId: 'p1', birthDate: '2000-01-01', region: 'US', termsVersion: '2027-01-01', privacyVersion: '2027-01-01' });
  assert.equal((await checkConsent(deps, 'p1')).ok, true);
  assert.equal((await store.history('p1')).length, 2);
});
