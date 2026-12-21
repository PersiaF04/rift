import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank, Surface } from '../api/types.ts';
import { useSfx } from '../sound/useSfx.ts';
import { space } from '../theme/tokens.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { riftOpeningSpec } from './specs.ts';

type Props = { surface?: Surface; rank?: Rank; title: string; details: string[]; actionLabel: string; onAccept: () => void };

// Short reveal using opacity/transform only — zero layout shift during motion.
export function RiftOpenAlert({ surface = 'desk', rank = 'E', title, details, actionLabel, onAccept }: Props) {
  const reducedMotion = useReducedMotion();
  const { play } = useSfx();
  useAnnounce(`Rift opened. ${title}`, { onMount: true });
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    play('rift-open');
    const { frames } = riftOpeningSpec(surface, reducedMotion);
    const last = frames[frames.length - 1];
    opacity.setValue(last.from.opacity);
    translateY.setValue(last.from.translateY);
    scale.setValue(last.from.scale);
    const easing = Easing.bezier(...last.easing);
    const anim = Animated.parallel([
      Animated.timing(opacity, { toValue: last.to.opacity, duration: last.durationMs, easing, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(translateY, { toValue: last.to.translateY, duration: last.durationMs, easing, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(scale, { toValue: last.to.scale, duration: last.durationMs, easing, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [surface, reducedMotion]);

  return (
    <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={{ opacity, transform: [{ translateY }, { scale }] }}>
      <SystemPanel kicker="RIFT OPENED" title="You have been assigned" accent>
        <View style={styles.row}>
          <RankMark rank={rank} size="md" />
          <View style={styles.head}>
            <Text variant="display">{title}</Text>
            <Text variant="caption" muted>{`Surface locked: ${surface}`}</Text>
          </View>
        </View>
        {details.map((line) => <Text key={line} muted>{line}</Text>)}
        <PrimaryButton label={actionLabel} sfx="quest-accepted" onPress={onAccept} />
      </SystemPanel>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  head: { flex: 1, gap: space[1] },
});
