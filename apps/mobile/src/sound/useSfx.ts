import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { createSfxController, type SfxCue } from './sfx.ts';

declare const require: (id: string) => number;

const assetFor = (cue: SfxCue): number | null => {
  const map: Record<SfxCue, () => number> = {
    'system-open': () => require('../../assets/sfx/system-open.m4a'),
    'notice-alert': () => require('../../assets/sfx/notice-alert.m4a'),
    'quest-accepted': () => require('../../assets/sfx/quest-accepted.m4a'),
    'proof-accepted': () => require('../../assets/sfx/proof-accepted.m4a'),
    'proof-rejected': () => require('../../assets/sfx/proof-rejected.m4a'),
    'rift-open': () => require('../../assets/sfx/rift-open.m4a'),
    'rank-up': () => require('../../assets/sfx/rank-up.m4a'),
    'stat-up': () => require('../../assets/sfx/stat-up.m4a'),
    'button-tap': () => require('../../assets/sfx/button-tap.m4a'),
  };
  try { return map[cue](); } catch { return null; }
};

export const sfx = createSfxController({
  loadPlayer: (cue) => { const src = assetFor(cue); return src ? createAudioPlayer(src) : null; },
  configureAudio: () => setAudioModeAsync({ playsInSilentMode: false }),
  haptic: () => (Platform.OS === 'web' ? undefined : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  storage: AsyncStorage,
});

export function preloadSfx(): void {
  void sfx.preload();
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const onGesture = () => sfx.unlock();
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
  }
}

export function useSfx() {
  const muted = useSyncExternalStore(sfx.subscribe, sfx.isMuted, sfx.isMuted);
  return { play: sfx.play, muted, setMuted: sfx.setMuted, preload: sfx.preload, unlock: sfx.unlock };
}
