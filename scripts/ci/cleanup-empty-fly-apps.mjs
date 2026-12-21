// Deletes legacy staging Fly apps ONLY if they exist and have 0 machines and 0 volumes.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LEGACY_STAGING_APPS = ['rift-staging-notifier', 'rift-staging-realtime'];

const defaultRun = (args) => execFileSync('flyctl', args, { encoding: 'utf8' });

function parseJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function inspectApp(app, run) {
  const status = parseJson(run(['status', '--app', app, '--json']));
  const machines = status?.Machines ?? status?.machines;
  if (!Array.isArray(machines)) return 'unknown-status';
  if (machines.length > 0) return 'has-machines';
  const volumes = parseJson(run(['volumes', 'list', '--app', app, '--json']));
  if (!Array.isArray(volumes)) return 'unknown-volumes';
  if (volumes.length > 0) return 'has-volumes';
  return null;
}

export function cleanupEmptyApps({ org = 'personal', targets = LEGACY_STAGING_APPS, run = defaultRun } = {}) {
  const apps = parseJson(run(['apps', 'list', '--org', org, '--json']));
  if (!Array.isArray(apps)) throw new Error('flyctl apps list did not return a JSON array');
  const existing = new Set(apps.map((a) => a?.Name ?? a?.name).filter(Boolean));
  const deleted = [];
  const skipped = [];
  for (const app of targets) {
    if (!existing.has(app)) { skipped.push({ app, reason: 'not-found' }); continue; }
    const reason = inspectApp(app, run);
    if (reason) { skipped.push({ app, reason }); continue; }
    run(['apps', 'destroy', app, '--yes']);
    deleted.push(app);
  }
  return { deleted, skipped };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(JSON.stringify(cleanupEmptyApps()));
}
