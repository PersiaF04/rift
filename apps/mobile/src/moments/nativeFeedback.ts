import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { sfx } from '../sound/useSfx.ts';
import { createMomentHaptics, createMomentSound, type HapticsDriver, type ImpactStyle } from './adapters.ts';
import type { MomentFeedbackOptions } from './playback.ts';

const impactStyles: Record<ImpactStyle, Haptics.ImpactFeedbackStyle> = {
  light: Haptics.ImpactFeedbackStyle.Light,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
};

const expoHaptics: HapticsDriver = {
  impact: (style) => Haptics.impactAsync(impactStyles[style]),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
};

export const nativeMomentSound = createMomentSound(sfx);
export const nativeMomentHaptics = createMomentHaptics(Platform.OS === 'web' ? null : expoHaptics);

// Ports for createMomentFeedback. expo-audio runs with playsInSilentMode off, so the system
// mute switch silences moments on iOS; the player's sound setting comes from the SFX controller.
export function nativeMomentFeedbackOptions(): MomentFeedbackOptions {
  return { sound: nativeMomentSound, haptics: nativeMomentHaptics, muted: sfx.isMuted() };
}
