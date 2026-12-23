import type { Cadence, Energy, Rift } from '../api/types.ts';
import { t } from '../i18n/index.ts';

const maxEffort: Record<Energy, Rift['effort']> = { low: 1, medium: 2, high: 3 };
const sample = (id: string, title: string, surface: Rift['surface'], cadence: Cadence, effort: Rift['effort'], xpPreview: number): Rift =>
  ({ id: `sample-${id}`, title, surface, cadence, effort, xpPreview, proofKind: 'housemate', sample: true });

// Shipped with the app so the board is never blank. Each cadence keeps an effort-1 Rift, so low energy has one too.
export const sampleRifts: readonly Rift[] = [
  sample('bed', 'Make the bed', 'bed', 'daily', 1, 40),
  sample('sink', 'Empty the sink', 'sink', 'daily', 2, 60),
  sample('shelf', 'Tidy one shelf', 'shelf', 'weekly', 1, 40),
  sample('floor', 'Clear the floor', 'floor', 'weekly', 2, 60),
];

// E5.R5: a low-energy day offers small Rifts. Filters only, so the server's order stands.
export function questBoard(rifts: readonly Rift[], cadence: Cadence, energy: Energy) {
  const fits = (r: Rift) => (r.cadence ?? 'daily') === cadence && r.effort <= maxEffort[energy];
  const own = rifts.filter(fits);
  return own.length ? { rifts: own } : { rifts: sampleRifts.filter(fits), note: t(rifts.length ? 'board.noMatch' : 'board.samples') };
}

export const riftLine = (r: Rift) => t(r.sample ? 'load.riftPreviewSample' : 'load.riftPreview', { title: r.title, xp: r.xpPreview });
