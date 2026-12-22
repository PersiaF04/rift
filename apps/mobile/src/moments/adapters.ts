import type { SfxCue } from '../sound/sfx.ts';
import type { MomentHapticsPort, MomentSoundPort } from './playback.ts';
import type { HapticPattern, SoundCue } from './specs.ts';

// Each moment beat plays one of RIFT's original SFX files (apps/mobile/assets/sfx, CC0 synth).
export const momentSfxCue: Record<SoundCue, SfxCue> = {
  'rift.anchor': 'system-open',
  'rift.crack': 'rift-open',
  'rift.window': 'notice-alert',
  'seal.impact': 'proof-accepted',
  'seal.settle': 'stat-up',
  'rank.beat': 'button-tap',
  'rank.reveal': 'rank-up',
  'rank.rollup': 'stat-up',
  'rank.sting': 'notice-alert',
};

// The shared SFX controller owns the player's sound setting and the user-gesture unlock.
export type SfxPlayback = { play(cue: SfxCue, opts?: { haptic?: boolean }): boolean };

export function createMomentSound(sfx: SfxPlayback): MomentSoundPort {
  return {
    play(cue) {
      const file = momentSfxCue[cue];
      if (!file) return;
      try { sfx.play(file, { haptic: false }); } catch { /* sound must never break a moment */ }
    },
  };
}

export type ImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticsDriver = {
  impact(style: ImpactStyle): Promise<void> | void;
  success(): Promise<void> | void;
};

const swallow = (run: () => Promise<void> | void): void => {
  try { void Promise.resolve(run()).catch(() => {}); } catch { /* haptics are optional */ }
};

export function createMomentHaptics(driver: HapticsDriver | null): MomentHapticsPort {
  return {
    trigger(pattern: HapticPattern) {
      if (!driver) return;
      swallow(() => (pattern === 'success' ? driver.success() : driver.impact(pattern)));
    },
  };
}
