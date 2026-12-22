import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.equal(errors.length, 7);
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
