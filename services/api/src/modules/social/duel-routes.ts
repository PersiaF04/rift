import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import { DuelKeyConflictError, DuelPairTakenError } from './duel-store-pg.ts';
import { createWeeklyDuel } from './duels.ts';
import type { DuelStore } from './duels.ts';
import type { FriendStore } from './friends.ts';

const DAY = 86_400_000;

/** The app's `Duel` (`apps/mobile/src/api/types.ts`): what `challengeDuel` reads. */
export type AppDuel = { duelId: string; opponentId: string; opponentName: string; status: 'active'; myXp: number; opponentXp: number; endsAt: string };

/** The ISO-8601 UTC week holding `at` (`YYYY-Www`, as `weekly_duels.week_key` and the leaderboards key it) and the Monday 00:00Z it ends at. */
export function isoWeek(at: number): { key: string; endsAt: number } {
  const midnight = Math.floor(at / DAY) * DAY;
  const day = new Date(midnight).getUTCDay() || 7;
  const thursday = new Date(midnight + (4 - day) * DAY);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
  return { key: `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`, endsAt: midnight + (8 - day) * DAY };
}

export type DuelRouteDeps = {
  duels: DuelStore; friends: Pick<FriendStore, 'listFriendships'>;
  /** A player's handle, which the app shows as the opponent's name. */
  handle: (playerId: string) => Promise<string | undefined>;
  sessions: SessionSigner; now: () => number;
};

/**
 * `POST /v1/duels` (Idempotency-Key required, body `{ opponentId }`): a weekly XP duel with an accepted friend for the
 * current ISO week, ending Monday 00:00Z. A stranger, a pending friend and oneself are the same 404, so ids can't be
 * probed. The pair's second duel this week is 409 `duel_pair_taken`. XP so far this week is read from the server's grants.
 */
export function duelRoutes(deps: DuelRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/duels',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const me = bearerPlayer(deps.sessions, ctx.headers);
      const { opponentId } = (ctx.body ?? {}) as { opponentId?: unknown };
      if (typeof opponentId !== 'string' || !opponentId) throw new HttpError(400, 'invalid_opponent', 'opponentId is required');
      const friends = await deps.friends.listFriendships(me);
      if (opponentId === me || !friends.some((f) => f.status === 'accepted' && (f.playerA === opponentId || f.playerB === opponentId))) {
        throw new HttpError(404, 'not_found', 'no such friend');
      }
      const week = isoWeek(deps.now());
      const key = String(ctx.headers['idempotency-key']);
      const duel = await createWeeklyDuel({ store: deps.duels, now: deps.now }, { weekKey: week.key, challengerId: me, opponentId, endsAt: week.endsAt, idempotencyKey: key }).catch((e: unknown) => {
        if (e instanceof DuelPairTakenError) throw new HttpError(409, 'duel_pair_taken', 'you already duel this friend this week');
        if (e instanceof DuelKeyConflictError) throw new HttpError(409, 'idempotency_conflict', 'this key was used for another duel');
        throw e;
      });
      const [myXp, opponentXp] = await deps.duels.tx('READ COMMITTED', async (tx) => [await tx.sumWeeklyXp(me, duel.weekKey), await tx.sumWeeklyXp(opponentId, duel.weekKey)]);
      const body: AppDuel = {
        duelId: duel.id, opponentId, opponentName: (await deps.handle(opponentId)) ?? '', status: 'active', myXp, opponentXp, endsAt: new Date(duel.endsAt).toISOString(),
      };
      return { status: 201, body };
    },
  }];
}
