import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { t } from '../i18n/index.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from './Button.tsx';
import { toastMotion } from './overlayMotion.ts';
import { describeToast, type ToastTone } from './toast.ts';
import { Text } from './Text.tsx';

type Props = {
  visible: boolean;
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  onDismissed?: () => void;
};

export function Toast({ visible, message, tone = 'info', actionLabel, onAction, onDismiss, onDismissed }: Props) {
  const reducedMotion = useReducedMotion();
  const { color } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const view = describeToast(message, tone);

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    const phase = visible ? 'enter' : 'dismiss';
    const spec = toastMotion(phase, reducedMotion);
    if (phase === 'enter') AccessibilityInfo.announceForAccessibility(view.announcement);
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
  }, [mounted, visible, reducedMotion, view.announcement]);

  if (!mounted) return null;
  const borderColor = tone === 'error' ? color.danger : color.border;
  return (
    <Animated.View
      accessibilityLiveRegion={view.liveRegion}
      style={[
        styles.toast,
        { backgroundColor: color.surface, borderColor, borderWidth: border[view.borderWeight] },
        { opacity, transform: [{ translateY }] },
      ]}
    >
      <View accessible accessibilityRole={view.role} accessibilityLabel={view.announcement} style={styles.copy}>
        <View style={[styles.badge, { borderColor }]}><Text variant="caption">{view.badge}</Text></View>
        <Text variant="body">{message}</Text>
      </View>
      <View style={styles.actions}>
        {actionLabel && onAction ? <Button variant="secondary" label={actionLabel} onPress={onAction} /> : null}
        {onDismiss ? <Button variant="secondary" label={t('common.dismiss')} onPress={onDismiss} /> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { alignSelf: 'stretch', borderRadius: radius.none, padding: space[3], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' },
  copy: { flex: 1, gap: space[1], alignItems: 'flex-start' },
  badge: { borderWidth: border.thin, paddingHorizontal: space[2], paddingVertical: space[1] },
  actions: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
});
