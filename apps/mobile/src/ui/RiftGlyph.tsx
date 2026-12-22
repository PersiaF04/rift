import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Surface } from '../api/types.ts';
import { glyphSurfaceTag, RIFT_GLYPH_HEIGHT, riftGlyphMotion } from '../flow/tutorialCard.ts';
import { t } from '../i18n/index.ts';
import { border, glow, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from './Text.tsx';

type Props = { surface?: Surface; active?: boolean };

// Original Manhwa System Rift viewport: reserved height (no layout shift) and reduced-motion static state.
export function RiftGlyph({ surface = 'desk', active = false }: Props) {
  const { scheme, color } = useTheme();
  const reducedMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const spec = riftGlyphMotion(reducedMotion);
    pulse.setValue(spec.maxOpacity);
    scale.setValue(1);
    if (!spec.loop) return;
    const native = Platform.OS !== 'web';
    const easing = Easing.inOut(Easing.ease);
    const step = (op: number, sc: number) => Animated.parallel([
      Animated.timing(pulse, { toValue: op, duration: spec.duration, easing, useNativeDriver: native }),
      Animated.timing(scale, { toValue: sc, duration: spec.duration, easing, useNativeDriver: native }),
    ]);
    const loop = Animated.loop(Animated.sequence([step(spec.minOpacity, spec.minScale), step(spec.maxOpacity, spec.maxScale)]));
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, pulse, scale]);

  const tag = glyphSurfaceTag(surface, active);
  const edge = active ? color.action : color.border;
  const seamGlow = Platform.OS === 'web'
    ? ({ boxShadow: `0 0 ${space[6]}px ${glow[scheme]}, 0 0 ${space[2]}px ${glow[scheme]}` } as object)
    : { shadowColor: color.action, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: space[3] };

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('tutorial.glyphLabel', { surface })}
      style={[styles.stage, { backgroundColor: color.ground, borderColor: edge }]}>
      <View style={[styles.corner, styles.tl, { borderColor: color.action }]} />
      <View style={[styles.corner, styles.tr, { borderColor: color.action }]} />
      <View style={[styles.corner, styles.bl, { borderColor: color.action }]} />
      <View style={[styles.corner, styles.br, { borderColor: color.action }]} />
      <View style={[styles.horizon, { backgroundColor: color.border }]} />
      <Text variant="label" style={{ color: color.action }}>{t(tag.key, { surface: tag.surface })}</Text>
      <View style={styles.center}>
        <Animated.View style={[styles.outerDiamond, { borderColor: edge, opacity: pulse, transform: [{ rotate: '45deg' }, { scale }] }]} />
        <Animated.View style={[styles.innerDiamond, { borderColor: color.action, opacity: pulse, transform: [{ rotate: '45deg' }, { scale }] }]} />
        <Animated.View style={[styles.seam, { backgroundColor: color.action, opacity: pulse, transform: [{ scaleY: scale }] }, seamGlow]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { height: RIFT_GLYPH_HEIGHT, alignSelf: 'stretch', borderWidth: border.thin, borderRadius: radius.md, overflow: 'hidden', paddingHorizontal: space[6], paddingVertical: space[3] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  horizon: { position: 'absolute', left: 0, right: 0, top: '55%', height: border.thin, opacity: 0.35 },
  outerDiamond: { position: 'absolute', width: 76, height: 76, borderWidth: border.thin, borderRadius: radius.none },
  innerDiamond: { position: 'absolute', width: 46, height: 46, borderWidth: border.thick, borderRadius: radius.none },
  seam: { width: 4, height: 84, borderRadius: radius.none },
  corner: { position: 'absolute', width: space[3], height: space[3] },
  tl: { top: space[2], left: space[2], borderTopWidth: border.thick, borderLeftWidth: border.thick },
  tr: { top: space[2], right: space[2], borderTopWidth: border.thick, borderRightWidth: border.thick },
  bl: { bottom: space[2], left: space[2], borderBottomWidth: border.thick, borderLeftWidth: border.thick },
  br: { bottom: space[2], right: space[2], borderBottomWidth: border.thick, borderRightWidth: border.thick },
});
