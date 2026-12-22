import { useMemo } from 'react';
import { useSfx } from '../sound/useSfx.ts';
import { nativeMomentFeedbackOptions } from './nativeFeedback.ts';
import { createMomentFeedback, type MomentFeedback } from './playback.ts';

// Native sound + haptics for a moment. Rebuilt when the player's sound setting changes, and
// useMomentTimeline reads the latest feedback each frame, so a mute mid-playback applies to later beats.
export function useMomentFeedback(): MomentFeedback {
  const { muted } = useSfx();
  return useMemo(() => createMomentFeedback({ ...nativeMomentFeedbackOptions(), muted }), [muted]);
}
