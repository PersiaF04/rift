import type { Route } from '../http/router.ts';
import type { SessionSigner } from './session.ts';
import { createAnonymousPlayer, type AccountDeps } from './store.ts';

/** `POST /v1/auth/anonymous`: a new anonymous player. Only the id is stored with the key; the token is minted per reply. */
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
  }];
}
