import type { SessionSigner } from '../accounts/session.ts';
import type { Db } from '../db/ports.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import type { ProgressReader } from '../modules/progression/status-routes.ts';

/** The app's `PrivacySummary` (`apps/mobile/src/privacy/data.ts`): what the server holds about the player. */
export type PrivacySummary = { profile: string; redactedProofCount: number; householdName?: string; auditRowCount: number };
/** The stored facts the summary is built from; null where the player has none. */
export type PrivacyFacts = { handle: string | null; redactedProofCount: number; householdName: string | null };
/** Port. Reads a player's facts in one statement, so the counts and names come from one snapshot. */
export interface PrivacyFactsReader { read(playerId: string): Promise<PrivacyFacts> }

/**
 * Pure. `profile` reads `@handle, Rank X`, or `none` before setup, as the replay provider shows it. Redaction audit
 * rows are `local_only` on the phone (docs/data-inventory.md), so the server holds none and answers 0.
 */
export function privacySummary(facts: PrivacyFacts, rank: string): PrivacySummary {
  return {
    profile: facts.handle ? `@${facts.handle}, Rank ${rank}` : 'none',
    redactedProofCount: facts.redactedProofCount,
    ...(facts.householdName ? { householdName: facts.householdName } : {}),
    auditRowCount: 0,
  };
}

/**
 * Postgres reader. A proof counts as redacted when it has an uploaded frame: only frames that passed on-device
 * redaction ever upload (`proof_frames`). The household is the player's open one. One read-only statement, so
 * READ COMMITTED's statement snapshot is enough; there is no write to race.
 */
export function createPgPrivacyFacts(db: Db): PrivacyFactsReader {
  return {
    async read(playerId) {
      const r = await db.query<{ handle: string | null; proofs: number; household: string | null }>(
        `SELECT (SELECT handle FROM player_profiles WHERE player_id = $1) AS handle,
                (SELECT count(DISTINCT f.proof_id)::int FROM proof_frames f JOIN proofs p ON p.id = f.proof_id
                  WHERE p.player_id = $1) AS proofs,
                (SELECT h.name FROM members m JOIN households h ON h.id = m.household_id
                  WHERE m.player_id = $1 AND h.closed_at IS NULL ORDER BY m.joined_at DESC LIMIT 1) AS household`,
        [playerId]);
      const row = r.rows[0];
      return { handle: row?.handle ?? null, redactedProofCount: row?.proofs ?? 0, householdName: row?.household ?? null };
    },
  };
}

export type PrivacySummaryRouteDeps = { facts: PrivacyFactsReader; progress: ProgressReader; sessions: SessionSigner };

/** `GET /v1/privacy/summary`: the caller's `PrivacySummary`; 404 for a player the server doesn't know. */
export function privacySummaryRoutes(deps: PrivacySummaryRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/privacy/summary',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const progress = await deps.progress.read(playerId);
      if (!progress) throw new HttpError(404, 'not_found');
      return { status: 200, body: privacySummary(await deps.facts.read(playerId), progress.rank) };
    },
  }];
}
