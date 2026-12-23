// Job summary for the beta release workflow (issue #105, part of).
// Reports what EAS produced. It never claims testers can install: that needs a live store check.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EAS_JSON = fileURLToPath(new URL('../../apps/mobile/eas.json', import.meta.url));

const isHttps = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

// eas prints its JSON array last; a failed build can leave log lines before it.
function parseEasJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/^\[/m);
    const end = text.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // fall through to the error below
      }
    }
    const lines = text.trim().split('\n').length;
    throw new Error(`eas build output is not valid JSON, and none of its ${lines} line(s) start a JSON array`);
  }
}

// The API base the beta build targets: the workflow env wins, else the eas.json beta profile.
export function betaApiUrl(easConfig, env = {}) {
  return env.EXPO_PUBLIC_API_URL || easConfig?.build?.beta?.env?.EXPO_PUBLIC_API_URL || 'unknown';
}

export function extractBetaBuilds(jsonText) {
  if (!jsonText || !jsonText.trim()) throw new Error('eas build output is empty');
  const data = parseEasJson(jsonText);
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
  if (/staging/i.test(apiUrl)) {
    lines.push('', '**Owner check:** this beta talks to the staging API. Point `build.beta.env.EXPO_PUBLIC_API_URL` in `apps/mobile/eas.json` at production before a wider beta.');
  }
  if (has('ios')) lines.push('', 'iOS (TestFlight):', ...IOS_STEPS.map((s, i) => `${i + 1}. ${s}`));
  if (has('android')) lines.push('', 'Android (Play internal track):', ...ANDROID_STEPS.map((s, i) => `${i + 1}. ${s}`));
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = process.argv[2];
  let body;
  try {
    if (!path || !existsSync(path)) throw new Error('eas build wrote no output file, so the build step likely failed before EAS ran');
    const text = readFileSync(path, 'utf8');
    const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run } = process.env;
    body = betaSummaryMarkdown({
      builds: extractBetaBuilds(text),
      submit: process.env.RELEASE_SUBMIT === 'true',
      platform: process.env.RELEASE_PLATFORM || 'all',
      apiUrl: betaApiUrl(JSON.parse(readFileSync(EAS_JSON, 'utf8')), process.env),
      sha: process.env.GITHUB_SHA || 'unknown',
      runUrl: `${server}/${repo}/actions/runs/${run}`,
    });
  } catch (err) {
    body = `## Beta release: no build output\n\n${err.message}. Check the build step log.\n`;
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, body);
  else console.log(body);
}
