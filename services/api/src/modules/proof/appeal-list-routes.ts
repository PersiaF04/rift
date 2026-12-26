import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import type { Route } from '../../http/router.ts';
import { appealUpdatedAt } from './appeals.ts';
import type { AppealRecord, AppealStatus, AppealStore } from './appeals.ts';

/** The app's `AppealItem` (`apps/mobile/src/api/types.ts`): one row of the appeals list `getAppeals` reads. */
export type AppAppealItem = { appealId: string; proofId: string; riftTitle: string; status: AppealStatus; reason?: string; xpAwarded?: number; updatedAt: string };

/** Shown when a proof's Rift has no known title, so the row still renders. */
export const UNTITLED_RIFT = 'Rift';

/** The decider's reason once there is one, and the XP only when an overturn paid some. */
export const toAppAppealItem = (a: AppealRecord, riftTitle: string | undefined): AppAppealItem => ({
  appealId: a.appealId, proofId: a.proofId, riftTitle: riftTitle ?? UNTITLED_RIFT, status: a.status,
  ...(a.reason ? { reason: a.reason } : {}),
  ...(a.xpAwarded > 0 ? { xpAwarded: a.xpAwarded } : {}),
  updatedAt: new Date(appealUpdatedAt(a)).toISOString(),
});

/** Narrow port: the Rift title each proof was for, keyed by proof id; unknown proofs are left out. */
export type ProofRiftTitles = (proofIds: string[]) => Promise<Map<string, string>>;
export type AppealListRouteDeps = { store: Pick<AppealStore, 'listForPlayer'>; titles: ProofRiftTitles; sessions: SessionSigner };

/** `GET /v1/appeals`: the caller's own appeals, newest change first; an empty list before the first. */
export function appealListRoutes(deps: AppealListRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/appeals',
    async handle(ctx) {
      const appeals = await deps.store.listForPlayer(bearerPlayer(deps.sessions, ctx.headers));
      const titles = appeals.length ? await deps.titles(appeals.map((a) => a.proofId)) : new Map<string, string>();
      return { status: 200, body: appeals.map((a) => toAppAppealItem(a, titles.get(a.proofId))) };
    },
  }];
}
