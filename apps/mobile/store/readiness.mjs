import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PLACEHOLDER_HOSTS = ['example.com', 'example.org', 'localhost', 'placeholder.com', 'yourdomain.com'];
const REQUIRED_CLAIMS = [/redacted on your phone/i, /zero-retention/i, /Rank E to S/i];

// [commitment key, required value, problem when it differs]
const COMMITMENTS = [
  ['rawFramesLeaveDevice', false, 'commitments.rawFramesLeaveDevice must be false'],
  ['zeroRetentionAiTiersOnly', true, 'commitments.zeroRetentionAiTiersOnly must be true'],
  ['modelsTrainedOnUserData', false, 'commitments.modelsTrainedOnUserData must be false'],
  ['thirdPartyAdTracking', false, 'commitments.thirdPartyAdTracking must be false'],
];

/** Every listing URL must parse and must not point at a placeholder host. */
function urlProblems(urls = {}) {
  const problems = [];
  for (const [name, url] of Object.entries(urls)) {
    let host = '';
    try { host = new URL(url).hostname; } catch { problems.push(`urls.${name} is not a valid URL`); continue; }
    if (PLACEHOLDER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) problems.push(`urls.${name} uses placeholder host ${host}`);
  }
  return problems;
}

function inventoryProblem(privacy, inventoryText) {
  if (!privacy.dataInventoryRef || !inventoryText) return 'privacy labels do not resolve to docs/data-inventory.md';
  return /zero-retention/i.test(inventoryText) ? null : 'data inventory no longer states zero-retention';
}

/** Privacy labels must match the data inventory and the binding privacy commitments. */
function privacyProblems(privacy, listing, inventoryText) {
  const problems = [];
  const c = privacy.commitments ?? {};
  const inventory = inventoryProblem(privacy, inventoryText);
  if (inventory) problems.push(inventory);
  for (const [key, required, problem] of COMMITMENTS) if (c[key] !== required) problems.push(problem);
  if (c.under13Excluded !== true || listing.ageRating?.under13Excluded !== true) problems.push('under-13 users must be excluded in listing and privacy labels');
  if (c.accountHardDeleteMaxDays !== privacy.googlePlayDataSafety?.deletionWindowDays) problems.push('deletion window differs between commitments and Play Data Safety');
  return problems;
}

/** Pure check of the store listing before submission. `strict` makes a pending review fatal. */
export function checkSubmissionReadiness({ listing, privacy, inventoryText, strict = false }) {
  const problems = [];
  const warnings = [];

  if (listing.reviewStatus !== 'approved') {
    (strict ? problems : warnings).push(`reviewStatus is "${listing.reviewStatus}", owner sign-off needed`);
  }
  problems.push(...urlProblems(listing.urls), ...privacyProblems(privacy, listing, inventoryText));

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
