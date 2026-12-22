import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { motion } from '../theme/tokens.ts';
import { entrance, stages, type Stage } from './entrance.ts';

export type Progress = Record<Stage, Animated.Value>;
const shell: Stage[] = ['frame', 'glow'];
const content = stages.filter((s) => !shell.includes(s));

function play(values: Progress, group: Stage[], reducedMotion: boolean) {
  const timing = entrance(reducedMotion);
  const run = Animated.parallel(group.map((stage) => {
    values[stage].setValue(0);
    // The heading is read back in JS letter by letter, so only it stays off the native driver.
    const typed = stage === 'heading';
    return Animated.timing(values[stage], {
      toValue: 1, ...timing[stage],
      easing: typed ? Easing.linear : Easing.bezier(...motion.easing.enter),
      useNativeDriver: Platform.OS !== 'web' && !typed,
    });
  }));
  run.start();
  return () => run.stop();
}

// The window opens on mount; its content plays once there is content to show.
export function useEntrance(ready: boolean): Progress {
  const reducedMotion = useReducedMotion();
  const ref = useRef<Progress | null>(null);
  ref.current ??= Object.fromEntries(stages.map((s) => [s, new Animated.Value(0)])) as Progress;
  const values = ref.current;
  useEffect(() => play(values, shell, reducedMotion), [reducedMotion, values]);
  useEffect(() => (ready ? play(values, content, reducedMotion) : undefined), [ready, reducedMotion, values]);
  return values;
}
