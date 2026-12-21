import { useEffect, useReducer, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { createDiffFeedback, diffMotion, nextDiffPhase, type DiffFeedback, type DiffPose } from './sequence.ts';

export type DiffFrame = { id: string; label: string; capturedAt?: string };
type Props = { before?: DiffFrame | null; after?: DiffFrame | null; feedback?: DiffFeedback; onSettled?: () => void };

const defaultFeedback = createDiffFeedback();
const keys: readonly (keyof DiffPose)[] = ['reveal', 'afterOpacity', 'scale', 'stampOpacity'];

export function RealityDiff({ before, after, feedback = defaultFeedback, onSettled }: Props) {
  const reducedMotion = useReducedMotion();
  const { color } = useTheme();
  const [phase, dispatch] = useReducer(nextDiffPhase, 'before');
  const announcedSeal = useRef(false);
  const pose = useRef<Record<keyof DiffPose, Animated.Value>>({
    reveal: new Animated.Value(0), afterOpacity: new Animated.Value(0),
    scale: new Animated.Value(1), stampOpacity: new Animated.Value(0),
  }).current;

  const ready = Boolean(before && after);
  useEffect(() => {
    if (!ready) return;
    const spec = diffMotion(phase, reducedMotion);
    feedback.onPhase(phase);
    if (phase === 'before') { announcedSeal.current = false; AccessibilityInfo.announceForAccessibility(spec.caption); }
    else if (phase === 'seal' || (phase === 'settled' && !announcedSeal.current)) { announcedSeal.current = true; AccessibilityInfo.announceForAccessibility(spec.caption); }
    keys.forEach((k) => pose[k].setValue(spec.from[k]));
    if (phase === 'settled') { onSettled?.(); return; }
    const easing = Easing.bezier(...(spec.easing as [number, number, number, number]));
    const run = Animated.parallel(
      keys.map((k) => Animated.timing(pose[k], { toValue: spec.to[k], duration: spec.duration, easing, useNativeDriver: false })),
    );
    run.start(({ finished }) => { if (finished) dispatch('advance'); });
    return () => run.stop();
  }, [phase, reducedMotion, before?.id, after?.id]);

  if (!before || !after) {
    return (
      <View style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
        <Text variant="label">Reality Diff unavailable</Text>
        <Text variant="caption" muted>Capture both before and after frames to compare.</Text>
      </View>
    );
  }

  const spec = diffMotion(phase, reducedMotion);
  const width = pose.reveal.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return (
    <Animated.View style={[styles.card, { backgroundColor: color.surface, borderColor: color.border, transform: [{ scale: pose.scale }] }]}>
      <Text variant="caption" muted accessibilityLiveRegion="polite">{spec.caption}</Text>
      <View style={[styles.stage, { backgroundColor: color.ground, borderColor: color.border }]}>
        <View style={styles.pane}><Text variant="caption" muted>Before</Text><Text variant="body">{before.label}</Text></View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.afterPane, { width, opacity: pose.afterOpacity, backgroundColor: color.surface, borderColor: color.border }]}>
          <Text variant="caption" muted>After</Text>
          <Text variant="body">{after.label}</Text>
        </Animated.View>
      </View>
      <Animated.View style={{ opacity: pose.stampOpacity }}><Text variant="label">Rift sealed</Text></Animated.View>
      <Button variant="secondary" label={phase === 'settled' ? 'Replay diff' : 'Skip to after'} onPress={() => dispatch(phase === 'settled' ? 'play' : 'skip')} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', borderWidth: border.thick, borderRadius: radius.none, padding: space[4], gap: space[3] },
  stage: { borderWidth: border.thin, minHeight: space[12] * 2, overflow: 'hidden', position: 'relative', justifyContent: 'center' },
  pane: { padding: space[3], gap: space[1] },
  afterPane: { borderRightWidth: border.thick, padding: space[3], gap: space[1], justifyContent: 'center', overflow: 'hidden' },
});
