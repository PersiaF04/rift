import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import type { LinkedServiceStore } from './services.ts';

export type LinkedServiceRouteDeps = { store: LinkedServiceStore; sessions: SessionSigner };

/** `GET /v1/services`: the caller's linked services (`LinkedService[]`), every service RIFT offers, in catalogue order. */
export function linkedServiceRoutes(deps: LinkedServiceRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/services',
    async handle(ctx) {
      return { status: 200, body: await deps.store.list(bearerPlayer(deps.sessions, ctx.headers)) };
    },
  }];
}
