import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { useSfx } from '../sound/useSfx.ts';
import { rankColors, space } from '../theme/tokens.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { rollupStats } from './playback.ts';
import { rankUpSpec } from './specs.ts';

type Props = { fromRank: Rank; toRank: Rank; before: Record<string, number>; after: Record<string, number>; onContinue: () => void };

export function RankUpCeremony({ fromRank, toRank, before, after, onContinue }: Props) {
  const reducedMotion = useReducedMotion();
  const { play } = useSfx();
  useAnnounce(`Rank up. Promoted from Rank ${fromRank} to Rank ${toRank}`, { onMount: true });
  const [progress, setProgress] = useState(reducedMotion ? 1 : 0);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    play('rank-up');
    const spec = rankUpSpec(fromRank, toRank, reducedMotion);
    const reveal = spec.frames.find((f) => f.id === 'reveal') ?? spec.frames[0];
    opacity.setValue(reveal.from.opacity);
    scale.setValue(reveal.from.scale);
    const easing = Easing.bezier(...reveal.easing);
    const anim = Animated.parallel([
      Animated.timing(opacity, { toValue: reveal.to.opacity, duration: reveal.durationMs, easing, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(scale, { toValue: reveal.to.scale, duration: reveal.durationMs, easing, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    anim.start(() => { setProgress(1); play('stat-up'); });
    if (reducedMotion) { setProgress(1); play('stat-up'); }
    return () => anim.stop();
  }, [fromRank, toRank, reducedMotion, play]);

  const rows = rollupStats(before, after, progress, reducedMotion);
  return (
    <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={{ opacity, transform: [{ scale }] }}>
      <SystemPanel kicker="RANK UP" title={`Rank ${fromRank} cleared`} accent>
        <View style={styles.hero}>
          <RankMark rank={toRank} size="hero" />
          <Text variant="display" style={{ color: rankColors[toRank] }}>{`RANK ${toRank}`}</Text>
          <Text variant="caption" muted>{`Promoted from Rank ${fromRank} to Rank ${toRank}`}</Text>
        </View>
        <View style={styles.stats}>
          {rows.map((r) => <StatRow key={r.stat} name={`${r.stat[0].toUpperCase()}${r.stat.slice(1)}`} value={r.current} max={20} />)}
        </View>
        <PrimaryButton label="Continue" onPress={onContinue} />
      </SystemPanel>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space[2], paddingVertical: space[2] },
  stats: { gap: space[2] },
});
