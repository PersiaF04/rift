import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import { DEFAULT_KEEPER_SETTINGS, parseKeeperSettings } from './settings.ts';
import type { KeeperSettingsStore } from './settings.ts';

export type KeeperSettingsRouteDeps = { store: KeeperSettingsStore; sessions: SessionSigner; now: () => number };

/** Before a first save: the defaults, stamped at the epoch so any settings the app cached locally are newer and win. */
const UNSAVED_AT = new Date(0).toISOString();

/**
 * `GET /v1/keeper/settings`: the caller's Keeper tone and quiet hours (`KeeperSettings`).
 * `PUT /v1/keeper/settings` (Idempotency-Key required): replaces them and returns what was stored.
 */
export function keeperSettingsRoutes(deps: KeeperSettingsRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/keeper/settings',
    async handle(ctx) {
      const saved = await deps.store.get(bearerPlayer(deps.sessions, ctx.headers));
      return { status: 200, body: saved ?? { ...DEFAULT_KEEPER_SETTINGS, updatedAt: UNSAVED_AT } };
    },
  }, {
    method: 'PUT',
    path: '/v1/keeper/settings',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      return { status: 200, body: await deps.store.put(playerId, parseKeeperSettings(ctx.body), deps.now()) };
    },
  }];
}
