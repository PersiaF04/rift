import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import type { SessionSigner } from './session.ts';
import { createAnonymousPlayer, type AccountDeps, type Player } from './store.ts';

/** The app's `AccountSession` for a stored player; a merged anonymous player answers as the account it joined. */
export function accountSession(p: Player): { playerId: string; anonymous: boolean; claimedFromAnonymousId?: string } {
  if (p.status === 'merged' && p.mergedInto) return { playerId: p.mergedInto, anonymous: false, claimedFromAnonymousId: p.id };
  return { playerId: p.id, anonymous: p.status === 'anonymous' };
}

/**
 * `POST /v1/auth/anonymous`: a new anonymous player. Only the id is stored with the key; the token is minted per reply.
 * `GET /v1/account`: the caller's account session, read under READ COMMITTED (a single-row read, no race to name).
 */
export function accountRoutes(deps: { accounts: AccountDeps; sessions: SessionSigner }): Route[] {
  return [{
    method: 'POST',
    path: '/v1/auth/anonymous',
    idempotent: true,
    async handle() {
      const player = await createAnonymousPlayer(deps.accounts);
      return { status: 201, body: { playerId: player.id, status: player.status } };
    },
    finish: (body) => ({ ...(body as { playerId: string }), token: deps.sessions.issue((body as { playerId: string }).playerId) }),
  }, {
    method: 'GET',
    path: '/v1/account',
    async handle(ctx) {
      const id = bearerPlayer(deps.sessions, ctx.headers);
      const player = await deps.accounts.store.tx((tx) => tx.getPlayer(id), { isolation: 'READ COMMITTED' });
      if (!player) throw new HttpError(404, 'not_found');
      return { status: 200, body: accountSession(player) };
    },
  }];
}
