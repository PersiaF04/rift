import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import type { MomentFeedback } from './playback.ts';
import type { Keyframe, MomentSpec } from './specs.ts';

type Options = { active?: boolean; feedback?: MomentFeedback; onComplete?: () => void };

// Plays every keyframe of a MomentSpec sequentially using opacity/transform only (zero layout shift).
export function useMomentTimeline(spec: MomentSpec, { active = true, feedback, onComplete }: Options = {}) {
  const [frame, setFrame] = useState<Keyframe>(spec.frames[0]);
  const first = spec.frames[0].from;
  const pose = useRef({
    opacity: new Animated.Value(first.opacity), scale: new Animated.Value(first.scale), translateY: new Animated.Value(first.translateY),
  }).current;
  const refs = useRef({ feedback, onComplete });
  refs.current = { feedback, onComplete };

  useEffect(() => {
    if (!active) return;
    let cancelled = false, run: Animated.CompositeAnimation | null = null;
    const useNativeDriver = Platform.OS !== 'web';
    const step = (i: number) => {
      const f = spec.frames[i];
      if (cancelled || !f) { if (!cancelled) refs.current.onComplete?.(); return; }
      setFrame(f);
      refs.current.feedback?.onFrame(f);
      const easing = Easing.bezier(...f.easing);
      const keys = ['opacity', 'scale', 'translateY'] as const;
      keys.forEach((k) => pose[k].setValue(f.from[k]));
      run = Animated.parallel(keys.map((k) => Animated.timing(pose[k], { toValue: f.to[k], duration: f.durationMs, easing, useNativeDriver })));
      run.start(({ finished }) => { if (finished && !cancelled) step(i + 1); });
    };
    step(0);
    return () => { cancelled = true; run?.stop(); };
  }, [active, spec, pose]);

  return { frame, pose: { opacity: pose.opacity, transform: [{ translateY: pose.translateY }, { scale: pose.scale }] } };
}
