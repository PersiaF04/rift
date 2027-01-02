import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import { disconnectedService } from './services.ts';
import type { LinkedServiceStore } from './services.ts';

export type LinkedServiceRouteDeps = { store: LinkedServiceStore; sessions: SessionSigner };

/**
 * `GET /v1/services`: the caller's linked services (`LinkedService[]`), every service RIFT offers, in catalogue order.
 * `DELETE /v1/services/:serviceId/connect` (Idempotency-Key required): unlinks one and answers it as the app's
 * `disconnectService` reads it, status `disconnected`; unlinking one that isn't linked answers the same. An id RIFT
 * doesn't offer is 404. No provider token is stored yet, so there is nothing to revoke at the provider.
 */
export function linkedServiceRoutes(deps: LinkedServiceRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/services',
    async handle(ctx) {
      return { status: 200, body: await deps.store.list(bearerPlayer(deps.sessions, ctx.headers)) };
    },
  }, {
    method: 'DELETE',
    path: '/v1/services/:serviceId/connect',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const player = bearerPlayer(deps.sessions, ctx.headers);
      const service = disconnectedService(ctx.params.serviceId ?? '');
      if (!service) throw new HttpError(404, 'not_found');
      await deps.store.disconnect(player, service.id);
      return { status: 200, body: service };
    },
  }];
}
