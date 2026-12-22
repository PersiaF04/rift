import type { Rank, Surface } from '../api/types.ts';
import { motion, type HapticPattern } from '../theme/tokens.ts';

export type MomentKind = 'rift_opening' | 'proof_seal' | 'rank_up';
export type SoundCue =
  | 'rift.anchor' | 'rift.crack' | 'rift.window'
  | 'seal.impact' | 'seal.settle'
  | 'rank.beat' | 'rank.reveal' | 'rank.rollup' | 'rank.sting';
export type { HapticPattern };
export type FramePose = { opacity: number; scale: number; translateY: number };

export type Keyframe = {
  id: string; atMs: number; durationMs: number;
  easing: readonly [number, number, number, number];
  from: FramePose; to: FramePose;
  sound?: SoundCue; haptic?: HapticPattern; impactText?: string; caption: string;
};

export type MomentSpec = { kind: MomentKind; reducedMotion: boolean; totalMs: number; frames: readonly Keyframe[] };

const { fast, base, slow } = motion.duration;
const enter = motion.easing.enter as readonly [number, number, number, number];
const rest: FramePose = { opacity: 1, scale: 1, translateY: 0 };
const fade: FramePose = { opacity: 0, scale: 1, translateY: 0 };

function timeline(kind: MomentKind, reducedMotion: boolean, steps: Omit<Keyframe, 'atMs'>[]): MomentSpec {
  let cursor = 0;
  const frames = steps.map((step) => {
    const frame: Keyframe = { ...step, atMs: cursor };
    cursor += step.durationMs;
    return frame;
  });
  return { kind, reducedMotion, totalMs: cursor, frames };
}

const reveal = (kind: MomentKind, sound: SoundCue, haptic: HapticPattern, caption: string, impactText?: string): MomentSpec =>
  timeline(kind, true, [{ id: 'reveal', durationMs: fast, easing: enter, from: fade, to: rest, sound, haptic, impactText, caption }]);

// Rift opening over a real surface: surface lock, seam crack, then Keeper window snap-in.
export function riftOpeningSpec(surface: Surface, reducedMotion: boolean): MomentSpec {
  if (reducedMotion) return reveal('rift_opening', 'rift.window', 'light', `A Rift has opened on your ${surface}`);
  return timeline('rift_opening', false, [
    { id: 'anchor', durationMs: fast, easing: enter, from: { opacity: 0, scale: 1.06, translateY: 0 }, to: rest, sound: 'rift.anchor', haptic: 'light', caption: `Surface locked: ${surface}` },
    { id: 'crack', durationMs: base, easing: enter, from: { opacity: 0.6, scale: 0.92, translateY: 8 }, to: rest, sound: 'rift.crack', haptic: 'medium', caption: `A Rift is opening on your ${surface}` },
    { id: 'window', durationMs: fast, easing: enter, from: { opacity: 0, scale: 0.96, translateY: 16 }, to: rest, sound: 'rift.window', haptic: 'heavy', caption: 'A Rift has opened' },
  ]);
}

// Proof seal: stamp impact, impact lettering hold, then seal settle.
export function proofSealSpec(xpAwarded: number, reducedMotion: boolean): MomentSpec {
  const xpText = `+${xpAwarded} XP`;
  if (reducedMotion) return reveal('proof_seal', 'seal.settle', 'success', `Proof sealed, ${xpText}`, xpText);
  return timeline('proof_seal', false, [
    { id: 'impact', durationMs: fast, easing: enter, from: { opacity: 0, scale: 1.35, translateY: -12 }, to: rest, sound: 'seal.impact', haptic: 'heavy', impactText: 'SEALED', caption: `Proof sealed, ${xpText}` },
    { id: 'lettering', durationMs: base, easing: enter, from: { opacity: 1, scale: 1.04, translateY: 0 }, to: rest, impactText: xpText, caption: `${xpText} awarded` },
    { id: 'settle', durationMs: fast, easing: enter, from: rest, to: rest, sound: 'seal.settle', haptic: 'success', impactText: xpText, caption: 'Proof verified' },
  ]);
}

// Rank-up ceremony: quiet beat, rank reveal, stat roll-up, and closing sting.
export function rankUpSpec(fromRank: Rank, toRank: Rank, reducedMotion: boolean): MomentSpec {
  if (reducedMotion) return reveal('rank_up', 'rank.sting', 'success', `Rank ${toRank} reached`, `RANK ${toRank}`);
  return timeline('rank_up', false, [
    { id: 'beat', durationMs: base, easing: enter, from: { opacity: 0, scale: 0.96, translateY: 0 }, to: { opacity: 0.85, scale: 1, translateY: 0 }, sound: 'rank.beat', haptic: 'light', caption: `Rank ${fromRank} cleared` },
    { id: 'reveal', durationMs: fast, easing: enter, from: { opacity: 0, scale: 1.25, translateY: -8 }, to: rest, sound: 'rank.reveal', haptic: 'heavy', impactText: `RANK ${toRank}`, caption: `Rank ${toRank} reached` },
    { id: 'rollup', durationMs: slow, easing: enter, from: { opacity: 0.85, scale: 1, translateY: 4 }, to: rest, sound: 'rank.rollup', haptic: 'medium', caption: 'Stats updated' },
    { id: 'sting', durationMs: fast, easing: enter, from: rest, to: rest, sound: 'rank.sting', haptic: 'success', caption: `Rank ${toRank} confirmed` },
  ]);
}
