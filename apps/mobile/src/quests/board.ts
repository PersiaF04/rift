import type { Cadence, Energy, Rift } from '../api/types.ts';

// Sample Rifts stand in when a board has nothing yet (E5.R5, BRIEF.md).
export const sampleRifts: readonly Rift[] = [
  { id: 'sample-desk', title: 'Clear the desk', surface: 'desk', kind: 'chore', cadence: 'daily', effort: 1, xpPreview: 40, proofKind: 'camera', sample: true },
  { id: 'sample-read', title: 'Read one chapter', kind: 'reading', cadence: 'daily', effort: 1, xpPreview: 40, proofKind: 'recall', sample: true },
  { id: 'sample-code', title: 'Solve one coding problem', kind: 'coding', cadence: 'weekly', effort: 2, xpPreview: 60, proofKind: 'linked_service', sample: true },
  { id: 'sample-floor', title: 'Clear the floor', surface: 'floor', kind: 'chore', cadence: 'weekly', effort: 1, xpPreview: 40, proofKind: 'housemate', sample: true },
];

const maxEffort: Record<Energy, 1 | 2 | 3> = { low: 1, steady: 2, high: 3 };
export const maxEffortFor = (energy: Energy): 1 | 2 | 3 => maxEffort[energy];

const matches = (r: Rift, cadence: Cadence, energy: Energy) =>
  (r.cadence ?? 'daily') === cadence && r.effort <= maxEffort[energy];

// Energy-aware daily/weekly board: low energy offers small Rifts; an empty board falls back to samples.
export function boardRifts(rifts: readonly Rift[], opts: { cadence: Cadence; energy: Energy }) {
  const picked = rifts.filter((r) => matches(r, opts.cadence, opts.energy));
  const usingSamples = picked.length === 0;
  const items = (usingSamples ? sampleRifts.filter((r) => matches(r, opts.cadence, opts.energy)) : picked)
    .slice()
    .sort((a, b) => (opts.energy === 'low' ? a.effort - b.effort : 0));
  return { items, usingSamples };
}

export const formatRiftLine = (r: Rift) =>
  `${r.title} · Effort ${r.effort}/3 · ~${r.xpPreview} XP · ${r.proofKind}${r.sample ? ' · sample' : ''}`;
