import { dbUrlOf, probeTcp, type Env } from '../../runtime.ts';
import type { Db } from '../../api/src/db/ports.ts';
import { createPgProofIntake, pruneNonces } from '../../api/src/modules/proof/index.ts';
import { EXPIRY_SWEEP_LIMIT, createPgDuelStore, expireLapsedDuels } from '../../api/src/modules/social/index.ts';
import type { JudgeDeps } from './judge.ts';
import { runJudgeLoop } from './loop.ts';
import { createPgJobQueue } from './pg-queue.ts';
import { selectProofProviders } from './providers/replay.ts';
import { createModelRouter } from './router/modelRouter.ts';
import { createPgVerdictSink } from './verdict-sink.ts';

/** Consecutive failed drains after which `checkReady` reports not ready; one success resets the count. */
const MAX_FAILED_DRAINS = 3;
/** How often a drain also deletes expired capture nonces (the TTL job in proof_nonces.sql) and expires lapsed duel challenges. */
export const PRUNE_EVERY_MS = 60_000;

/** `tick` runs one drain of the proof queue; ticks never overlap. */
export type WorkersModule = { readonly name: 'workers'; tick(): Promise<void>; checkReady(): Promise<void>; stop(): Promise<void> };
export type WorkersModuleOptions = { judge?: JudgeDeps; intervalMs?: number; now?: () => number; checkDb?: () => Promise<void>; onError?: (err: unknown) => void; prune?: () => Promise<number>; expire?: () => Promise<number> };

/** Default judge wiring: Postgres job queue and verdict sink, vendors picked by RIFT_PROVIDERS behind the router. */
export function pgJudgeDeps(db: Db, env: Env, now: () => number = Date.now): JudgeDeps {
  return {
    queue: createPgJobQueue(db, { now, visibilityMs: 60_000, maxAttempts: 10 }),
    router: createModelRouter({ vendors: selectProofProviders(env.RIFT_PROVIDERS, {}), confidenceThreshold: 0.8, now }),
    sink: createPgVerdictSink(db, now),
  };
}

/**
 * The proof workers as an in-process module beside the API (same pattern as notifier and realtime).
 * Every `intervalMs` it drains the job queue with `runJudgeLoop`; no transaction is held across a vendor call.
 * A failed drain is reported and retried next tick; the job's lease expiry redelivers anything half-done.
 * At most every PRUNE_EVERY_MS a drain also prunes expired nonces, so `POST /v1/rifts/:id/nonce` rows don't pile up,
 * and runs the duel expiry sweep, so a challenge nobody answered stops showing as pending within a minute of its deadline.
 */
export function createWorkersModule(db: Db, env: Env = process.env, opts: WorkersModuleOptions = {}): WorkersModule {
  const judge = opts.judge ?? pgJudgeDeps(db, env, opts.now);
  const onError = opts.onError ?? ((err) => console.error('workers: judge drain failed', err));
  const now = opts.now ?? Date.now;
  const prune = opts.prune ?? (() => pruneNonces({ store: createPgProofIntake(db).nonces, now }));
  const expire = opts.expire ?? (() => expireLapsedDuels({ store: createPgDuelStore(db), now }));
  let prunedAt = -Infinity;
  // Housekeeping runs once a minute, so its failures are counted apart from drains: the drains between
  // two failed minutes succeed and would otherwise reset the count before `checkReady` could see it.
  let choreFailures = 0;
  const housekeeping = async () => {
    await prune();
    // A full batch means more may have lapsed: keep going now rather than a minute late.
    while (await expire() >= EXPIRY_SWEEP_LIMIT);
  };
  const drain = async () => {
    await runJudgeLoop(judge);
    if (now() - prunedAt < PRUNE_EVERY_MS) return;
    prunedAt = now();
    await housekeeping().then(() => { choreFailures = 0; }, (err: unknown) => { choreFailures++; throw err; });
  };
  let running: Promise<void> | undefined;
  let stopped = false;
  let failures = 0;
  const tick = () => {
    if (stopped) return Promise.resolve();
    running ??= drain().then(() => { failures = 0; }, (err) => { failures++; onError(err); }).finally(() => { running = undefined; });
    return running;
  };
  const timer = setInterval(() => { void tick(); }, opts.intervalMs ?? (Number(env.WORKERS_INTERVAL_MS) || 2000));
  timer.unref();
  return {
    name: 'workers',
    tick,
    async checkReady() {
      if (failures >= MAX_FAILED_DRAINS) throw new Error(`workers: last ${failures} drains failed`);
      if (choreFailures >= MAX_FAILED_DRAINS) throw new Error(`workers: last ${choreFailures} housekeeping runs failed`);
      await (opts.checkDb ?? (() => probeTcp(dbUrlOf(env))))();
    },
    async stop() { stopped = true; clearInterval(timer); await running; },
  };
}
