import type { SessionSigner } from '../../accounts/session.ts';
import type { Queryable } from '../../db/ports.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import { weekEndsAt } from './board.ts';
import type { AppDuel } from './board.ts';
import { DuelPairTakenError } from './duel-store-pg.ts';
import { createWeeklyDuel } from './duels.ts';
import type { DuelStore } from './duels.ts';

const DAY = 86_400_000;

/** The ISO-8601 UTC week holding `at` (`YYYY-Www`, as `weekly_duels.week_key` and the leaderboards key it). */
export function isoWeekKey(at: number): string {
  const midnight = Math.floor(at / DAY) * DAY;
  const thursday = new Date(midnight + (4 - (new Date(midnight).getUTCDay() || 7)) * DAY);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Port: who a player may challenge (social-rules §1 account gate and §5: a friend or housemate, with no block either way). */
export interface DuelOpponents { canChallenge(challengerId: string, opponentId: string): Promise<boolean> }

/**
 * Postgres `DuelOpponents`: both players are claimed and not deleting their account (anonymous accounts play solo,
 * §1, as the social board reads them), they are accepted friends or share an open household (`members` of a
 * `households` row with no `closed_at`, as the household service writes it and the board reads it; §5), and no
 * `player_blocks` row runs either way.
 * Lock protocol against a block racing a challenge: this takes both `players` rows `FOR KEY SHARE` in id order, then
 * the friendship row and the pair's `members` rows `FOR SHARE` (so an unfriend or a leave waits too), and
 * checks in a later statement (a fresh READ COMMITTED snapshot), inside the keyed route's transaction that also
 * inserts the duel. A block writer must take both `players` rows `FOR UPDATE` before it inserts the block: housemates
 * may have no friendship row to lock.
 */
export function createPgDuelOpponents(db: Queryable): DuelOpponents {
  return {
    async canChallenge(me, them) {
      const pair = [me, them].sort();
      await db.query('SELECT 1 FROM players WHERE id IN ($1, $2) ORDER BY id FOR KEY SHARE', pair);
      const friends = await db.query(
        "SELECT 1 FROM friendships WHERE player_a = $1 AND player_b = $2 AND status = 'accepted' FOR SHARE", pair);
      const housemates = await db.query(
        `SELECT 1 FROM members a JOIN members b ON b.household_id = a.household_id JOIN households h ON h.id = a.household_id
          WHERE a.player_id = $1 AND b.player_id = $2 AND h.closed_at IS NULL FOR SHARE OF a, b`, pair);
      if (friends.rows.length === 0 && housemates.rows.length === 0) return false;
      const { rows } = await db.query(
        `SELECT 1 WHERE (SELECT count(*) FROM players p WHERE p.id IN ($1, $2) AND p.status = 'claimed'
                  AND NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.player_id = p.id)) = 2
           AND NOT EXISTS (SELECT 1 FROM player_blocks b WHERE (b.blocker_id, b.blocked_id) IN (($1, $2), ($2, $1)))`, pair);
      return rows.length > 0;
    },
  };
}

export type DuelRouteDeps = {
  duels: DuelStore; opponents: DuelOpponents;
  /** A player's handle, which the app shows as the opponent's name. */
  handle: (playerId: string) => Promise<string | undefined>;
  sessions: SessionSigner; now: () => number;
};

/**
 * `POST /v1/duels` (Idempotency-Key required, body `{ opponentId }`): challenges a friend or housemate to this ISO
 * week's XP duel, ending Monday 00:00Z. The duel is `pending` until the opponent accepts (§5), so it scores nothing yet and the answer
 * carries no XP. A stranger, a blocked pair and oneself are the same 404, so ids can't be probed; the pair's second
 * open duel this week is 409 `duel_pair_taken`. A key is unique per challenger, as the router scopes keys.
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
      if (opponentId === me || !(await deps.opponents.canChallenge(me, opponentId))) throw new HttpError(404, 'not_found', 'no such friend or housemate');
      const now = deps.now();
      const input = { weekKey: isoWeekKey(now), challengerId: me, opponentId, endsAt: weekEndsAt(now), idempotencyKey: String(ctx.headers['idempotency-key']) };
      const duel = await createWeeklyDuel({ store: deps.duels, now: deps.now }, input).catch((e: unknown) => {
        if (e instanceof DuelPairTakenError) throw new HttpError(409, 'duel_pair_taken', 'you already duel this friend this week');
        throw e;
      });
      const body: AppDuel = {
        duelId: duel.id, opponentId, opponentName: (await deps.handle(opponentId)) ?? '', status: 'pending',
        myXp: 0, opponentXp: 0, endsAt: new Date(duel.endsAt).toISOString(),
      };
      return { status: 201, body };
    },
  }];
}
