import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import type { ProgressReader } from '../modules/progression/status-routes.ts';
import { parseProfile } from './profile.ts';
import type { ProfileInput, ProfileStore } from './profile.ts';

export type ProfileRouteDeps = { store: ProfileStore; progress: ProgressReader; sessions: SessionSigner; now: () => number };

/** The app's `PlayerProfile`: the saved fields plus the rank the server derives (only a passed Rank Trial moves it). */
async function withRank(deps: ProfileRouteDeps, playerId: string, profile: ProfileInput) {
  const progress = await deps.progress.read(playerId);
  if (!progress) throw new HttpError(404, 'not_found');
  return { ...profile, rank: progress.rank };
}

/**
 * `GET /v1/player/profile`: the caller's `PlayerProfile`, or null before their first save (the app then shows setup).
 * `PUT /v1/player/profile` (Idempotency-Key required): replaces the handle, timezone and energy pattern; returns the profile.
 */
export function profileRoutes(deps: ProfileRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/player/profile',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const saved = await deps.store.get(playerId);
      return { status: 200, body: saved ? await withRank(deps, playerId, saved) : null };
    },
  }, {
    method: 'PUT',
    path: '/v1/player/profile',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const input = parseProfile(ctx.body);
      return { status: 200, body: await withRank(deps, playerId, await deps.store.put(playerId, input, deps.now())) };
    },
  }];
}
