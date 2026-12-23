import type { Effort, ProofKind, TaskType } from './types.ts';

export type PlayEventKind = 'rift_clear' | 'rota_week_complete' | 'rank_trial_pass' | 'rest_day' | 'return_clear';
export type PlayEvent = {
  readonly id: string;
  readonly kind: PlayEventKind;
  readonly at: string;
  readonly localHour?: number;
  readonly taskType?: TaskType;
  readonly proofKind?: ProofKind;
  readonly effort?: Effort;
};
export type EventFilter = {
  readonly kind?: PlayEventKind;
  readonly taskType?: TaskType;
  readonly proofKind?: ProofKind;
  readonly minEffort?: Effort;
  readonly hourFrom?: number;
  readonly hourTo?: number;
};
export type EchoRule =
  | { readonly kind: 'count' | 'distinct_days' | 'single_day'; readonly min: number; readonly filter: EventFilter }
  | { readonly kind: 'distinct_field'; readonly field: 'taskType' | 'proofKind'; readonly min: number; readonly filter: EventFilter };
export type EchoDefinition = {
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly purchasable: false;
  readonly rule: EchoRule;
};
export type EarnedEcho = { readonly id: string; readonly momentIds: readonly string[] };

const define = (id: string, name: string, hint: string, rule: EchoRule): EchoDefinition =>
  Object.freeze({ id, name, hint, purchasable: false, rule });

export const ECHOES: readonly EchoDefinition[] = Object.freeze([
  define('first-seal', 'First Seal', 'Clear your first Rift.', { kind: 'count', min: 1, filter: { kind: 'rift_clear' } }),
  define('dawn-runner', 'Dawn Runner', 'Clear 10 Rifts between 04:00 and 08:00.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', hourFrom: 4, hourTo: 8 } }),
  define('night-watch', 'Night Watch', 'Clear 10 Rifts after 22:00.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', hourFrom: 22, hourTo: 24 } }),
  define('full-rota', 'Full Rota', 'Complete a full household rota week.', { kind: 'count', min: 1, filter: { kind: 'rota_week_complete' } }),
  define('steady-house', 'Steady House', 'Complete 4 household rota weeks.', { kind: 'count', min: 4, filter: { kind: 'rota_week_complete' } }),
  define('heavy-lifter', 'Heavy Lifter', 'Clear 5 effort-3 Rifts.', { kind: 'count', min: 5, filter: { kind: 'rift_clear', minEffort: 3 } }),
  define('house-keeper', 'House Keeper', 'Clear 10 chore Rifts.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', taskType: 'chore' } }),
  define('code-smith', 'Code Smith', 'Clear 10 coding Rifts.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', taskType: 'coding' } }),
  define('deep-reader', 'Deep Reader', 'Clear 10 reading Rifts.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', taskType: 'reading' } }),
  define('iron-frame', 'Iron Frame', 'Clear 10 workout Rifts.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', taskType: 'workout' } }),
  define('quiet-scholar', 'Quiet Scholar', 'Clear 10 study Rifts.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', taskType: 'study' } }),
  define('spoken-word', 'Spoken Word', 'Clear 5 Rifts with spoken Recall proof.', { kind: 'count', min: 5, filter: { kind: 'rift_clear', proofKind: 'recall' } }),
  define('lens-witness', 'Lens Witness', 'Clear 10 Rifts with camera proof.', { kind: 'count', min: 10, filter: { kind: 'rift_clear', proofKind: 'camera' } }),
  define('all-proofs', 'All Proofs', 'Clear Rifts using all 4 proof kinds.', { kind: 'distinct_field', field: 'proofKind', min: 4, filter: { kind: 'rift_clear' } }),
  define('all-trades', 'All Trades', 'Clear a Rift of every task type.', { kind: 'distinct_field', field: 'taskType', min: 5, filter: { kind: 'rift_clear' } }),
  define('seven-days', 'Seven Days', 'Clear Rifts across 7 distinct days.', { kind: 'distinct_days', min: 7, filter: { kind: 'rift_clear' } }),
  define('surge-day', 'Surge Day', 'Clear 5 Rifts in a single day.', { kind: 'single_day', min: 5, filter: { kind: 'rift_clear' } }),
  define('unbroken-return', 'Unbroken Return', 'Return and clear a Rift after a lapse.', { kind: 'count', min: 1, filter: { kind: 'return_clear' } }),
  define('rest-honoured', 'Rest Honoured', 'Log 3 rest days.', { kind: 'count', min: 3, filter: { kind: 'rest_day' } }),
  define('trial-victor', 'Trial Victor', 'Pass a Rank Trial.', { kind: 'count', min: 1, filter: { kind: 'rank_trial_pass' } }),
]);

const ISO_TIME = /^\d{4}-\d{2}-\d{2}(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

/** UTC hour of an ISO-8601 timestamp, without a clock; NaN when unparseable. */
export function utcHourOf(at: string): number {
  const m = ISO_TIME.exec(at);
  if (!m) return Number.NaN;
  const [, hh = '0', mm = '0', zone = 'Z'] = m;
  const offset = zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  const minutes = Number(hh) * 60 + Number(mm) - offset;
  return Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
}

const differs = <T>(want: T | undefined, got: T | undefined): boolean => want !== undefined && got !== want;

function inHourWindow(e: PlayEvent, f: EventFilter): boolean {
  if (f.hourFrom === undefined && f.hourTo === undefined) return true;
  const h = e.localHour ?? utcHourOf(e.at);
  if (Number.isNaN(h)) return false;
  return (f.hourFrom === undefined || h >= f.hourFrom) && (f.hourTo === undefined || h < f.hourTo);
}

function matches(e: PlayEvent, f: EventFilter): boolean {
  if (differs(f.kind, e.kind) || differs(f.taskType, e.taskType) || differs(f.proofKind, e.proofKind)) return false;
  if (f.minEffort !== undefined && (e.effort === undefined || e.effort < f.minEffort)) return false;
  return inHourWindow(e, f);
}

/** The first `min` hits with distinct keys (a UTC day or a field value); hits without a key are skipped. */
function firstDistinct(hits: readonly PlayEvent[], min: number, keyOf: (e: PlayEvent) => string | undefined): string[] | null {
  const seen = new Map<string, string>();
  for (const e of hits) {
    const key = keyOf(e);
    if (key !== undefined && !seen.has(key)) seen.set(key, e.id);
    if (seen.size >= min) return [...seen.values()];
  }
  return null;
}

/** The first UTC day that reaches `min` hits, as that day's hit ids. */
function firstFullDay(hits: readonly PlayEvent[], min: number): string[] | null {
  const perDay = new Map<string, string[]>();
  for (const e of hits) {
    const day = e.at.slice(0, 10);
    const ids = perDay.get(day) ?? [];
    ids.push(e.id);
    perDay.set(day, ids);
    if (ids.length >= min) return ids;
  }
  return null;
}

function momentsFor(rule: EchoRule, hits: readonly PlayEvent[]): readonly string[] | null {
  switch (rule.kind) {
    case 'count': return hits.length >= rule.min ? hits.slice(0, rule.min).map((e) => e.id) : null;
    case 'distinct_days': return firstDistinct(hits, rule.min, (e) => e.at.slice(0, 10));
    case 'distinct_field': return firstDistinct(hits, rule.min, (e) => e[rule.field]);
    default: return firstFullDay(hits, rule.min);
  }
}

export function evaluateEcho(def: EchoDefinition, history: readonly PlayEvent[]): EarnedEcho | null {
  const momentIds = momentsFor(def.rule, history.filter((e) => matches(e, def.rule.filter)));
  return momentIds === null ? null : { id: def.id, momentIds };
}

export function evaluateEchoes(history: readonly PlayEvent[], defs: readonly EchoDefinition[] = ECHOES): EarnedEcho[] {
  return defs.flatMap((def) => {
    const earned = evaluateEcho(def, history);
    return earned === null ? [] : [earned];
  });
}
