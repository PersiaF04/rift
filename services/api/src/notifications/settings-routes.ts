import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import { DEFAULT_NOTIFICATION_SETTINGS, parseNotificationSettings } from './settings.ts';
import type { NotificationSettingsStore } from './settings.ts';

export type NotificationSettingsRouteDeps = { store: NotificationSettingsStore; sessions: SessionSigner; now: () => number };

/**
 * `GET /v1/notifications/settings`: the caller's quiet hours, kinds, weekly cap and smart send (`NotificationSettings`),
 * or the app's defaults before a first save.
 * `PUT /v1/notifications/settings` (Idempotency-Key required): replaces them and returns what was stored.
 */
export function notificationSettingsRoutes(deps: NotificationSettingsRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/notifications/settings',
    async handle(ctx) {
      return { status: 200, body: (await deps.store.get(bearerPlayer(deps.sessions, ctx.headers))) ?? DEFAULT_NOTIFICATION_SETTINGS };
    },
  }, {
    method: 'PUT',
    path: '/v1/notifications/settings',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      return { status: 200, body: await deps.store.put(playerId, parseNotificationSettings(ctx.body), deps.now()) };
    },
  }];
}
