import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';

// Higher tiers add border weight, then a fill, so the tier never rests on colour alone.
export type RankTier = 'plain' | 'marked' | 'filled';
const tiers: Record<Rank, RankTier> = { E: 'plain', D: 'plain', C: 'marked', B: 'marked', A: 'filled', S: 'filled' };
export const rankTier = (rank: Rank): RankTier => tiers[rank];

export type Meter = { fraction: number; label: string } | { fraction: null; label: string };

// A stat with no value yet says so in words instead of drawing an empty bar.
export function statMeter(name: string, value: number | undefined, max: number): Meter {
  if (value === undefined) return { fraction: null, label: t('meter.empty', { name }) };
  const fraction = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return { fraction, label: t('meter.value', { name, value, max }) };
}
