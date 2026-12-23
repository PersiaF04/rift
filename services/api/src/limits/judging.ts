import { DEFAULT_MONTHLY_CEILING_CENTS, monthKey } from './ceiling.ts';
import type { BudgetStore } from './ceiling.ts';

/** Over ceiling or on reserve failure, judging falls back to witness confirmation — never rejection. */
export type JudgingDecision =
  | { mode: 'ai'; reservationId: string }
  | { mode: 'witness_confirmation'; reason: 'over_ceiling' | 'reserve_error' };

export interface JudgingDeps {
  budget: BudgetStore;
  ceilingCents?: number;
  log?: (level: 'warn', msg: string, fields?: Record<string, unknown>) => void;
}

export interface JudgingInput {
  actionKey: string;
  playerId: string;
  estCents: number;
  now: Date;
}

export async function decideJudging(deps: JudgingDeps, input: JudgingInput): Promise<JudgingDecision> {
  const reservationId = `${input.actionKey}:judge`;
  try {
    const r = await deps.budget.reserve({
      reservationId,
      playerId: input.playerId,
      month: monthKey(input.now),
      cls: 'judge',
      estCents: input.estCents,
      ceilingCents: deps.ceilingCents ?? DEFAULT_MONTHLY_CEILING_CENTS,
    });
    if (r.ok) return { mode: 'ai', reservationId: r.reservationId };
    return { mode: 'witness_confirmation', reason: 'over_ceiling' };
  } catch (err) {
    deps.log?.('warn', 'budget reserve failed; falling back to witness confirmation', {
      reservationId,
      err: err instanceof Error ? err.message : String(err),
    });
    return { mode: 'witness_confirmation', reason: 'reserve_error' };
  }
}
