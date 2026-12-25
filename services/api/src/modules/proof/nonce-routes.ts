import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import { issueNonce, NonceLimitError } from './nonce.ts';
import type { NonceDeps } from './nonce.ts';

export type NonceRouteDeps = {
  /** True when the player opened this Rift today; a capture can only be bound to a Rift that is in progress. */
  opened: (playerId: string, riftId: string, now: number) => Promise<boolean>;
  nonces: NonceDeps;
  sessions: SessionSigner;
};

/** `POST /v1/rifts/:riftId/nonce`: a single-use server nonce `{ value, expiresAt }` the capture's attestation binds to. */
export function nonceRoutes(deps: NonceRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/rifts/:riftId/nonce',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const riftId = ctx.params.riftId ?? '';
      if (!(await deps.opened(playerId, riftId, deps.nonces.now()))) throw new HttpError(409, 'rift_not_open');
      try {
        return { status: 200, body: await issueNonce(deps.nonces, playerId, riftId) };
      } catch (e) {
        if (!(e instanceof NonceLimitError)) throw e;
        throw new HttpError(429, 'nonce_limit', 'too many active nonces', { 'retry-after': String(e.retryAfterSeconds) });
      }
    },
  }];
}
