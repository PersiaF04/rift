import type { ApiError, ApiResult, AppealReceipt, Verdict } from '../api/types.ts';

// Until Judging passes the proof id in route params, S8 reads the replay proof.
export const resultProofId = 'proof-replay';

const eta = (s: number) => {
  if (s < 60) {
    const secs = Math.ceil(s);
    return secs === 1 ? '1 second' : `${secs} seconds`;
  }
  const mins = Math.ceil(s / 60);
  return mins === 1 ? '1 minute' : `${mins} minutes`;
};

const formatEstimate = (s?: number) => (s !== undefined && Number.isFinite(s) && s > 0 ? eta(s) : null);

// S7 shows an ETA only when the server returns estimateSeconds, never a fixed wait.
export function judgingLines(v: Verdict): string[] {
  if (v.status !== 'pending_verification') return ['The Keeper has a verdict.'];
  const est = formatEstimate(v.estimateSeconds);
  return est
    ? [`The Keeper is checking, about ${est}`]
    : ['The Keeper is checking', 'Your proof is safe. XP lands once it is checked.'];
}

// S8 read plainly. A rejection is an outcome with Appeal beside it, never an error state;
// a pending proof shows only the server's estimate, never a fixed wait.
export function verdictLines(v: Verdict): string[] {
  if (v.status === 'approved') return [`Approved, ${v.xpAwarded} XP`, ...(v.rankUp ? [`Rank ${v.rankUp} reached`] : [])];
  if (v.status === 'rejected') return [`Rejected: ${v.reason}`];
  const est = formatEstimate(v.estimateSeconds);
  return ['Pending verification', est ? `The server expects a verdict in about ${est}` : 'Your proof is safe. XP lands once it is checked.'];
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
