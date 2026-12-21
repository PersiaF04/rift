// Preflight checks for signed TestFlight and Google Play internal track builds (issue #105).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BETA_COHORT_CAP = 50;
const PLATFORMS = new Set(['all', 'ios', 'android']);

export function validateBetaConfig({ appConfig, easConfig }) {
  const errors = [];
  const iosId = appConfig?.expo?.ios?.bundleIdentifier;
  const androidId = appConfig?.expo?.android?.package;
  if (!iosId) errors.push('app.json: missing expo.ios.bundleIdentifier');
  if (!androidId) errors.push('app.json: missing expo.android.package');
  if (easConfig?.cli?.appVersionSource !== 'remote') errors.push('eas.json: cli.appVersionSource must be "remote"');

  const beta = easConfig?.build?.beta;
  if (beta?.distribution !== 'store') errors.push('eas.json: build.beta.distribution must be "store"');
  if (beta?.autoIncrement !== true) errors.push('eas.json: build.beta.autoIncrement must be true');
  if (beta?.android?.buildType !== 'app-bundle') errors.push('eas.json: build.beta.android.buildType must be "app-bundle"');

  const submit = easConfig?.submit?.beta;
  if (submit?.ios?.bundleIdentifier !== iosId) errors.push('eas.json: submit.beta.ios.bundleIdentifier must match app.json');
  if (submit?.android?.applicationId !== androidId) errors.push('eas.json: submit.beta.android.applicationId must match app.json');
  if (submit?.android?.track !== 'internal') errors.push('eas.json: submit.beta.android.track must be "internal"');
  return { ok: errors.length === 0, errors };
}

export function checkReleaseEnv({ env = {}, platform = 'all' } = {}) {
  if (!PLATFORMS.has(platform)) throw new Error(`Unknown platform "${platform}"; expected all, ios, or android`);
  const missing = ['EXPO_TOKEN', 'EAS_PROJECT_ID'].filter((key) => !env[key]?.trim());
  return { ok: missing.length === 0, missing };
}

export const validateCohortSize = (count) => Number.isInteger(count) && count >= 1 && count <= BETA_COHORT_CAP;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cfg = validateBetaConfig({
    appConfig: JSON.parse(readFileSync('apps/mobile/app.json', 'utf8')),
    easConfig: JSON.parse(readFileSync('apps/mobile/eas.json', 'utf8')),
  });
  const env = checkReleaseEnv({ env: process.env, platform: process.env.RELEASE_PLATFORM || 'all' });
  if (!cfg.ok || !env.ok) {
    for (const err of cfg.errors) console.error(`config: ${err}`);
    if (env.missing.length) console.error(`missing secrets: ${env.missing.join(', ')}`);
    process.exit(1);
  }
}
