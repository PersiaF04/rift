import { accountRoutes, createPgAccountStore, createSessionSigner } from './accounts/index.ts';
import type { Db } from './db/ports.ts';
import { createRouter } from './http/router.ts';
import type { Router } from './http/router.ts';
import { dbIdempotency } from './idempotency.ts';
import { createPgProgressReader, statusRoutes } from './modules/progression/index.ts';

export type V1Env = { SESSION_SECRET?: string | undefined };

/**
 * The `/v1` business API on Postgres. Without SESSION_SECRET (from the host's secret store) no bearer token can be
 * minted or checked, so it returns undefined and the server serves only health and flags rather than failing to boot.
 */
export function createV1(db: Db, env: V1Env, now: () => number = Date.now): Router | undefined {
  const secret = env.SESSION_SECRET?.trim();
  if (!secret) return undefined;
  const sessions = createSessionSigner(secret, now);
  return createRouter([
    ...accountRoutes({ accounts: { store: createPgAccountStore(db), now }, sessions }),
    ...statusRoutes({ progress: createPgProgressReader(db, now), sessions, now }),
  ], { idempotency: dbIdempotency(db) });
}
