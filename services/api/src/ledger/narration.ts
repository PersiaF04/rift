export type PanelKind = 'rift_clear' | 'rank_up' | 'house_win' | 'week_summary';

export type NarrationSlot = {
  kind: PanelKind;
  title: string;
  count?: number;
  rank?: string;
  xp?: number;
  impact?: string;
};

export type LedgerPanelInput = NarrationSlot & {
  id: string;
  imageRef: string | null;
  redacted: boolean;
  biggest?: boolean;
};

export type LedgerPanel = {
  id: string;
  kind: PanelKind;
  imageRef: string | null;
  redacted: true;
  narration: string;
  impactText: string | null;
};

const clean = (s: string, max: number): string => s.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const num = (n: number | undefined): number => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);

const TEMPLATES: Record<PanelKind, (s: NarrationSlot) => { narration: string; impact: string }> = {
  rift_clear: (s) => ({ narration: `Rift cleared: ${clean(s.title, 48)}. +${num(s.xp)} XP recorded.`, impact: 'CLEARED' }),
  rank_up: (s) => ({ narration: `Trial passed. You are now Rank ${clean(s.rank ?? 'E', 4)}.`, impact: `RANK ${clean(s.rank ?? 'E', 4).toUpperCase()}` }),
  house_win: (s) => ({ narration: `House rota closed: ${clean(s.title, 48)} (${num(s.count)} clears).`, impact: 'HOUSE WIN' }),
  week_summary: (s) => ({ narration: `Week closed. ${num(s.count)} Rifts cleared for ${num(s.xp)} XP.`, impact: 'WEEK SEALED' }),
};

export function renderNarration(slot: NarrationSlot): { narration: string; impactText: string } {
  const out = TEMPLATES[slot.kind](slot);
  return { narration: out.narration, impactText: slot.impact ? clean(slot.impact, 20).toUpperCase() : out.impact };
}

/** Builds Ledger panels from slots; rejects unredacted images and places impact lettering on the single biggest moment. */
export function buildLedgerPanels(inputs: readonly LedgerPanelInput[]): LedgerPanel[] {
  if (inputs.length === 0) return [];
  let biggestIdx = inputs.findIndex((p) => p.biggest);
  if (biggestIdx === -1) {
    biggestIdx = inputs.findIndex((p) => p.kind === 'rank_up');
    if (biggestIdx === -1) biggestIdx = inputs.reduce((best, p, i) => (num(p.xp) > num(inputs[best].xp) ? i : best), 0);
  }
  return inputs.map((p, i) => {
    if (p.imageRef !== null && !p.redacted) throw new Error(`unredacted image blocked on panel ${p.id}`);
    const { narration, impactText } = renderNarration(p);
    return { id: p.id, kind: p.kind, imageRef: p.imageRef, redacted: true, narration, impactText: i === biggestIdx ? impactText : null };
  });
}
