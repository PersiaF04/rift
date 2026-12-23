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
