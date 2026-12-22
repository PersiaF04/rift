// Job summary for the beta release workflow (issue #105, part of).
// Reports what EAS produced. It never claims testers can install: that needs a live store check.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const isHttps = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export function extractBetaBuilds(jsonText) {
  if (!jsonText || !jsonText.trim()) throw new Error('eas build output is empty');
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    throw new Error('eas build output is not valid JSON');
  }
  if (!Array.isArray(data) || data.length === 0) throw new Error('eas build output has no builds');
  return data.map((b) => {
    const buildUrl = b?.artifacts?.buildUrl || b?.buildDetailsPageUrl;
    if (!isHttps(buildUrl)) throw new Error(`build ${b?.id ?? '?'} has no https URL`);
    return { platform: String(b.platform ?? 'unknown').toLowerCase(), buildUrl, buildNumber: b.appBuildVersion ?? null };
  });
}

const IOS_STEPS = [
  'App Store Connect: wait for TestFlight processing and answer export compliance.',
  'Add the build to the internal testing group.',
  'Install from TestFlight on a real device and record it.',
];
const ANDROID_STEPS = [
  'Play Console, internal testing: the submit uses `releaseStatus: draft`, so roll the release out by hand.',
  'Add testers, share the opt-in link, then install from the Play Store on a real device and record it.',
];

export function betaSummaryMarkdown({ builds, submit, platform, apiUrl, sha, runUrl }) {
  const has = (p) => builds.some((b) => b.platform === p);
  const lines = [
    '## Beta build complete, not yet verified on testers\' devices',
    '',
    `Platform: ${platform}. Commit: ${sha}. API base: ${apiUrl}. [Run](${runUrl})`,
    '',
    '**Built:**',
    ...builds.map((b) => `- ${b.platform}: ${b.buildUrl}${b.buildNumber ? ` (build ${b.buildNumber})` : ''}`),
    '',
    submit
      ? '**Submission requested** (`--auto-submit`). The stores may not have accepted it yet.'
      : '**Not submitted.** Run `eas submit --profile beta` by hand to send the build to the stores.',
    '',
    '**Tester access:** unverified. Do the store steps, then check a live install on each track.',
  ];
  if (has('ios')) lines.push('', 'iOS (TestFlight):', ...IOS_STEPS.map((s, i) => `${i + 1}. ${s}`));
  if (has('android')) lines.push('', 'Android (Play internal track):', ...ANDROID_STEPS.map((s, i) => `${i + 1}. ${s}`));
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = process.argv[2];
  let body;
  try {
    const text = path && existsSync(path) ? readFileSync(path, 'utf8') : '';
    const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run } = process.env;
    body = betaSummaryMarkdown({
      builds: extractBetaBuilds(text),
      submit: process.env.RELEASE_SUBMIT === 'true',
      platform: process.env.RELEASE_PLATFORM || 'all',
      apiUrl: process.env.EXPO_PUBLIC_API_URL || 'see apps/mobile/eas.json',
      sha: process.env.GITHUB_SHA || 'unknown',
      runUrl: `${server}/${repo}/actions/runs/${run}`,
    });
  } catch (err) {
    body = `## Beta release: no build output\n\n${err.message}. Check the build step log.\n`;
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, body);
  else console.log(body);
}
