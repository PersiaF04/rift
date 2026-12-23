import { trialEligibility, xpToNextRank } from '@rift/rules';
import type { Rank, Stat } from '@rift/rules';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';

/** What the server has decided about a player: rank (moved only by trials), ledger XP and stats. */
export type PlayerProgress = { rank: Rank; totalXp: number; stats: Record<Stat, number>; openTrial: boolean; cooldownUntil?: number };

/** Narrow read port; the Postgres adapter sums `xp_grants` and reads the trial store. Null for unknown players. */
export interface ProgressReader { read(playerId: string): Promise<PlayerProgress | null> }

export type StatusRouteDeps = { progress: ProgressReader; sessions: SessionSigner; now: () => number };

/** `GET /v1/player/status`: the caller's own status in the app's `PlayerStatus` shape, derived with the shared rules. */
export function statusRoutes(deps: StatusRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/player/status',
    async handle(ctx) {
      const p = await deps.progress.read(bearerPlayer(deps.sessions, ctx.headers));
      if (!p) throw new HttpError(404, 'not_found');
      return {
        status: 200,
        body: {
          rank: p.rank,
          xp: p.totalXp,
          xpToNextRank: xpToNextRank(p.rank, p.totalXp),
          stats: p.stats,
          trialEligible: trialEligibility({ ...p, now: deps.now() }).eligible,
          openTrial: p.openTrial,
        },
      };
    },
  }];
}
