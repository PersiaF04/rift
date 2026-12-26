import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import type { LedgerPanel, LedgerPanelKind } from './narration.ts';
import type { Ledger, LedgerStore } from './store.ts';

/** The app's `Ledger` (`apps/mobile/src/api/types.ts`): what `getLedger` reads. */
export type AppLedgerPanel = { id: string; kind: 'rift_clear' | 'rank_up' | 'house_win'; title: string; narration: string; impact?: string; redactedRef?: string };
export type AppLedger = { id: string; weekOf: string; status: 'ready' | 'pending'; panels: AppLedgerPanel[] };

const APP_KIND: Record<LedgerPanelKind, AppLedgerPanel['kind']> = { 'rift.cleared': 'rift_clear', 'rank.changed': 'rank_up', 'house.won': 'house_win' };
const ISO_WEEK = /^(\d{4})-W(\d{2})$/;

/** The Monday (`YYYY-MM-DD`) an ISO week id such as `2026-W49` starts on; any other id is passed through as is. */
export function weekOf(weekId: string): string {
  const m = ISO_WEEK.exec(weekId);
  if (!m) return weekId;
  const jan4 = Date.UTC(Number(m[1]), 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86_400_000 + (Number(m[2]) - 1) * 7 * 86_400_000;
  return new Date(monday).toISOString().slice(0, 10);
}

/** A panel as the app shows it: the impact lettering only when the panel has one, the redacted image only when there is one. */
const toAppPanel = (p: LedgerPanel): AppLedgerPanel => ({
  id: p.eventId, kind: APP_KIND[p.kind], title: p.headline, narration: p.narration,
  ...(p.impact && p.impactLabel ? { impact: p.impactLabel } : {}),
  ...(p.imageRef ? { redactedRef: p.imageRef } : {}),
});

/** A stored Ledger is a generated one, so it is `ready`. */
export const toAppLedger = (l: Ledger): AppLedger => ({ id: l.id, weekOf: weekOf(l.weekId), status: 'ready', panels: l.panels.map(toAppPanel) });

export type LedgerRouteDeps = { store: Pick<LedgerStore, 'latest'>; sessions: SessionSigner };

/** `GET /v1/ledger`: the caller's newest weekly Ledger, or `null` before their first (the app shows its first-week preview). */
export function ledgerRoutes(deps: LedgerRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/ledger',
    async handle(ctx) {
      const latest = await deps.store.latest(bearerPlayer(deps.sessions, ctx.headers));
      return { status: 200, body: latest ? toAppLedger(latest) : null };
    },
  }];
}
