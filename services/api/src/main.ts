import type { Db, Row } from './db/ports.ts';
import { createPgDb } from './db/pg.ts';
import { createV1 } from './v1.ts';
import { createServer, type ModuleCheck } from './server.ts';
import { initTelemetry } from './telemetry/telemetry.ts';
import { bindSignals, createPubSub, dbUrlOf, probeTcp, type Env } from '../../runtime.ts';
import { createNotifierModule } from '../../notifier/src/main.ts';
import { createRealtimeModule } from '../../realtime/src/main.ts';
import { createWorkersModule } from '../../workers/src/module.ts';

export function isModuleEnabled(env: Env, key: 'RUN_NOTIFIER' | 'RUN_REALTIME' | 'RUN_WORKERS'): boolean {
  const raw = env[key]?.trim().toLowerCase();
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return env.RIFT_ENV === 'staging' || env.FLY_APP_NAME === 'rift-staging-api';
}

function startModules(env: Env) {
  const runNotifier = isModuleEnabled(env, 'RUN_NOTIFIER');
  const runRealtime = isModuleEnabled(env, 'RUN_REALTIME');
  const bus = runNotifier || runRealtime ? createPubSub(env.REDIS_URL) : undefined;
  const notifier = runNotifier ? createNotifierModule(env, bus) : undefined;
  const realtime = runRealtime ? createRealtimeModule(env, bus) : undefined;
  const checks: Record<string, ModuleCheck> = {
    notifier: notifier ? () => notifier.checkReady() : 'disabled',
    realtime: realtime ? () => realtime.checkReady() : 'disabled',
  };
  return { bus, notifier, realtime, checks };
}

/** Postgres for /v1 (needs SESSION_SECRET) and the proof workers (RUN_WORKERS); the workers report into /readyz. */
function startDataModules(env: Env, checks: Record<string, ModuleCheck>) {
  const url = dbUrlOf(env);
  const runWorkers = isModuleEnabled(env, 'RUN_WORKERS');
  const pg = url && (env.SESSION_SECRET?.trim() || runWorkers) ? createPgDb(url) : undefined;
  const workers = runWorkers && pg ? createWorkersModule(pg, env) : undefined;
  if (workers) checks.workers = () => workers.checkReady();
  else checks.workers = runWorkers ? () => Promise.reject(new Error('DATABASE_URL missing')) : 'disabled';
  return { pg, workers };
}

export function startApi(env: Env = process.env) {
  const db: Db = {
    query: async <R extends Row = Row>() => { await probeTcp(dbUrlOf(env)); return { rows: [{ '?column?': 1 }] as unknown as R[] }; },
    tx: async (fn) => fn(db),
  };
  const { bus, notifier, realtime, checks } = startModules(env);
  const telemetry = initTelemetry({ env });
  const { pg, workers } = startDataModules(env, checks);
  const v1 = pg && createV1(pg, env);
  const server = createServer({ db, clock: () => new Date(), telemetry, modules: checks, ...(v1 ? { v1 } : {}) });
  realtime?.attach(server);
  server.listen(Number(env.PORT ?? 3000), env.HOST ?? '0.0.0.0');
  const stop = async () => {
    await realtime?.stop();
    await new Promise<void>((r) => server.close(() => r()));
    await notifier?.stop();
    await workers?.stop();
    await bus?.close();
    await pg?.close();
    await telemetry.shutdown();
  };
  return { server, bus, notifier, realtime, workers, stop };
}
bindSignals(import.meta.url, startApi);
