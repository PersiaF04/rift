// Pure weekly Ledger panel planning (E8.R1). No I/O; fails closed on unredacted images.

export interface LedgerImage {
  ref: string;
  redacted: boolean;
}

export type LedgerEvent =
  | { id: string; kind: 'rift.cleared'; at: string; title: string; xp: number; image?: LedgerImage }
  | { id: string; kind: 'rank.changed'; at: string; from: string; to: string }
  | { id: string; kind: 'house.won'; at: string; household: string; summary: string; image?: LedgerImage };

export interface PanelDraft {
  eventId: string;
  kind: LedgerEvent['kind'];
  headline: string;
  imageRef: string | null;
  impact: boolean;
}

/** Fail closed: unredacted or blank image refs never enter a Ledger panel. */
export function selectRedactedImage(image?: LedgerImage): string | null {
  if (!image || image.redacted !== true) return null;
  const ref = image.ref.trim();
  return ref.length > 0 ? ref : null;
}

function impactScore(e: LedgerEvent): number {
  if (e.kind === 'rank.changed') return 3_000_000;
  if (e.kind === 'house.won') return 2_000_000;
  return 1_000_000 + Math.max(0, e.xp);
}

function headlineFor(e: LedgerEvent): string {
  if (e.kind === 'rank.changed') return `Rank ${e.from} to ${e.to}`;
  if (e.kind === 'house.won') return `${e.household}: ${e.summary}`;
  return `Cleared: ${e.title} (+${e.xp} XP)`;
}

export function buildPanelPlan(events: readonly LedgerEvent[]): PanelDraft[] {
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  let topIdx = -1;
  let topScore = -1;
  ordered.forEach((e, i) => {
    const score = impactScore(e);
    if (score > topScore) {
      topScore = score;
      topIdx = i;
    }
  });
  return ordered.map((e, i) => ({
    eventId: e.id,
    kind: e.kind,
    headline: headlineFor(e),
    imageRef: e.kind === 'rank.changed' ? null : selectRedactedImage(e.image),
    impact: i === topIdx,
  }));
}

export function fallbackNarration(panel: PanelDraft): string {
  if (panel.kind === 'rank.changed') return `The Keeper records your ascent: ${panel.headline}.`;
  if (panel.kind === 'house.won') return `House standing updated. ${panel.headline}.`;
  return `Rift sealed. ${panel.headline}.`;
}
