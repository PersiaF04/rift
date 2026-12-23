import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSubmissionReadiness } from '../../apps/mobile/store/readiness.mjs';

const load = () => ({
  listing: JSON.parse(readFileSync('apps/mobile/store/listing.json', 'utf8')),
  privacy: JSON.parse(readFileSync('apps/mobile/store/privacy-labels.json', 'utf8')),
  inventoryText: readFileSync('docs/data-inventory.md', 'utf8'),
});

test('real listing passes non-strict with a pending-review warning', () => {
  const r = checkSubmissionReadiness(load());
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
});

test('strict mode fails while pending and passes once approved', () => {
  const d = load();
  assert.equal(checkSubmissionReadiness({ ...d, strict: true }).ok, false);
  d.listing.reviewStatus = 'approved';
  assert.equal(checkSubmissionReadiness({ ...d, strict: true }).ok, true);
});

test('drift is rejected', () => {
  const cases = [
    (d) => { d.listing.urls.privacyPolicy = 'https://example.com/privacy'; },
    (d) => { d.privacy.commitments.rawFramesLeaveDevice = true; },
    (d) => { d.listing.appStore.description = d.listing.appStore.description.replace(/zero-retention/gi, 'safe'); d.listing.googlePlay.fullDescription = d.listing.googlePlay.fullDescription.replace(/zero-retention/gi, 'safe'); },
    (d) => { d.inventoryText = ''; },
    (d) => { d.privacy.commitments.under13Excluded = false; },
  ];
  for (const mutate of cases) {
    const d = load();
    mutate(d);
    assert.equal(checkSubmissionReadiness(d).ok, false, String(mutate));
  }
});

test('each drift names its exact problem, in listing, privacy, then copy order', () => {
  const d = load();
  d.listing.urls.support = 'not a url';
  d.listing.urls.marketing = 'https://www.yourdomain.com/rift';
  Object.assign(d.privacy.commitments, { zeroRetentionAiTiersOnly: false, modelsTrainedOnUserData: true, thirdPartyAdTracking: true, accountHardDeleteMaxDays: -1 });
  d.inventoryText = 'no retention promise here';
  d.listing.ageRating = {};
  d.listing.appStore.description = '';
  d.listing.googlePlay.fullDescription = 'Rank E to S';
  assert.deepEqual(checkSubmissionReadiness(d).problems, [
    'urls.marketing uses placeholder host www.yourdomain.com',
    'urls.support is not a valid URL',
    'data inventory no longer states zero-retention',
    'commitments.zeroRetentionAiTiersOnly must be true',
    'commitments.modelsTrainedOnUserData must be false',
    'commitments.thirdPartyAdTracking must be false',
    'under-13 users must be excluded in listing and privacy labels',
    'deletion window differs between commitments and Play Data Safety',
    'listing copy lacks required claim /redacted on your phone/i',
    'listing copy lacks required claim /zero-retention/i',
  ]);
});
