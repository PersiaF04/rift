import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PLACEHOLDER_HOSTS = ['example.com', 'example.org', 'localhost', 'placeholder.com', 'yourdomain.com'];
const REQUIRED_CLAIMS = [/redacted on your phone/i, /zero-retention/i, /Rank E to S/i];

/** Pure check of the store listing before submission. `strict` makes a pending review fatal. */
export function checkSubmissionReadiness({ listing, privacy, inventoryText, strict = false }) {
  const problems = [];
  const warnings = [];

  if (listing.reviewStatus !== 'approved') {
    (strict ? problems : warnings).push(`reviewStatus is "${listing.reviewStatus}", owner sign-off needed`);
  }
  for (const [name, url] of Object.entries(listing.urls ?? {})) {
    let host = '';
    try { host = new URL(url).hostname; } catch { problems.push(`urls.${name} is not a valid URL`); continue; }
    if (PLACEHOLDER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) problems.push(`urls.${name} uses placeholder host ${host}`);
  }

  const c = privacy.commitments ?? {};
  if (!privacy.dataInventoryRef || !inventoryText) problems.push('privacy labels do not resolve to docs/data-inventory.md');
  else if (!/zero-retention/i.test(inventoryText)) problems.push('data inventory no longer states zero-retention');
  if (c.rawFramesLeaveDevice !== false) problems.push('commitments.rawFramesLeaveDevice must be false');
  if (c.zeroRetentionAiTiersOnly !== true) problems.push('commitments.zeroRetentionAiTiersOnly must be true');
  if (c.modelsTrainedOnUserData !== false) problems.push('commitments.modelsTrainedOnUserData must be false');
  if (c.thirdPartyAdTracking !== false) problems.push('commitments.thirdPartyAdTracking must be false');
  if (c.under13Excluded !== true || listing.ageRating?.under13Excluded !== true) problems.push('under-13 users must be excluded in listing and privacy labels');
  if (c.accountHardDeleteMaxDays !== privacy.googlePlayDataSafety?.deletionWindowDays) problems.push('deletion window differs between commitments and Play Data Safety');

  const copy = [listing.appStore?.description, listing.googlePlay?.fullDescription].join('\n');
  for (const re of REQUIRED_CLAIMS) if (!re.test(copy)) problems.push(`listing copy lacks required claim ${re}`);

  return { ok: problems.length === 0, problems, warnings };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const listing = JSON.parse(read('./listing.json'));
  const privacy = JSON.parse(read('./privacy-labels.json'));
  const inventoryText = read('../../../docs/data-inventory.md');
  const r = checkSubmissionReadiness({ listing, privacy, inventoryText, strict: process.argv.includes('--strict') });
  for (const w of r.warnings) console.warn(`warning: ${w}`);
  for (const p of r.problems) console.error(`problem: ${p}`);
  process.exit(r.ok ? 0 : 1);
}
