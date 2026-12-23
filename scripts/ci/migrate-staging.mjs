// Runs Postgres migrations against Neon via DATABASE_URL_DIRECT before Fly deploy.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function resolveDirectDatabaseUrl(env = {}) {
  const url = env.DATABASE_URL_DIRECT?.trim() ?? '';
  if (!url) throw new Error('DATABASE_URL_DIRECT is required');
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('DATABASE_URL_DIRECT must be a valid postgres URL'); }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL_DIRECT must use postgres or postgresql protocol');
  }
  return url;
}

export function runStagingMigrations(env = process.env, deps = {}) {
  const directUrl = resolveDirectDatabaseUrl(env);
  const run = deps.run ?? ((cmd, args, opts) => spawnSync(cmd, args, opts));
  const res = run(
    process.execPath,
    ['--experimental-strip-types', 'services/api/src/db/migrate.ts'],
    { env: { ...env, DATABASE_URL: directUrl }, stdio: 'inherit' },
  );
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`database migrations failed with exit code ${res.status ?? 1}`);
  return { ok: true };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    runStagingMigrations(process.env);
  } catch (err) {
    console.error(`migrate-staging: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
