import type { ApiError, ApiResult, Ledger, LedgerPanel, LedgerShare } from '../api/types.ts';
import type { ScreenState } from '../states/screenState.ts';
import { motion } from '../theme/tokens.ts';
import { formatDate, t } from '../i18n/index.ts';

export type PanelMotion = { opacity: number; translateY: number; duration: number; easing: readonly number[] };
export type ShareState = { kind: 'idle' } | { kind: 'sharing' } | { kind: 'shared'; share: LedgerShare } | { kind: 'failed'; error: ApiError };

// A real calendar date ("2026-02-30" is not) reads as "Dec 1, 2026"; anything else is shown as sent.
export function formatWeekOf(weekOf: string): string {
  const iso = weekOf.trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : null;
  const real = d !== null && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso);
  return t('ledger.weekOf', { date: real ? formatDate(d) : weekOf });
}

export function biggestMomentIndex(panels: readonly LedgerPanel[]): number {
  if (!panels.length) return -1;
  const withImpact = panels.findIndex((p) => Boolean(p.impact?.trim()));
  if (withImpact >= 0) return withImpact;
  const rankUp = panels.findIndex((p) => p.kind === 'rank_up');
  return rankUp >= 0 ? rankUp : panels.length - 1;
}

export const initialRevealCount = (total: number, reducedMotion: boolean) => (reducedMotion ? total : Math.min(1, total));
export const nextRevealCount = (current: number, total: number, reducedMotion: boolean) => (reducedMotion ? total : Math.min(current + 1, total));

// Reduced motion shows every panel at rest immediately with zero travel or delay.
export function panelMotion(revealed: boolean, reducedMotion: boolean): PanelMotion {
  if (reducedMotion) return { opacity: 1, translateY: 0, duration: motion.duration.instant, easing: motion.easing.enter };
  return revealed
    ? { opacity: 1, translateY: 0, duration: motion.duration.base, easing: motion.easing.enter }
    : { opacity: 0, translateY: 16, duration: motion.duration.instant, easing: motion.easing.enter };
}

// `null` or empty panels -> first-week preview; `pending` -> generation pending state with retry.
export function ledgerScreenState(r: ApiResult<Ledger | null>): ScreenState<Ledger> {
  if (!r.ok) return r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' };
  if (!r.value || !r.value.panels.length) return { kind: 'empty' };
  return r.value.status === 'pending' ? { kind: 'error', retryable: true } : { kind: 'ready', data: r.value };
}

export const afterShare = (r: ApiResult<LedgerShare>): ShareState => (r.ok ? { kind: 'shared', share: r.value } : { kind: 'failed', error: r.error });

export function shareView(s: ShareState): { title?: string; note?: string; action?: string; busy?: boolean } {
  if (s.kind === 'idle') return { action: 'Share', note: 'Creates an expiring web link with redacted panels only.' };
  if (s.kind === 'sharing') return { action: 'Creating share link', busy: true };
  if (s.kind === 'shared') return { title: 'Share link ready', note: `${s.share.url} · expires ${s.share.expiresAt.slice(0, 10)}`, action: 'Share' };
  return s.error.kind === 'offline'
    ? { action: 'Share', note: "You're offline. Share link not created." }
    : { action: 'Try again', note: "Share link didn't create. Nothing was lost." };
}
