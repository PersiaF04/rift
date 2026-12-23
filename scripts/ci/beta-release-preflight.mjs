// Preflight checks for signed TestFlight and Google Play internal track builds (issue #105).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BETA_COHORT_CAP = 50;
const PLATFORMS = new Set(['all', 'ios', 'android']);

const get = (obj, path) => path.reduce((cur, k) => (cur == null ? undefined : cur[k]), obj);

export function validateBetaConfig({ appConfig, easConfig }) {
  const iosId = get(appConfig, ['expo', 'ios', 'bundleIdentifier']);
  const androidId = get(appConfig, ['expo', 'android', 'package']);
  const checks = [
    [Boolean(iosId), 'app.json: missing expo.ios.bundleIdentifier'],
    [Boolean(androidId), 'app.json: missing expo.android.package'],
    [get(easConfig, ['cli', 'appVersionSource']) === 'remote', 'eas.json: cli.appVersionSource must be "remote"'],
    [get(easConfig, ['build', 'beta', 'distribution']) === 'store', 'eas.json: build.beta.distribution must be "store"'],
    [get(easConfig, ['build', 'beta', 'autoIncrement']) === true, 'eas.json: build.beta.autoIncrement must be true'],
    [get(easConfig, ['build', 'beta', 'android', 'buildType']) === 'app-bundle', 'eas.json: build.beta.android.buildType must be "app-bundle"'],
    [/^https:\/\/\S+$/.test(get(easConfig, ['build', 'beta', 'env', 'EXPO_PUBLIC_API_URL']) ?? ''), 'eas.json: build.beta.env.EXPO_PUBLIC_API_URL must be an https URL'],
    [get(easConfig, ['submit', 'beta', 'ios', 'bundleIdentifier']) === iosId, 'eas.json: submit.beta.ios.bundleIdentifier must match app.json'],
    [get(easConfig, ['submit', 'beta', 'android', 'applicationId']) === androidId, 'eas.json: submit.beta.android.applicationId must match app.json'],
    [get(easConfig, ['submit', 'beta', 'android', 'track']) === 'internal', 'eas.json: submit.beta.android.track must be "internal"'],
  ];
  const errors = checks.filter(([ok]) => !ok).map(([, msg]) => msg);
  return { ok: errors.length === 0, errors };
}

const isNumericId = (value) => /^\d+$/.test(value.trim());

export function checkReleaseEnv({ env = {}, platform = 'all', submit = false } = {}) {
  if (!PLATFORMS.has(platform)) throw new Error(`Unknown platform "${platform}"; expected all, ios, or android`);
  const iosSubmitKeys = submit && platform !== 'android' ? ['ASC_APP_ID'] : [];
  const missing = ['EXPO_TOKEN', 'EAS_PROJECT_ID', ...iosSubmitKeys].filter((key) => !env[key]?.trim());
  const errors = iosSubmitKeys
    .filter((key) => !missing.includes(key) && !isNumericId(env[key]))
    .map((key) => `${key} must be the numeric Apple ID of the app in App Store Connect`);
  return { ok: missing.length === 0 && errors.length === 0, missing, errors };
}

export const validateCohortSize = (count) => Number.isInteger(count) && count >= 1 && count <= BETA_COHORT_CAP;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cfg = validateBetaConfig({
    appConfig: JSON.parse(readFileSync('apps/mobile/app.json', 'utf8')),
    easConfig: JSON.parse(readFileSync('apps/mobile/eas.json', 'utf8')),
  });
  const env = checkReleaseEnv({
    env: process.env,
    platform: process.env.RELEASE_PLATFORM || 'all',
    submit: process.env.RELEASE_SUBMIT === 'true',
  });
  if (!cfg.ok || !env.ok) {
    for (const err of [...cfg.errors, ...env.errors]) console.error(`config: ${err}`);
    if (env.missing.length) console.error(`missing secrets or variables: ${env.missing.join(', ')}`);
    process.exit(1);
  }
}
