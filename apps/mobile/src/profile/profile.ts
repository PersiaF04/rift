import type { EnergyPattern, Rank } from '../api/types.ts';
import type { ScreenState } from '../states/screenState.ts';
import { border, colors, space, type Scheme } from '../theme/tokens.ts';
import { rankTier, type RankTier } from '../ui/meters.ts';

export const ranks: readonly Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];
export const energyPatterns: readonly { id: EnergyPattern; label: string; hint: string }[] = [
  { id: 'morning', label: 'Morning', hint: 'Early Rifts first' },
  { id: 'afternoon', label: 'Afternoon', hint: 'Midday Rifts first' },
  { id: 'evening', label: 'Evening', hint: 'After-work Rifts first' },
  { id: 'night', label: 'Night', hint: 'Late Rifts first' },
];

// The pick shows as an accent edge plus a filled marker: solid action fill is kept for the screen's one primary button.
// Padding gives back what the heavier border takes, so picking never shifts the row.
export function energyOptionSpec(picked: boolean, scheme: Scheme) {
  const c = colors[scheme], borderWidth = picked ? border.thick : border.thin;
  return {
    box: { backgroundColor: c.ground, borderColor: picked ? c.action : c.border, borderWidth, padding: space[3] - borderWidth },
    marker: { borderColor: picked ? c.action : c.border, backgroundColor: picked ? c.action : 'transparent' },
  };
}

export type FieldCheck = { ok: true; value: string } | { ok: false; message: string };

export function validateHandle(raw: string): FieldCheck {
  const value = raw.trim().toLowerCase();
  if (!value) return { ok: false, message: 'Enter a handle.' };
  if (value.length < 3) return { ok: false, message: 'Use at least 3 characters.' };
  if (value.length > 20) return { ok: false, message: 'Use 20 characters or fewer.' };
  if (!/^[a-z][a-z0-9_-]*$/.test(value)) return { ok: false, message: 'Start with a letter. Use letters, numbers, - or _.' };
  return { ok: true, value };
}

export function detectTimezone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function validateTimezone(raw: string): FieldCheck {
  const value = raw.trim();
  if (!value) return { ok: false, message: 'Enter a timezone.' };
  try { new Intl.DateTimeFormat(undefined, { timeZone: value }); return { ok: true, value }; }
  catch { return { ok: false, message: 'Use an IANA timezone, e.g. Europe/London.' }; }
}

export type RankAvatarSpec = {
  rank: Rank; tier: RankTier; pips: number; doubleFrame: boolean;
  bg: string; fg: string; borderColor: string; borderWidth: number; label: string;
};

// Generated geometric crest per rank (E1.R6, no face upload). Uses theme tokens only.
export function rankAvatarSpec(rank: Rank, scheme: Scheme): RankAvatarSpec {
  const c = colors[scheme], tier = rankTier(rank), filled = tier === 'filled';
  return {
    rank, tier, pips: ranks.indexOf(rank) + 1, doubleFrame: rank === 'B' || rank === 'S',
    bg: filled ? c.action : c.surface, fg: filled ? c.onAction : c.text,
    borderColor: filled ? c.action : c.border, borderWidth: tier === 'plain' ? border.thin : border.thick,
    label: `Rank ${rank} avatar`,
  };
}

export function showsProfileForm<T>(state: ScreenState<T>): state is Extract<ScreenState<T>, { kind: 'ready' | 'empty' }> {
  return state.kind === 'ready' || state.kind === 'empty';
}
