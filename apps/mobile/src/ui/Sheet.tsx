import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { t } from '../i18n/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState, StateCopy } from '../states/screenState.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from './Button.tsx';
import { sheetMotion } from './overlayMotion.ts';
import { Text } from './Text.tsx';

export const defaultSheetCopy: StateCopy = {
  empty: { title: 'Nothing in this sheet yet', body: 'Details appear here once available.' },
  loading: 'Loading details',
  error: { title: "Couldn't load details", body: 'Try again in a moment.', action: 'Try again' },
  offline: { title: 'Offline', body: 'Reconnect to load these details.' },
};

type Props = {
  visible: boolean;
  title: string;
  kicker?: string;
  onClose?: () => void;
  onDismissed?: () => void;
  state?: Exclude<ScreenState<unknown>, { kind: 'ready' }>;
  stateCopy?: StateCopy;
  onStateAction?: () => void;
  children?: ReactNode;
  modal?: boolean;
};

export function Sheet({ visible, title, kicker, onClose, onDismissed, state, stateCopy = defaultSheetCopy, onStateAction, children, modal = true }: Props) {
  const reducedMotion = useReducedMotion();
  const { color } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    const phase = visible ? 'enter' : 'dismiss';
    const spec = sheetMotion(phase, reducedMotion);
    if (phase === 'enter') AccessibilityInfo.announceForAccessibility(kicker ? `${kicker}. ${title}` : title);
    opacity.setValue(spec.from.opacity);
    translateY.setValue(spec.from.translateY);
    const easing = Easing.bezier(...(spec.easing as [number, number, number, number]));
    const useNativeDriver = Platform.OS !== 'web';
    const run = Animated.parallel([
      Animated.timing(opacity, { toValue: spec.to.opacity, duration: spec.duration, easing, useNativeDriver }),
      Animated.timing(translateY, { toValue: spec.to.translateY, duration: spec.duration, easing, useNativeDriver }),
    ]);
    run.start(({ finished }) => {
      if (!finished || visible) return;
      setMounted(false);
      onDismissed?.();
    });
    return () => run.stop();
  }, [mounted, visible, reducedMotion]);

  if (!mounted) return null;
  return (
    <Animated.View
      accessibilityViewIsModal={modal}
      accessibilityLiveRegion="polite"
      style={[
        styles.sheet,
        { backgroundColor: color.surface, borderColor: color.border },
        { opacity, transform: [{ translateY }] },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.heading}>
          {kicker ? <Text variant="caption" muted>{kicker}</Text> : null}
          <Text variant="title">{title}</Text>
        </View>
        {onClose ? <Button variant="secondary" label={t('common.close')} onPress={onClose} /> : null}
      </View>
      {state ? (
        <StateView state={state} copy={stateCopy} onAction={onStateAction} />
      ) : children ? (
        <View style={styles.body}>{children}</View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { alignSelf: 'stretch', borderWidth: border.thin, borderTopWidth: border.thick, borderRadius: radius.none, padding: space[4], gap: space[3] },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' },
  heading: { flex: 1, gap: space[1] },
  body: { gap: space[3] },
});
