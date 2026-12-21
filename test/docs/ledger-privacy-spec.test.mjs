import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const spec = readFileSync(new URL('../../docs/prd/ledger-privacy.md', import.meta.url), 'utf8');

test('spec covers all five required sections from issue #114', () => {
  for (const heading of [
    '## 1. Who can share',
    '## 2. Default visibility and expiry',
    '## 3. Household consent',
    '## 4. Revocation and cache invalidation',
    '## 5. What a viewer sees',
  ]) {
    assert.ok(spec.includes(heading), `missing section: ${heading}`);
  }
});

test('who can share enforces solo owner, household lead, and eligibility gates', () => {
  assert.match(spec, /Solo Ledger.*player_id/i);
  assert.match(spec, /Household Ledger.*`lead`/i);
  assert.match(spec, /13\+/);
  assert.match(spec, /moderation hold/i);
});

test('default visibility is private and link expiry defaults to 7 days with 30-day cap', () => {
  assert.match(spec, /Default visibility:\*\*\s*`private`/);
  assert.match(spec, /Default expiry \(`link`\):\*\*\s*`7 days`/);
  assert.match(spec, /`24 hours`,\s*`7 days`.*`30 days`/);
  assert.match(spec, /128-bit CSPRNG/);
  assert.match(spec, /SHA-256/);
  assert.match(spec, /X-Robots-Tag:\s*noindex, nofollow, noarchive/);
});

test('household consent defaults off and excludes non-consenting members', () => {
  assert.match(spec, /`ledger_share_consent`.*defaults to `off`/);
  assert.match(spec, /Not consented.*excluded/i);
  assert.match(spec, /No silent re-consent/i);
});

test('revocation names isolation, outbox, 410 Gone, no-store, signed URL TTL and CDN SLO', () => {
  assert.match(spec, /SELECT \.\.\. FOR UPDATE/);
  assert.match(spec, /SERIALIZABLE/);
  assert.match(spec, /idempotency key/i);
  assert.match(spec, /ledger\.share\.revoked/);
  assert.match(spec, /410 Gone/);
  assert.match(spec, /Cache-Control:\s*no-store/);
  assert.match(spec, /TTL ≤ 5 minutes/);
  assert.match(spec, /≤ 60 seconds/);
  assert.match(spec, /no room photos/i);
});

test('viewer surface enforces redacted-only media, EXIF stripping, Get RIFT CTA and Report', () => {
  assert.match(spec, /Redacted-only panel images/i);
  assert.match(spec, /EXIF\/GPS stripped/i);
  assert.match(spec, /`Get RIFT`/);
  assert.match(spec, /`Report`/);
  assert.match(spec, /E10\.R5/);
});
