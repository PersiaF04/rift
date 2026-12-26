import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import { createShareLink } from './share.ts';
import type { ShareLinkDeps } from './share.ts';

/** The app's `LedgerShare` (`apps/mobile/src/api/types.ts`): what `shareLedger` reads. */
export type AppLedgerShare = { shareId: string; url: string; expiresAt: string };

/** The shared Ledger's page on the web app (`apps/web/src/app/ledger/[token]`), under `origin`. */
export const shareUrl = (origin: string, token: string): string => `${origin}/ledger/${encodeURIComponent(token)}`;

/** `origin` without a trailing slash; anything but an http(s) origin with no path is refused. */
export function webOrigin(raw: string): string {
  const u = new URL(raw);
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.pathname !== '/' || u.search || u.hash) throw new Error(`WEB_ORIGIN must be an http(s) origin: ${raw}`);
  return u.origin;
}

export type ShareRouteDeps = { links: ShareLinkDeps; sessions: SessionSigner; origin: string };

/**
 * `POST /v1/ledger/:ledgerId/share` (Idempotency-Key required): a default (unlisted, 7-day) link to one of the
 * caller's own Ledgers. Someone else's Ledger and a missing one are the same 404, so ids can't be probed.
 * A retry with the same key replays the first link rather than minting a second.
 */
export function ledgerShareRoutes(deps: ShareRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/ledger/:ledgerId/share',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const ledgerId = ctx.params.ledgerId ?? '';
      const ledger = await deps.links.ledgers.getById(ledgerId);
      if (!ledger || ledger.playerId !== playerId) throw new HttpError(404, 'not_found', 'ledger not found');
      const link = await createShareLink(deps.links, { ledgerId, playerId });
      const body: AppLedgerShare = { shareId: link.token, url: shareUrl(deps.origin, link.token), expiresAt: link.expiresAt };
      return { status: 201, body };
    },
  }];
}
