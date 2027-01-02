import type { Rank } from '@rift/rules';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import type { AppealStatus } from './appeals.ts';
import type { ProofStatus } from './types.ts';

/** The app's `Verdict` (`apps/mobile/src/api/types.ts`), which `getVerdict` reads after a submission. */
export type AppVerdict =
  | { proofId: string; status: 'pending_verification' }
  | { proofId: string; status: 'approved'; xpAwarded: number; rankUp?: Rank }
  | { proofId: string; status: 'rejected'; reason: string; appealable: true; appealId?: string };

/**
 * One proof as the verdict reads it: its intake status, the judge's reason, the verdict's XP, any appeal, and the
 * rank it reached when it was the task that passed a Rank Trial (rank only moves through a passed trial).
 */
export type ProofVerdictRow = {
  proofId: string; playerId: string; status: ProofStatus; reason: string | null; xpAwarded: number;
  appeal: { appealId: string; status: AppealStatus; xpAwarded: number } | null;
  rankUp?: Rank | null;
};
export type VerdictReader = { find(proofId: string): Promise<ProofVerdictRow | null> };

/** Shown on a rejection the judge gave no reason for, so the screen still says what to do next. */
export const NO_REASON = 'This proof could not be verified. You can appeal it.';

/** An overturned appeal reads as approved with the XP it paid; any other appeal keeps the rejection and names itself. */
export function toAppVerdict(row: ProofVerdictRow): AppVerdict {
  const { proofId, appeal } = row;
  const rankUp = row.rankUp ? { rankUp: row.rankUp } : {};
  if (appeal?.status === 'overturned') return { proofId, status: 'approved', xpAwarded: appeal.xpAwarded, ...rankUp };
  if (row.status === 'approved') return { proofId, status: 'approved', xpAwarded: row.xpAwarded, ...rankUp };
  if (row.status !== 'rejected' && row.status !== 'appealed') return { proofId, status: 'pending_verification' };
  return { proofId, status: 'rejected', reason: row.reason ?? NO_REASON, appealable: true, ...(appeal ? { appealId: appeal.appealId } : {}) };
}

export type VerdictRouteDeps = { verdicts: VerdictReader; sessions: SessionSigner };

/** `GET /v1/proofs/:proofId/verdict`: the caller's own proof only; another player's proof is 404, as an unknown one. */
export function verdictRoutes(deps: VerdictRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/proofs/:proofId/verdict',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const row = await deps.verdicts.find(ctx.params.proofId ?? '');
      if (!row || row.playerId !== playerId) throw new HttpError(404, 'proof_not_found');
      return { status: 200, body: toAppVerdict(row) };
    },
  }];
}
