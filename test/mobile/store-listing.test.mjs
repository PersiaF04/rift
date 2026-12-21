import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appJson = JSON.parse(readFileSync('apps/mobile/app.json', 'utf8'));
const listing = JSON.parse(readFileSync('apps/mobile/store/listing.json', 'utf8'));
const privacy = JSON.parse(readFileSync('apps/mobile/store/privacy-labels.json', 'utf8'));

test('store listing ids and age gate match app.json and PRD', () => {
  assert.equal(listing.appId.ios, appJson.expo.ios.bundleIdentifier);
  assert.equal(listing.appId.android, appJson.expo.android.package);
  assert.equal(listing.ageRating.minimumAge, 13);
  assert.equal(listing.ageRating.under13Excluded, true);
  for (const url of Object.values(listing.urls)) {
    assert.match(url, /^https:\/\/.+/);
  }
});

test('App Store and Google Play copy respects platform character limits', () => {
  const { appStore, googlePlay } = listing;
  assert.ok(appStore.name.length > 0 && appStore.name.length <= 30);
  assert.ok(appStore.subtitle.length > 0 && appStore.subtitle.length <= 30);
  assert.ok(appStore.promotionalText.length > 0 && appStore.promotionalText.length <= 170);
  assert.ok(appStore.keywords.length > 0 && appStore.keywords.length <= 100);
  assert.ok(appStore.description.length > 0 && appStore.description.length <= 4000);

  assert.ok(googlePlay.title.length > 0 && googlePlay.title.length <= 30);
  assert.ok(googlePlay.shortDescription.length > 0 && googlePlay.shortDescription.length <= 80);
  assert.ok(googlePlay.fullDescription.length > 0 && googlePlay.fullDescription.length <= 4000);
});

test('store copy is honest, has no placeholders, and avoids out-of-scope claims', () => {
  const copy = [
    listing.appStore.subtitle,
    listing.appStore.promotionalText,
    listing.appStore.description,
    listing.googlePlay.shortDescription,
    listing.googlePlay.fullDescription,
  ].join('\n');

  assert.doesNotMatch(copy, /\b(lorem ipsum|todo|tbd|placeholder)\b/i);
  assert.doesNotMatch(copy, /\b(medical|therapy|diagnos|cure|adhd)\b/i);
  assert.match(copy, /redacted on your phone/i);
  assert.match(copy, /zero-retention/i);
  assert.match(copy, /Rank E to S/i);
});

test('privacy nutrition labels and Play Data Safety align with RIFT privacy rules', () => {
  assert.equal(privacy.dataInventoryRef, 'docs/data-inventory.md');
  assert.equal(privacy.commitments.rawFramesLeaveDevice, false);
  assert.equal(privacy.commitments.zeroRetentionAiTiersOnly, true);
  assert.equal(privacy.commitments.modelsTrainedOnUserData, false);
  assert.equal(privacy.commitments.thirdPartyAdTracking, false);
  assert.equal(privacy.commitments.accountExportAvailable, true);
  assert.equal(privacy.commitments.accountHardDeleteMaxDays, 30);
  assert.equal(privacy.commitments.under13Excluded, true);

  assert.deepEqual(privacy.appStore.dataUsedToTrackYou, []);
  const linked = privacy.appStore.dataLinkedToYou.map((d) => d.category);
  for (const required of ['User Content', 'Identifiers', 'Purchases', 'Usage Data']) {
    assert.ok(linked.includes(required), `missing App Store linked category: ${required}`);
  }
  const notLinked = privacy.appStore.dataNotLinkedToYou.map((d) => d.category);
  assert.ok(notLinked.includes('Diagnostics'));

  const play = privacy.googlePlayDataSafety;
  assert.equal(play.sharesDataWithThirdParties, false);
  assert.equal(play.encryptedInTransit, true);
  assert.equal(play.encryptedAtRest, true);
  assert.equal(play.accountDeletionInAppAndWeb, true);
  assert.equal(play.deletionWindowDays, 30);
  assert.ok(play.dataTypes.length >= 5);
});
