import type { ApiError, ApiResult, AppealReceipt, Verdict } from '../api/types.ts';
import type { RouteName } from '../navigation/routes.ts';

// Fallback proof id when Result opens without a proofId param (e.g. direct deep link in replay).
export const resultProofId = 'proof-replay';
export function resolveProofId(proofId?: unknown): string {
  const raw = Array.isArray(proofId) ? proofId[0] : proofId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : resultProofId;
}
export const nextAfterVerdict = (v: Verdict): RouteName => (v.status === 'approved' && v.rankUp ? 'RankUp' : 'Home');

const eta = (s: number) => {
  if (s < 60) return Math.ceil(s) === 1 ? '1 second' : `${Math.ceil(s)} seconds`;
  const m = Math.ceil(s / 60);
  return m === 1 ? '1 minute' : `${m} minutes`;
};

const hasEstimate = (s: number | undefined): s is number => typeof s === 'number' && Number.isFinite(s) && s > 0;

// S7 copy: show an ETA only when the server returns one, never a fixed wait.
export function judgingLoading(v?: Verdict): string {
  return v?.status === 'pending_verification' && hasEstimate(v.estimateSeconds)
    ? `The Keeper is checking, about ${eta(v.estimateSeconds)}`
    : 'The Keeper is checking';
}

// S8 read plainly. A rejection is an outcome with Appeal beside it, never an error state;
// a pending proof shows only the server's estimate, never a fixed wait.
export function verdictLines(v: Verdict): string[] {
  if (v.status === 'approved') return [`Approved, ${v.xpAwarded} XP`, ...(v.rankUp ? [`Rank ${v.rankUp} reached`] : [])];
  if (v.status === 'rejected') return [`Rejected: ${v.reason}`];
  return ['Pending verification', hasEstimate(v.estimateSeconds) ? `The server expects a verdict in about ${eta(v.estimateSeconds)}` : 'Your proof is safe. XP lands once it is checked.'];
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
    case 'ready': return { action: 'Appeal', note: 'One tap asks for a second look.' };
    case 'sending': return { action: 'Sending appeal', busy: true };
    case 'failed': return a.error.kind === 'offline'
      ? { action: 'Send appeal again', note: "You're offline. The appeal didn't send." }
      : { action: 'Try again', note: "The appeal didn't send. Nothing was lost." };
    case 'open': return a.already
      ? { title: 'Appeal already open', note: 'A second check is on this proof. Nothing more to do.' }
      : { title: 'Appeal sent', note: 'A second check looks at this proof. XP lands if it passes.' };
  }
}
