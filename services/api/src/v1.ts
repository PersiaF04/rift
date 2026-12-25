import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { accountRoutes, createPgAccountStore, createSessionSigner } from './accounts/index.ts';
import type { Db } from './db/ports.ts';
import { createRouter } from './http/router.ts';
import type { Router } from './http/router.ts';
import { dbIdempotency } from './idempotency.ts';
import { createPgProgressReader, statusRoutes } from './modules/progression/index.ts';
import { boardRoutes, createVerificationGate, loadCatalogue } from './modules/quests-rota/index.ts';
import type { Chore } from './modules/quests-rota/index.ts';

/** The chore catalogue the image ships (`.dockerignore` keeps `fixtures/chores`); read once; a failed read is retried. */
export const CATALOGUE_PATH = resolve(import.meta.dirname, '../../../fixtures/chores/catalogue.jsonl');
const once = <T>(load: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= load().catch((e: unknown) => { p = undefined; throw e; })); };

export type V1Env = { SESSION_SECRET?: string | undefined };

/**
 * The `/v1` business API on Postgres. Without SESSION_SECRET (from the host's secret store) no bearer token can be
 * minted or checked, so it returns undefined and the server serves only health and flags rather than failing to boot.
 */
export function createV1(db: Db, env: V1Env, now: () => number = Date.now): Router | undefined {
  const secret = env.SESSION_SECRET?.trim();
  if (!secret) return undefined;
  const sessions = createSessionSigner(secret, now);
  const catalogue = once((): Promise<Chore[]> => loadCatalogue(CATALOGUE_PATH, { readFile: (p) => readFile(p, 'utf8') }));
  return createRouter([
    ...accountRoutes({ accounts: { store: createPgAccountStore(db), now }, sessions }),
    ...statusRoutes({ progress: createPgProgressReader(db, now), sessions, now }),
    // Fail-closed gate: no task type has passed camera verification yet, so the board offers housemate proof.
    ...boardRoutes({ catalogue, gate: createVerificationGate(), sessions, now }),
  ], { idempotency: dbIdempotency(db) });
}
