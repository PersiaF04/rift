// Pure per-task-type scoring for the proof verification gate (issue #8, slice 2).
import { CHEAT_KINDS, TASK_TYPES } from './fixture.ts';
import type { CheatKind } from './fixture.ts';
import type { EvaluatedFixture } from './judge.ts';
import { bootstrapUpper95 } from './bootstrap.ts';
import type { CostRow } from './bootstrap.ts';
import type { TaskType } from '../../packages/rules/src/types.ts';

export interface TaskTypeScore {
  genuine: number;
  cheats: number;
  cheatsByKind: Record<CheatKind, number>;
  falseApprovals: number;
  falseRejections: number;
  genuineApprovals: number;
  spendUsd: number;
  excluded: number;
  falseApprovalRate: number | null;
  falseRejectionRate: number | null;
  costPerVerifiedTask: number | null;
  /** Seeded bootstrap UCB95 of cost per verified task; null if not finite. */
  costUpperUsd: number | null;
}
export type ScoreTable = Record<TaskType, TaskTypeScore>;

const isQualifying = (row: EvaluatedFixture): boolean =>
  row.fixture.consent.scope === 'study' && row.provenanceSource === 'pipeline';

function emptyScore(): TaskTypeScore {
  const cheatsByKind = Object.fromEntries(CHEAT_KINDS.map((k) => [k, 0])) as Record<CheatKind, number>;
  return {
    genuine: 0, cheats: 0, cheatsByKind, falseApprovals: 0, falseRejections: 0, genuineApprovals: 0,
    spendUsd: 0, excluded: 0, falseApprovalRate: null, falseRejectionRate: null, costPerVerifiedTask: null, costUpperUsd: null,
  };
}

type TaskScore = ScoreTable[TaskType];

/** Counts one qualifying verdict: a cheat approved is a false approval, a genuine rejected is a false rejection. */
function tallyVerdict(s: TaskScore, row: EvaluatedFixture): void {
  if (row.fixture.label === 'cheat') {
    s.cheats += 1;
    if (row.fixture.cheatKind) s.cheatsByKind[row.fixture.cheatKind] += 1;
    if (row.verdict === 'approve') s.falseApprovals += 1;
    return;
  }
  s.genuine += 1;
  if (row.verdict === 'reject') s.falseRejections += 1;
  else s.genuineApprovals += 1;
}

/** Rates stay null with no denominator, never a fake 0. */
function finishRates(s: TaskScore, costRows: CostRow[]): void {
  s.falseApprovalRate = s.cheats > 0 ? s.falseApprovals / s.cheats : null;
  s.falseRejectionRate = s.genuine > 0 ? s.falseRejections / s.genuine : null;
  s.costPerVerifiedTask = s.genuineApprovals > 0 ? s.spendUsd / s.genuineApprovals : null;
  s.costUpperUsd = bootstrapUpper95(costRows);
}

/**
 * Aggregates judged fixtures per task type.
 * Only `study` consent fixtures under `pipeline` provenance feed metrics and counts;
 * everything else increments `excluded` and changes nothing else.
 */
export function scoreTaskTypes(rows: readonly EvaluatedFixture[]): ScoreTable {
  const costRows = Object.fromEntries(TASK_TYPES.map((t) => [t, [] as CostRow[]])) as Record<TaskType, CostRow[]>;
  const table = Object.fromEntries(TASK_TYPES.map((t) => [t, emptyScore()])) as ScoreTable;
  for (const row of rows) {
    const s = table[row.fixture.taskType];
    if (!isQualifying(row)) {
      s.excluded += 1;
      continue;
    }
    s.spendUsd += row.costUsd;
    costRows[row.fixture.taskType].push({ costUsd: row.costUsd, verified: row.fixture.label === 'genuine' && row.verdict === 'approve' });
    tallyVerdict(s, row);
  }
  for (const t of TASK_TYPES) finishRates(table[t], costRows[t]);
  return table;
}
