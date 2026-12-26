import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import type { InboxStore } from './inbox.ts';

export type InboxRouteDeps = { store: Pick<InboxStore, 'list'>; sessions: SessionSigner };

/** `GET /v1/notifications/inbox`: the caller's push-mirror inbox (`InboxItem[]`), newest first, at most INBOX_LIMIT. */
export function inboxRoutes(deps: InboxRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/notifications/inbox',
    async handle(ctx) {
      return { status: 200, body: await deps.store.list(bearerPlayer(deps.sessions, ctx.headers)) };
    },
  }];
}
