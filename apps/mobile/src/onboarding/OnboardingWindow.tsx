import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '../i18n/index.ts';
import { border, glow, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from '../ui/Text.tsx';

type Props = { step?: { n: number; m: number; label: string }; onBack?: () => void; children: ReactNode };

function Frame() {
  const { scheme, color } = useTheme();
  const aura = { boxShadow: `0 0 ${space[6]}px ${glow[scheme]}, inset 0 0 ${space[12]}px ${glow[scheme]}` };
  return (
    <View style={[StyleSheet.absoluteFill, styles.passive]}>
      <View style={[StyleSheet.absoluteFill, styles.frame, aura, { backgroundColor: color.surface, borderColor: color.border }]} />
      {[styles.topLeft, styles.topRight, styles.bottomLeft, styles.bottomRight].map((corner, i) => (
        <View key={i} style={[styles.corner, corner, { borderColor: color.action }]} />
      ))}
    </View>
  );
}

// Full-height System window: the frame, a title bar with the step, and whatever the step shows.
export function OnboardingWindow({ step, onBack, children }: Props) {
  const { color } = useTheme();
  return (
    <View style={styles.window}>
      <Frame />
      <View style={styles.bar}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('header.back')} onPress={onBack} style={styles.back}>
            <Text variant="label">{t('header.back')}</Text>
          </Pressable>
        ) : <Text variant="label" style={{ color: color.action }}>{t('welcome.system')}</Text>}
        {step ? <Text variant="label" muted>{step.label}</Text> : null}
      </View>
      {step ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={step.label}
          accessibilityValue={{ min: 1, max: step.m, now: step.n }} style={styles.track}>
          {Array.from({ length: step.m }, (_, i) => (
            <View key={i} style={[styles.segment, {
              backgroundColor: i < step.n ? color.action : 'transparent',
              borderColor: i < step.n ? color.action : color.border,
            }]} />
          ))}
        </View>
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  passive: { pointerEvents: 'none' },
  window: { flexGrow: 1, alignSelf: 'stretch' },
  frame: { borderWidth: border.thin, borderRadius: radius.md },
  corner: { position: 'absolute', width: space[6], height: space[6] },
  topLeft: { top: 0, left: 0, borderTopWidth: border.thick, borderLeftWidth: border.thick, borderTopLeftRadius: radius.md },
  topRight: { top: 0, right: 0, borderTopWidth: border.thick, borderRightWidth: border.thick, borderTopRightRadius: radius.md },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: border.thick, borderLeftWidth: border.thick, borderBottomLeftRadius: radius.md },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: border.thick, borderRightWidth: border.thick, borderBottomRightRadius: radius.md },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: touchTarget, paddingHorizontal: space[4], paddingTop: space[1] },
  back: { minHeight: touchTarget, minWidth: touchTarget, justifyContent: 'center' },
  track: { flexDirection: 'row', gap: space[2], paddingHorizontal: space[4] },
  segment: { flex: 1, height: space[1], borderWidth: border.thin, borderRadius: radius.sm },
  content: { flexGrow: 1, padding: space[4], paddingTop: space[6], gap: space[4] },
});
