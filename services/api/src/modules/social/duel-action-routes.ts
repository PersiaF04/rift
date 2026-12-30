import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import type { DuelEvent } from './duel-lifecycle.ts';
import { DuelNotFoundError, applyDuelEvent } from './duels.ts';
import type { DuelStore } from './duels.ts';

/** The lifecycle events a participant asks for by name; expiry is the server's sweep, never a client call. */
const ACTIONS = new Set(['accept', 'decline', 'cancel', 'forfeit'] as const);
type Action = typeof ACTIONS extends Set<infer T> ? T : never;
const isAction = (a: string): a is Action => (ACTIONS as Set<string>).has(a);

export type DuelActionRouteDeps = { duels: DuelStore; sessions: SessionSigner; now: () => number };

/**
 * `POST /v1/duels/:duelId/:action` (Idempotency-Key required), action `accept`, `decline`, `cancel` or `forfeit`:
 * applies social-rules §5 under the duel's row lock and answers `{ duelId, status }`. A duel the caller isn't
 * in is the same 404 as a missing one, so ids can't be probed; a move the duel's state refuses is 409 with the reason
 * (`not_pending`, `not_active`, `wrong_party`, `expired`).
 */
export function duelActionRoutes(deps: DuelActionRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/duels/:duelId/:action',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const me = bearerPlayer(deps.sessions, ctx.headers);
      const { duelId = '', action = '' } = ctx.params;
      if (!isAction(action)) throw new HttpError(404, 'not_found');
      const event: DuelEvent = { type: action, by: me };
      const res = await applyDuelEvent({ store: deps.duels, now: deps.now }, duelId, event).catch((e: unknown) => {
        if (e instanceof DuelNotFoundError) throw new HttpError(404, 'not_found', 'no such duel');
        throw e;
      });
      if (!res.ok && res.reason === 'not_participant') throw new HttpError(404, 'not_found', 'no such duel');
      if (!res.ok) throw new HttpError(409, res.reason, `this duel can't ${action} now`);
      return { status: 200, body: { duelId, status: res.duel.status } };
    },
  }];
}
