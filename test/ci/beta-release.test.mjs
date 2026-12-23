import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { betaApiUrl, betaSummaryMarkdown, extractBetaBuilds } from '../../scripts/ci/beta-release-summary.mjs';
import { BETA_COHORT_CAP, checkReleaseEnv, validateBetaConfig, validateCohortSize } from '../../scripts/ci/beta-release-preflight.mjs';
import { withAscAppId } from '../../scripts/ci/beta-release-submit-profile.mjs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

test('committed app.json and eas.json pass beta release config validation', () => {
  const result = validateBetaConfig({
    appConfig: readJson('apps/mobile/app.json'),
    easConfig: readJson('apps/mobile/eas.json'),
  });
  assert.deepEqual(result, { ok: true, errors: [] });
});

test('validateBetaConfig catches bad build type, track, versioning and id mismatches', () => {
  const appConfig = { expo: { ios: { bundleIdentifier: 'app.rift.mobile' }, android: { package: 'app.rift.mobile' } } };
  const badEas = {
    cli: { appVersionSource: 'local' },
    build: { beta: { distribution: 'internal', autoIncrement: false, android: { buildType: 'apk' } } },
    submit: { beta: { ios: { bundleIdentifier: 'wrong.ios' }, android: { applicationId: 'wrong.android', track: 'production' } } },
  };
  const { ok, errors } = validateBetaConfig({ appConfig, easConfig: badEas });
  assert.equal(ok, false);
  assert.equal(errors.length, 8);
});

test('checkReleaseEnv requires EXPO_TOKEN and EAS_PROJECT_ID and validates platform', () => {
  assert.deepEqual(checkReleaseEnv({ env: {} }), { ok: false, missing: ['EXPO_TOKEN', 'EAS_PROJECT_ID'], errors: [] });
  assert.deepEqual(checkReleaseEnv({ env: { EXPO_TOKEN: 'tok', EAS_PROJECT_ID: ' ' }, platform: 'ios' }), {
    ok: false,
    missing: ['EAS_PROJECT_ID'],
    errors: [],
  });
  assert.deepEqual(checkReleaseEnv({ env: { EXPO_TOKEN: 'tok', EAS_PROJECT_ID: 'proj' }, platform: 'android' }), {
    ok: true,
    missing: [],
    errors: [],
  });
  assert.throws(() => checkReleaseEnv({ env: {}, platform: 'web' }), /Unknown platform/);
});

test('checkReleaseEnv requires a numeric ASC_APP_ID only when submitting iOS', () => {
  const env = { EXPO_TOKEN: 'tok', EAS_PROJECT_ID: 'proj' };
  for (const platform of ['all', 'ios']) {
    assert.deepEqual(checkReleaseEnv({ env, platform, submit: true }).missing, ['ASC_APP_ID']);
    assert.equal(checkReleaseEnv({ env, platform, submit: false }).ok, true);
    assert.equal(checkReleaseEnv({ env: { ...env, ASC_APP_ID: '1234567891' }, platform, submit: true }).ok, true);
  }
  assert.equal(checkReleaseEnv({ env, platform: 'android', submit: true }).ok, true);

  const bad = checkReleaseEnv({ env: { ...env, ASC_APP_ID: 'app.rift.mobile' }, platform: 'ios', submit: true });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /ASC_APP_ID must be the numeric Apple ID/);
});

test('withAscAppId adds the app id to the beta iOS submit profile and changes nothing else', () => {
  const easConfig = readJson('apps/mobile/eas.json');
  const before = structuredClone(easConfig);
  const result = withAscAppId(easConfig, '1234567891');
  assert.deepEqual(result.submit.beta.ios, { ...before.submit.beta.ios, ascAppId: '1234567891' });
  assert.deepEqual(result.submit.beta.android, before.submit.beta.android);
  assert.deepEqual(result.build, before.build);
  assert.deepEqual(easConfig, before);
});

test('validateCohortSize enforces the beta cohort cap of 50', () => {
  assert.equal(BETA_COHORT_CAP, 50);
  assert.equal(validateCohortSize(1), true);
  assert.equal(validateCohortSize(50), true);
  assert.equal(validateCohortSize(0), false);
  assert.equal(validateCohortSize(51), false);
  assert.equal(validateCohortSize(12.5), false);
});

test('beta-release workflow runs preflight and builds the beta profile via secrets', () => {
  const yml = readFileSync('.github/workflows/beta-release.yml', 'utf8');
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /node scripts\/ci\/beta-release-preflight\.mjs/);
  assert.match(yml, /--profile beta/);
  assert.match(yml, /secrets\.EXPO_TOKEN/);
  assert.match(yml, /secrets\.EAS_PROJECT_ID/);
  assert.match(yml, /vars\.ASC_APP_ID/);
  assert.ok(yml.indexOf('beta-release-preflight.mjs') < yml.indexOf('beta-release-submit-profile.mjs'));
  assert.ok(yml.indexOf('beta-release-submit-profile.mjs') < yml.indexOf('eas build'));
});

const FIXTURE = JSON.stringify([
  { id: 'a', platform: 'IOS', appBuildVersion: '7', artifacts: { buildUrl: 'https://expo.dev/artifacts/a.ipa' } },
  { id: 'b', platform: 'ANDROID', buildDetailsPageUrl: 'https://expo.dev/builds/b' },
]);

test('extractBetaBuilds reads both platforms and falls back to the details URL', () => {
  assert.deepEqual(extractBetaBuilds(FIXTURE), [
    { platform: 'ios', buildUrl: 'https://expo.dev/artifacts/a.ipa', buildNumber: '7' },
    { platform: 'android', buildUrl: 'https://expo.dev/builds/b', buildNumber: null },
  ]);
});

test('extractBetaBuilds rejects http URLs, empty output, invalid JSON and no builds', () => {
  const http = JSON.stringify([{ id: 'x', platform: 'IOS', buildDetailsPageUrl: 'http://expo.dev/b' }]);
  for (const bad of [http, '', '  ', '{nope', '[]', '{}']) assert.throws(() => extractBetaBuilds(bad));
});

test('betaSummaryMarkdown lists store steps and never claims installs work', () => {
  const builds = extractBetaBuilds(FIXTURE);
  const base = { builds, platform: 'all', apiUrl: 'https://api.example.com', sha: 'abc', runUrl: 'https://run' };
  const md = betaSummaryMarkdown({ ...base, submit: true });
  assert.match(md, /not yet verified on testers' devices/);
  assert.match(md, /TestFlight/);
  assert.match(md, /releaseStatus: draft/);
  assert.match(md, /Submission requested/);
  assert.match(md, /api\.example\.com/);
  assert.doesNotMatch(md, /install link works/i);
  const manual = betaSummaryMarkdown({ ...base, submit: false });
  assert.doesNotMatch(manual, /Submission requested/);
  assert.match(manual, /eas submit/);
});

test('beta-release-summary CLI writes a summary, and a note for missing or empty output', () => {
  const dir = mkdtempSync(join(tmpdir(), 'beta-'));
  const run = (file) => {
    const out = join(dir, `out-${Math.random()}.md`);
    const r = spawnSync('node', ['scripts/ci/beta-release-summary.mjs', file], {
      env: { ...process.env, GITHUB_STEP_SUMMARY: out, RELEASE_SUBMIT: 'true' },
      encoding: 'utf8',
    });
    return { status: r.status, text: readFileSync(out, 'utf8') };
  };
  writeFileSync(join(dir, 'ok.json'), FIXTURE);
  writeFileSync(join(dir, 'empty.json'), '');
  const ok = run(join(dir, 'ok.json'));
  assert.equal(ok.status, 0);
  assert.match(ok.text, /expo\.dev\/builds\/b/);
  for (const f of ['empty.json', 'missing.json']) {
    const r = run(join(dir, f));
    assert.equal(r.status, 0);
    assert.match(r.text, /no build output/);
  }
  assert.match(run(join(dir, 'missing.json')).text, /wrote no output file/);
  assert.match(run(join(dir, 'empty.json')).text, /output is empty/);
  assert.match(ok.text, /API base: https:\/\/rift-staging-api\.fly\.dev/, 'reads the API base from eas.json');
});

test('extractBetaBuilds recovers the JSON array after log lines, and says when there is none', () => {
  const mixed = `Compressing project files\nUploading to EAS\n${JSON.stringify(JSON.parse(FIXTURE), null, 2)}\n`;
  assert.equal(extractBetaBuilds(mixed).length, 2);
  assert.throws(() => extractBetaBuilds('Build failed\nError: credentials\n'), /none of its 2 line\(s\) start a JSON array/);
});

test('betaApiUrl prefers the workflow env, then the eas.json beta profile', () => {
  const eas = { build: { beta: { env: { EXPO_PUBLIC_API_URL: 'https://from-eas' } } } };
  assert.equal(betaApiUrl(eas, { EXPO_PUBLIC_API_URL: 'https://from-env' }), 'https://from-env');
  assert.equal(betaApiUrl(eas, {}), 'https://from-eas');
  assert.equal(betaApiUrl({}, {}), 'unknown');
});

test('betaSummaryMarkdown flags a staging API base for the owner', () => {
  const base = { builds: extractBetaBuilds(FIXTURE), platform: 'all', sha: 'abc', runUrl: 'https://run', submit: true };
  assert.match(betaSummaryMarkdown({ ...base, apiUrl: 'https://rift-staging-api.fly.dev' }), /Owner check:.*staging API/);
  assert.doesNotMatch(betaSummaryMarkdown({ ...base, apiUrl: 'https://api.rift.app' }), /Owner check/);
});

test('validateBetaConfig requires an https beta API URL', () => {
  const appConfig = readJson('apps/mobile/app.json');
  for (const url of [undefined, 'http://api.example.com']) {
    const easConfig = readJson('apps/mobile/eas.json');
    if (url) easConfig.build.beta.env.EXPO_PUBLIC_API_URL = url;
    else delete easConfig.build.beta.env;
    const { errors } = validateBetaConfig({ appConfig, easConfig });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /EXPO_PUBLIC_API_URL/);
  }
});

test('beta-release workflow captures eas JSON and summarises it after the build, even on failure', () => {
  const yml = readFileSync('.github/workflows/beta-release.yml', 'utf8');
  assert.match(yml, /set -o pipefail\n\s+args=/, 'pipe to tee must not hide an eas build failure');
  assert.match(yml, /eas build .*--json \| tee "\$RUNNER_TEMP\/eas-beta\.json"/);
  const summary = yml.slice(yml.indexOf('beta-release-summary.mjs'));
  assert.ok(yml.indexOf('eas build') < yml.indexOf('beta-release-summary.mjs'));
  assert.match(yml.slice(yml.indexOf('- name: Beta build summary')), /if: always\(\)/);
  assert.doesNotMatch(summary, /hashFiles/);
});
