// Keeper narration templates and impact lettering for weekly Ledger panels (E8.R2).

import { stripControlChars } from '../text/control-chars.ts';

export type LedgerPanelKind = 'rift.cleared' | 'rank.changed' | 'house.won';

export type NarrationSlots = {
  title?: string;
  xp?: number | string;
  from?: string;
  to?: string;
  household?: string;
  summary?: string;
  flourish?: string;
};

export type LedgerPanelInput = {
  eventId: string;
  kind: LedgerPanelKind;
  headline: string;
  imageRef: string | null;
  impact: boolean;
  slots: NarrationSlots;
};

export type LedgerPanel = {
  eventId: string;
  kind: LedgerPanelKind;
  headline: string;
  imageRef: string | null;
  impact: boolean;
  impactLabel: string | null;
  narration: string;
};

type TemplateSpec = { template: string; fallback: string; impactLabel: string; required: readonly (keyof NarrationSlots)[] };

export const NARRATION_TEMPLATES: Record<LedgerPanelKind, TemplateSpec> = {
  'rift.cleared': {
    template: 'Rift sealed: {title}. +{xp} XP recorded.',
    fallback: 'Rift sealed. Progress recorded.',
    impactLabel: 'RIFT SEALED!',
    required: ['title', 'xp'],
  },
  'rank.changed': {
    template: 'Rank {from} to {to}. The Keeper logs your ascent.',
    fallback: 'Rank changed. The Keeper logs your ascent.',
    impactLabel: 'RANK UP!',
    required: ['from', 'to'],
  },
  'house.won': {
    template: '{household}: {summary}.',
    fallback: 'House standing updated.',
    impactLabel: 'HOUSE VICTORY!',
    required: ['household', 'summary'],
  },
};

function cleanSlot(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  if (typeof raw === 'number' && !Number.isFinite(raw)) return '';
  return stripControlChars(String(raw)).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/** Prototype-safe slot interpolation with bounded lengths and deterministic fallback. */
export function renderNarration(kind: LedgerPanelKind, slots: NarrationSlots): string {
  const spec = NARRATION_TEMPLATES[kind];
  const values = new Map<string, string>();
  for (const key of spec.required) {
    const val = Object.hasOwn(slots, key) ? cleanSlot(slots[key], 80) : '';
    if (!val) return spec.fallback;
    values.set(key, val);
  }
  const base = spec.template.replace(/\{([a-z]+)\}/g, (_, k: string) => values.get(k) ?? '');
  const flourish = Object.hasOwn(slots, 'flourish') ? cleanSlot(slots.flourish, 60) : '';
  return flourish ? `${base} ${flourish}` : base;
}

export function narratePanel(input: LedgerPanelInput): LedgerPanel {
  return {
    eventId: input.eventId,
    kind: input.kind,
    headline: cleanSlot(input.headline, 120),
    imageRef: input.imageRef?.trim() || null,
    impact: input.impact,
    impactLabel: input.impact ? NARRATION_TEMPLATES[input.kind].impactLabel : null,
    narration: renderNarration(input.kind, input.slots),
  };
}
