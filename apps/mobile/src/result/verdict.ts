import type { ApiError, ApiResult, AppealReceipt, Rank, Verdict } from '../api/types.ts';
import { formatNumber, plural, t } from '../i18n/index.ts';

// Fallback proof id when Result opens without a proofId param (e.g. direct deep link in replay).
export const resultProofId = 'proof-replay';
export function resolveProofId(proofId?: unknown): string {
  const raw = Array.isArray(proofId) ? proofId[0] : proofId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : resultProofId;
}
export const nextAfterVerdict = (v: Verdict): 'RankUp' | 'Home' => (v.status === 'approved' && v.rankUp ? 'RankUp' : 'Home');

const eta = (s: number) => (s < 60 ? plural('verdict.etaSeconds', Math.ceil(s)) : plural('verdict.etaMinutes', Math.ceil(s / 60)));

const hasEstimate = (s: number | undefined): s is number => typeof s === 'number' && Number.isFinite(s) && s > 0;

// S7 copy: show an ETA only when the server returns one, never a fixed wait.
export function judgingLoading(v?: Verdict): string {
  return v?.status === 'pending_verification' && hasEstimate(v.estimateSeconds)
    ? t('verdict.judgingEstimate', { eta: eta(v.estimateSeconds) })
    : t('verdict.judging');
}

// S8 read plainly. A rejection is an outcome with Appeal beside it, never an error state;
// a pending proof shows only the server's estimate, never a fixed wait.
export function verdictLines(v: Verdict): string[] {
  if (v.status === 'approved') return [t('verdict.approved', { xp: v.xpAwarded }), ...(v.rankUp ? [t('verdict.rankUp', { rank: v.rankUp })] : [])];
  if (v.status === 'rejected') return [t('verdict.rejected', { reason: v.reason })];
  return [t('verdict.pending'), hasEstimate(v.estimateSeconds) ? t('verdict.estimate', { eta: eta(v.estimateSeconds) }) : t('verdict.safe')];
}

// S8 title follows the server verdict, so it never says "sealed" over a rejection or a pending proof.
export const resultTitle = (v: Verdict): string =>
  t(v.status === 'approved' ? 'result.title.approved' : v.status === 'rejected' ? 'result.title.rejected' : 'result.title.pending');

export type VerdictView = { kicker: string; headline: string; detail: string; tone: 'action' | 'danger' | 'muted'; xpAwarded?: number; rankUp?: Rank };

export function verdictView(v: Verdict): VerdictView {
  if (v.status === 'approved') return {
    kicker: 'VERDICT // APPROVED', headline: `+${formatNumber(v.xpAwarded)} XP`, tone: 'action', xpAwarded: v.xpAwarded, rankUp: v.rankUp,
    detail: v.rankUp ? t('verdict.rankUp', { rank: v.rankUp }) : t('verdict.approved', { xp: v.xpAwarded }),
  };
  if (v.status === 'rejected') return { kicker: 'VERDICT // REJECTED', headline: 'Not approved', detail: v.reason, tone: 'danger' };
  return {
    kicker: 'VERDICT // PENDING', headline: t('verdict.pending'), tone: 'muted',
    detail: hasEstimate(v.estimateSeconds) ? t('verdict.estimate', { eta: eta(v.estimateSeconds) }) : t('verdict.safe'),
  };
}

export type Appeal =
  | { kind: 'ready' }
  | { kind: 'sending' }
  | { kind: 'failed'; error: ApiError }
  | { kind: 'open'; appealId: string; already: boolean };

export const initialAppeal = (v: Verdict): Appeal | null =>
  v.status !== 'rejected' ? null : v.appealId ? { kind: 'open', appealId: v.appealId, already: true } : { kind: 'ready' };

export const afterSend = (r: ApiResult<AppealReceipt>): Appeal =>
  r.ok ? { kind: 'open', appealId: r.value.appealId, already: false } : { kind: 'failed', error: r.error };

export type AppealView = { title?: string; note?: string; action?: string; busy?: boolean };

// S17 in place on S8: one tap sends it; the receipt replaces the button.
export function appealView(a: Appeal): AppealView {
  switch (a.kind) {
    case 'ready': return { action: t('appeal.action'), note: t('appeal.readyNote') };
    case 'sending': return { action: t('appeal.sending'), busy: true };
    case 'failed': return a.error.kind === 'offline'
      ? { action: t('appeal.offlineAction'), note: t('appeal.offlineNote') }
      : { action: t('state.retry'), note: t('appeal.failedNote') };
    case 'open': return a.already
      ? { title: t('appeal.alreadyTitle'), note: t('appeal.alreadyNote') }
      : { title: t('appeal.sentTitle'), note: t('appeal.sentNote') };
  }
}

// S8 shows no appeal box until there is an appeal, and links to the Inbox once one is open.
export const appealViewOf = (a: Appeal | null): AppealView | null => (a ? appealView(a) : null);
export const opensInbox = (a: Appeal | null): boolean => a?.kind === 'open';
