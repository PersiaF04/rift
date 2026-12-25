// Frees Fly machine slots and deletes legacy staging apps.
// Notifier and realtime run in-process inside rift-staging-api, so the old
// per-service apps only burn the org's machine limit. For every org app we
// list machines (visibility into what consumes the limit); for each legacy
// target we destroy its leftover machines, then delete the app once it has
// no machines and no volumes.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LEGACY_STAGING_APPS = ['rift-staging-notifier', 'rift-staging-realtime'];
// Live staging services that must keep running but never need replicas:
// scaled to a single machine so they fit the org's machine limit.
export const SCALE_TO_ONE_APPS = ['rift-staging-workers'];

const defaultRun = (args) => execFileSync('flyctl', args, { encoding: 'utf8' });

function parseJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function listMachines(app, run) {
  const machines = parseJson(run(['machines', 'list', '--app', app, '--json']));
  if (!Array.isArray(machines)) return null;
  return machines.map((m) => m?.id ?? m?.ID).filter(Boolean);
}

/** Scales each live app that has more than one machine down to one. */
function scaleDown(scaleToOne, machines, run) {
  const scaled = [];
  for (const app of scaleToOne) {
    const ids = machines[app];
    if (ids && ids.length > 1) {
      run(['scale', 'count', '1', '--app', app, '--yes']);
      scaled.push({ app, from: ids.length });
    }
  }
  return scaled;
}

/** Destroys every listed machine of the app; true only when all of them went. */
function destroyMachines(app, ids, run, destroyed) {
  let ok = true;
  for (const id of ids) {
    try {
      run(['machine', 'destroy', id, '--app', app, '--force']);
      destroyed.push(`${app}/${id}`);
    } catch {
      ok = false;
    }
  }
  return ok;
}

/** Empties and deletes one legacy app; returns why it was skipped, or null once it is deleted. */
function retireApp(app, { existing, machines, run, destroyed }) {
  if (!existing.includes(app)) return 'not-found';
  const ids = machines[app];
  if (!ids) return 'unknown-machines';
  if (!destroyMachines(app, ids, run, destroyed)) return 'machine-destroy-failed';
  const volumes = parseJson(run(['volumes', 'list', '--app', app, '--json']));
  if (!Array.isArray(volumes)) return 'unknown-volumes';
  if (volumes.length > 0) return 'has-volumes';
  run(['apps', 'destroy', app, '--yes']);
  return null;
}

export function cleanupEmptyApps({ org = 'personal', targets = LEGACY_STAGING_APPS, scaleToOne = SCALE_TO_ONE_APPS, run = defaultRun } = {}) {
  const apps = parseJson(run(['apps', 'list', '--org', org, '--json']));
  if (!Array.isArray(apps)) throw new Error('flyctl apps list did not return a JSON array');
  const existing = [...new Set(apps.map((a) => a?.Name ?? a?.name).filter(Boolean))];
  const machines = {};
  for (const app of existing) machines[app] = listMachines(app, run);
  const scaled = scaleDown(scaleToOne, machines, run);
  const deleted = [], skipped = [], destroyedMachines = [];
  for (const app of targets) {
    const reason = retireApp(app, { existing, machines, run, destroyed: destroyedMachines });
    if (reason) skipped.push({ app, reason });
    else deleted.push(app);
  }
  return { deleted, skipped, destroyedMachines, scaled, machines };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(JSON.stringify(cleanupEmptyApps()));
}
