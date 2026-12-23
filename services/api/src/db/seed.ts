import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSeed } from '../../../../scripts/perf/seed.ts';
import type { SeedConfig } from '../../../../scripts/perf/seed.ts';
import { openPgDb } from './migrate.ts';
import type { Db } from './ports.ts';

export interface PostgresSeedOptions extends SeedConfig { batchSize?: number; now?: Date }
export interface PostgresSeedSummary { players: number; households: number; heavyHouseholds: number; soloPlayers: number; memberRows: number; batches: number }
const CREATE_SEED_RUNS = 'CREATE TABLE IF NOT EXISTS seed_runs (namespace text PRIMARY KEY, config text NOT NULL, seeded_at timestamptz NOT NULL DEFAULT now())';
const INSERT_PLAYERS = `INSERT INTO players (id, status, account_key, xp, household_id, created_at, claimed_at)
SELECT id, 'claimed', 'seed:' || id, xp, household_id, $4::timestamptz, $4::timestamptz
FROM unnest($1::text[], $2::int[], $3::text[]) AS t(id, xp, household_id) ON CONFLICT (id) DO NOTHING`;
const INSERT_MEMBERS = `INSERT INTO household_members (household_id, player_id, role)
SELECT household_id, player_id, role
FROM unnest($1::text[], $2::text[], $3::text[]) AS t(household_id, player_id, role) ON CONFLICT (household_id, player_id) DO NOTHING`;
/** Records the seed config once (SERIALIZABLE); a later run with other settings is refused. */
async function recordSeedRun(db: Db, sig: string): Promise<void> {
  await db.tx(async (tx) => {
    await tx.query(CREATE_SEED_RUNS);
    const { rows } = await tx.query('SELECT config FROM seed_runs WHERE namespace = $1', ['default']);
    const [prior] = rows;
    if (prior && String(prior.config) !== sig) throw new Error('seed config mismatch: database already seeded with different settings');
    if (!prior) await tx.query('INSERT INTO seed_runs (namespace, config) VALUES ($1, $2)', ['default', sig]);
  }, { isolation: 'SERIALIZABLE' });
}

/** Inserts every seeded player in batches of batchSize; returns the number of batches. */
async function insertPlayers(db: Db, perf: ReturnType<typeof generateSeed>, batchSize: number, now: string): Promise<number> {
  let batches = 0;
  for (let start = 0; start < perf.players; start += batchSize) {
    const end = Math.min(start + batchSize, perf.players);
    const ids = Array.from({ length: end - start }, (_, j) => `seed-p-${start + j}`);
    const xps = Array.from(perf.xp.subarray(start, end));
    const hids = Array.from(perf.householdId.subarray(start, end), (h) => (h >= 0 ? `seed-h-${h}` : null));
    await db.tx((tx) => tx.query(INSERT_PLAYERS, [ids, xps, hids, now]), { isolation: 'READ COMMITTED' });
    batches++;
  }
  return batches;
}

/** Idempotently seeds Postgres with the deterministic skewed 1M-player dataset (docs/decisions.md). */
export async function seedPostgres(db: Db, opts: PostgresSeedOptions = {}): Promise<PostgresSeedSummary> {
  const batchSize = opts.batchSize ?? 2000;
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new RangeError('batchSize must be a positive integer');
  const now = (opts.now ?? new Date()).toISOString(), perf = generateSeed(opts);
  const sig = JSON.stringify({ players: perf.players, seed: perf.seed, heavyCount: perf.heavyCount, heavySize: perf.heavySize, soloCount: perf.soloCount });
  await recordSeedRun(db, sig);

  let batches = await insertPlayers(db, perf, batchSize, now), memberRows = 0;
  let mHids: string[] = [], mPids: string[] = [], mRoles: string[] = [];
  const flush = async () => {
    if (!mPids.length) return;
    await db.tx((tx) => tx.query(INSERT_MEMBERS, [mHids, mPids, mRoles]), { isolation: 'READ COMMITTED' });
    memberRows += mPids.length; batches++; mHids = []; mPids = []; mRoles = [];
  };
  for (let h = 0; h < perf.householdCount; h++) {
    const hid = `seed-h-${h}`, members = perf.householdMembers.subarray(perf.householdOffsets[h], perf.householdOffsets[h + 1]);
    for (const [k, pid] of members.entries()) {
      mHids.push(hid); mPids.push(`seed-p-${pid}`); mRoles.push(k === 0 ? 'lead' : 'member');
      if (mPids.length === batchSize) await flush();
    }
  }
  await flush();
  return { players: perf.players, households: perf.householdCount, heavyHouseholds: perf.heavyCount, soloPlayers: perf.soloCount, memberRows, batches };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const num = (k: string) => (process.env[k] ? Number(process.env[k]) : undefined);
  const defined = <T extends object>(o: T) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
  const db = openPgDb(process.env.DATABASE_URL ?? '');
  try {
    console.log(JSON.stringify(await seedPostgres(db, defined({
      players: num('SEED_PLAYERS'), seed: num('SEED_VALUE'), heavyCount: num('SEED_HEAVY_COUNT'),
      heavySize: num('SEED_HEAVY_SIZE'), batchSize: num('SEED_BATCH_SIZE'),
    }))));
  } finally { await db.close(); }
}
