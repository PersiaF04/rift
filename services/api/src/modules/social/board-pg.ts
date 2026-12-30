import type { Rank } from '@rift/rules';
import type { Queryable } from '../../db/ports.ts';
import { passedRankSql } from '../progression/index.ts';
import { weekEndsAt } from './board.ts';
import type { BoardFriend, BoardPlayer } from './board.ts';
import type { PrivacyLevel } from './friends.ts';

/** Everyone the viewer's `SocialBoard` names, read at one moment; `housemates` is null without an open household. */
export type SocialSnapshot = { me: BoardPlayer; friends: BoardFriend[]; housemates: BoardPlayer[] | null };
/** Port. */
export interface SocialReader { read(playerId: string, now: number): Promise<SocialSnapshot | null> }

type Row = {
  id: string; kind: 'me' | 'friend' | 'housemate'; privacy: PrivacyLevel | null; handle: string | null; rank: Rank;
  xp: number; clears: number; last_ms: number | null; housed: boolean; status: string;
};

const WEEK = 7 * 86_400_000;

/**
 * Postgres reader in one read-only statement, so every row comes from one snapshot at READ COMMITTED and it can run
 * on a keyed route's connection. Only eligible players appear beside the viewer (docs/prd/social-rules.md §1): claimed
 * accounts with no deletion scheduled, so an anonymous, merged or departing account never sits on someone's board.
 * An anonymous viewer plays solo until they claim their account: no friends and no household board.
 * Friends are accepted friendships, not blocked either way (as `listFriends`), with the
 * privacy level they chose toward the viewer. Housemates share the viewer's newest open household (as the privacy
 * summary picks it). Weekly XP sums `xp_grants` in the ISO week holding `now`, whose grants also give the verified
 * clears and last award that break ties (one grant per paid proof); rank is the highest passed Rank Trial.
 * The server stores no display name, so a player's name is their handle (empty before profile setup).
 */
export function createPgSocialReader(db: Queryable): SocialReader {
  return {
    async read(playerId, now) {
      const end = weekEndsAt(now);
      const { rows } = await db.query<Row>(
        `WITH home AS (
           SELECT m.household_id FROM members m JOIN households h ON h.id = m.household_id
            WHERE m.player_id = $1 AND h.closed_at IS NULL ORDER BY m.joined_at DESC LIMIT 1),
         people AS (
           SELECT id, 'me' AS kind, NULL AS privacy FROM players WHERE id = $1
           UNION ALL
           SELECT CASE WHEN f.player_a = $1 THEN f.player_b ELSE f.player_a END, 'friend',
                  CASE WHEN f.player_a = $1 THEN f.privacy_b_to_a ELSE f.privacy_a_to_b END
             FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.player_a, f.player_b)
           UNION ALL
           SELECT m.player_id, 'housemate', NULL FROM members m JOIN home ON home.household_id = m.household_id
            WHERE m.player_id <> $1)
         SELECT x.id, x.kind, x.privacy, p.status, pp.handle, COALESCE(${passedRankSql('x.id')}, 'E') AS rank,
                COALESCE(w.xp, 0) AS xp, COALESCE(w.clears, 0) AS clears, w.last_ms, EXISTS (SELECT 1 FROM home) AS housed
           FROM people x JOIN players p ON p.id = x.id LEFT JOIN player_profiles pp ON pp.player_id = x.id
           LEFT JOIN LATERAL (SELECT SUM(g.xp)::int AS xp, count(*)::int AS clears,
                  round(extract(epoch from max(g.granted_at)) * 1000)::float8 AS last_ms
                FROM xp_grants g WHERE g.player_id = x.id
                 AND g.granted_at >= to_timestamp($2::float8 / 1000) AND g.granted_at < to_timestamp($3::float8 / 1000)) w ON true
          WHERE x.kind = 'me' OR (p.status = 'claimed' AND NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.player_id = x.id)
            AND (x.kind <> 'friend' OR NOT EXISTS (SELECT 1 FROM player_blocks b
                 WHERE (b.blocker_id = $1 AND b.blocked_id = x.id) OR (b.blocker_id = x.id AND b.blocked_id = $1))))
          ORDER BY x.kind, x.id`,
        [playerId, end - WEEK, end]);
      const player = (r: Row): BoardPlayer => ({
        id: r.id, handle: r.handle ?? '', name: r.handle ?? '', rank: r.rank,
        weeklyXp: Number(r.xp), clears: Number(r.clears), lastAwardAt: r.last_ms === null ? null : Number(r.last_ms),
      });
      const me = rows.find((r) => r.kind === 'me');
      if (!me) return null;
      if (me.status !== 'claimed') return { me: player(me), friends: [], housemates: null };
      return {
        me: player(me),
        friends: rows.filter((r) => r.kind === 'friend').map((r) => ({ ...player(r), theirPrivacy: r.privacy ?? 'summary' })),
        housemates: me.housed ? rows.filter((r) => r.kind === 'housemate').map(player) : null,
      };
    },
  };
}
