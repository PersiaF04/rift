import { useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { useSfx } from '../sound/useSfx.ts';
import { border, glow, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { panelTag } from '../ui/primitives.ts';
import { Text } from '../ui/Text.tsx';
import { createFeedback, type Feedback } from './feedback.ts';
import { nextWindowState } from './lifecycle.ts';
import { windowMotion, type Pose } from './motion.ts';

type Props = {
  visible: boolean;
  title: string;
  kicker?: string;
  children?: ReactNode;
  feedback?: Feedback;
  onDismissed?: () => void;
  // Off only where the window is a specimen among other content (the dev gallery).
  modal?: boolean;
};

const keys = ['opacity', 'translateY', 'scale'] as const;

export function SystemWindow({ visible, title, kicker, children, feedback, onDismissed, modal = true }: Props) {
  const reducedMotion = useReducedMotion();
  const { scheme, color } = useTheme();
  const { play, muted } = useSfx();
  const resolvedFeedback = useMemo(
    () => feedback ?? createFeedback({
      sound: { play: (cue) => { if (cue === 'window.enter') play('system-open'); } },
      muted,
    }),
    [feedback, play, muted],
  );
  const [state, dispatch] = useReducer(nextWindowState, 'hidden');
  const pose = useRef({ opacity: new Animated.Value(0), translateY: new Animated.Value(0), scale: new Animated.Value(1) }).current;

  useEffect(() => dispatch(visible ? 'show' : 'hide'), [visible]);

  useEffect(() => {
    if (state === 'hidden') return;
    const spec = windowMotion(state, reducedMotion);
    resolvedFeedback.onPhase(state);
    if (state === 'enter') AccessibilityInfo.announceForAccessibility(kicker ? `${kicker}. ${title}` : title);
    const to = (target: Pose) =>
      Animated.parallel(keys.map((k) => Animated.timing(pose[k], {
        toValue: target[k], duration: spec.duration, easing: Easing.bezier(...(spec.easing as [number, number, number, number])),
        useNativeDriver: Platform.OS !== 'web',
      })));
    keys.forEach((k) => pose[k].setValue(spec.from[k]));
    const run = spec.loop ? Animated.loop(Animated.sequence([to(spec.to), to(spec.from)])) : to(spec.to);
    run.start(({ finished }) => {
      if (!finished || spec.loop) return;
      dispatch('settled');
      if (state === 'dismiss') onDismissed?.();
    });
    return () => run.stop();
  }, [state, reducedMotion]);

  if (state === 'hidden') return null;
  const webGlow = Platform.OS === 'web' ? ({ boxShadow: `0 0 18px ${glow[scheme]}` } as object) : undefined;
  return (
    <Animated.View
      accessibilityViewIsModal={modal}
      accessibilityLiveRegion="polite"
      style={[
        styles.window,
        { backgroundColor: color.surface, borderColor: color.action },
        webGlow,
        { opacity: pose.opacity, transform: [{ translateY: pose.translateY }, { scale: pose.scale }] },
      ]}
    >
      {kicker ? <Text variant="caption" style={{ color: color.action }}>{panelTag(kicker)}</Text> : null}
      <Text variant="title">{title}</Text>
      {children ? <View style={styles.body}>{children}</View> : null}
    </Animated.View>
  );
}

// No fixed height: the window grows with Dynamic Type instead of clipping.
const styles = StyleSheet.create({
  window: { alignSelf: 'stretch', borderWidth: border.thin, borderRadius: radius.md, padding: space[4], gap: space[2] },
  body: { gap: space[3] },
});
