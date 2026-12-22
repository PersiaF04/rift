import type { Surface } from '../api/types.ts';
import type { DeskScan } from './tutorial.ts';

export const RIFT_GLYPH_HEIGHT = 176;
export const DEFAULT_TUTORIAL_XP = 40;

export type ProofMethodKey = 'tutorial.proofAr' | 'tutorial.proofFlat' | 'tutorial.proofPending';
export type GlyphMotionSpec = { duration: number; minOpacity: number; maxOpacity: number; minScale: number; maxScale: number; loop: boolean };

export function parseTutorialReward(previewLine: string | undefined): number {
  const parsed = Number(previewLine?.match(/(\d+)\s*XP/i)?.[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TUTORIAL_XP;
}

export function proofMethodKey(scan: Pick<Extract<DeskScan, { ok: true }>, 'mode'> | null): ProofMethodKey {
  return !scan ? 'tutorial.proofPending' : scan.mode === 'ar' ? 'tutorial.proofAr' : 'tutorial.proofFlat';
}

export function glyphSurfaceTag(surface: Surface | undefined, active: boolean) {
  return { key: (active ? 'tutorial.glyphLensTag' : 'tutorial.glyphTag') as 'tutorial.glyphLensTag' | 'tutorial.glyphTag', surface: (surface ?? 'desk').toUpperCase() };
}

export function riftGlyphMotion(reducedMotion: boolean): GlyphMotionSpec {
  return reducedMotion
    ? { duration: 0, minOpacity: 1, maxOpacity: 1, minScale: 1, maxScale: 1, loop: false }
    : { duration: 1600, minOpacity: 0.65, maxOpacity: 1, minScale: 0.96, maxScale: 1.04, loop: true };
}
