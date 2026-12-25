export type RubricCriterion = { readonly id: string; readonly label: string; readonly weight: number; readonly maxScore: number };
export type SystemDesignRubric = { readonly version: string; readonly criteria: readonly RubricCriterion[]; readonly passThreshold: number };
export type RubricCriterionResult = { readonly id: string; readonly score: number; readonly maxScore: number; readonly weight: number };
export type RubricEvaluation = {
  readonly rubricVersion: string;
  readonly score: number;
  readonly passed: boolean;
  readonly breakdown: readonly RubricCriterionResult[];
};

export const SYSTEM_DESIGN_RUBRIC_V1: SystemDesignRubric = Object.freeze({
  version: '1.0.0',
  passThreshold: 0.7,
  criteria: Object.freeze([
    Object.freeze({ id: 'requirements', label: 'Requirements & scope', weight: 1, maxScore: 4 }),
    Object.freeze({ id: 'architecture', label: 'Architecture & data model', weight: 2, maxScore: 4 }),
    Object.freeze({ id: 'scalability', label: 'Scaling & consistency', weight: 2, maxScore: 4 }),
    Object.freeze({ id: 'reliability', label: 'Reliability & trade-offs', weight: 2, maxScore: 4 }),
  ]),
});

const RUBRICS = new Map<string, SystemDesignRubric>([[SYSTEM_DESIGN_RUBRIC_V1.version, SYSTEM_DESIGN_RUBRIC_V1]]);

export function getRubric(version: string): SystemDesignRubric {
  const r = RUBRICS.get(version);
  if (!r) throw new Error(`unknown rubric version: ${version}`);
  return r;
}

/** The raw score given for one criterion; throws when it is missing or outside 0..maxScore. */
function criterionScore(scores: Record<string, number>, c: SystemDesignRubric['criteria'][number]): number {
  if (!Object.hasOwn(scores, c.id)) throw new Error(`missing rubric criterion: ${c.id}`);
  const raw = scores[c.id];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > c.maxScore) {
    throw new Error(`invalid score for ${c.id}: must be between 0 and ${c.maxScore}`);
  }
  return raw;
}

/** Pure weighted scorer for a system design mock against a versioned rubric. */
export function scoreSystemDesign(scores: Record<string, number>, rubric: SystemDesignRubric = SYSTEM_DESIGN_RUBRIC_V1): RubricEvaluation {
  const validIds = new Set(rubric.criteria.map((c) => c.id));
  for (const key of Object.keys(scores)) if (!validIds.has(key)) throw new Error(`unknown rubric criterion: ${key}`);
  let weighted = 0;
  let totalWeight = 0;
  const breakdown: RubricCriterionResult[] = [];
  for (const c of rubric.criteria) {
    const raw = criterionScore(scores, c);
    weighted += (raw / c.maxScore) * c.weight;
    totalWeight += c.weight;
    breakdown.push({ id: c.id, score: raw, maxScore: c.maxScore, weight: c.weight });
  }
  if (totalWeight <= 0) throw new Error('rubric must have positive total weight');
  const score = Math.round((weighted / totalWeight) * 10_000) / 10_000;
  return { rubricVersion: rubric.version, score, passed: score >= rubric.passThreshold, breakdown };
}
