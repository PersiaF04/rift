import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Verdict } from '../api/types.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from '../ui/Text.tsx';
import { sealMotion, triggerSealFeedback, type SealFeedback } from './seal.ts';

type Props = { status: Verdict['status']; feedback?: SealFeedback };
const keys = ['opacity', 'scale', 'translateY'] as const;

export function SealStamp({ status, feedback }: Props) {
  const reducedMotion = useReducedMotion();
  const { color } = useTheme();
  const spec = sealMotion(status, reducedMotion);
  const pose = useRef({ opacity: new Animated.Value(0), scale: new Animated.Value(1), translateY: new Animated.Value(0) }).current;

  useEffect(() => {
    if (!spec) return;
    triggerSealFeedback(feedback);
    AccessibilityInfo.announceForAccessibility(spec.label);
    keys.forEach((k) => pose[k].setValue(spec.from[k]));
    const run = Animated.parallel(keys.map((k) => Animated.timing(pose[k], {
      toValue: spec.to[k], duration: spec.duration,
      easing: Easing.bezier(...(spec.easing as [number, number, number, number])),
      useNativeDriver: Platform.OS !== 'web',
    })));
    run.start();
    return () => run.stop();
  }, [status, reducedMotion]);

  if (!spec) return null;
  return (
    <Animated.View
      accessible accessibilityRole="text" accessibilityLabel={spec.label} accessibilityLiveRegion="polite"
      style={[styles.stamp, { backgroundColor: color.surface, borderColor: color.border },
        { opacity: pose.opacity, transform: [{ translateY: pose.translateY }, { scale: pose.scale }] }]}
    >
      <Text variant="label">{spec.label}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: { alignSelf: 'flex-start', borderWidth: border.thick, borderRadius: radius.none, paddingVertical: space[2], paddingHorizontal: space[3] },
});
