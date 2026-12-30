import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import type { SocialReader } from './board-pg.ts';
import { socialBoard } from './board.ts';

export type SocialRouteDeps = { reader: SocialReader; sessions: SessionSigner; now: () => number };

/**
 * `GET /v1/social`: the caller's `SocialBoard`; 404 for a player the server doesn't know. Duels stay empty while
 * `POST /v1/duels` is unmounted (#762): no duel can be created until duels wait for the opponent.
 */
export function socialRoutes(deps: SocialRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/social',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const now = deps.now();
      const snapshot = await deps.reader.read(playerId, now);
      if (!snapshot) throw new HttpError(404, 'not_found');
      return { status: 200, body: socialBoard({ ...snapshot, duels: [], now }) };
    },
  }];
}
