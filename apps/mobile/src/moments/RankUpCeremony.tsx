import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { rankColors, space } from '../theme/tokens.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { rollupProgress, rollupStats, type MomentFeedback } from './playback.ts';
import { rankUpSpec, type Keyframe } from './specs.ts';
import { useMomentFeedback } from './useMomentFeedback.ts';
import { useMomentTimeline } from './useMomentTimeline.ts';

type Stats = Record<string, number>;
type Props = { fromRank: Rank; toRank: Rank; before: Stats; after: Stats; onContinue: () => void; feedback?: MomentFeedback };

export function RankUpCeremony({ fromRank, toRank, before, after, onContinue, feedback }: Props) {
  const reducedMotion = useReducedMotion();
  const native = useMomentFeedback();
  useAnnounce(`Rank up. Promoted from Rank ${fromRank} to Rank ${toRank}`, { onMount: true });
  const spec = useMemo(() => rankUpSpec(fromRank, toRank, reducedMotion), [fromRank, toRank, reducedMotion]);
  const { frame, pose } = useMomentTimeline(spec, { feedback: feedback ?? native });
  const fraction = useRollupFraction(frame.id === 'rollup' ? frame : null);
  const progress = rollupProgress(spec, frame.id, fraction);

  const rows = rollupStats(before, after, progress, reducedMotion);
  return (
    <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite" style={pose}>
      <SystemPanel kicker={t('moment.rankUpKicker')} title={t('moment.rankCleared', { rank: fromRank })} accent>
        <View style={styles.hero}>
          <RankMark rank={toRank} size="hero" />
          <Text variant="display" style={{ color: rankColors[toRank] }}>{frame.impactText ?? `RANK ${toRank}`}</Text>
          <Text variant="caption" muted>{frame.caption}</Text>
        </View>
        <View style={styles.stats}>
          {rows.map((r) => <StatRow key={r.stat} name={`${r.stat[0].toUpperCase()}${r.stat.slice(1)}`} value={r.current} max={20} />)}
        </View>
        <PrimaryButton label={t('route.RankUp.primary')} onPress={onContinue} />
      </SystemPanel>
    </Animated.View>
  );
}

// Drives the stat count-up across the rollup frame's own duration and easing (JS driver: it feeds text, not transforms).
function useRollupFraction(rollup: Keyframe | null): number {
  const [fraction, setFraction] = useState(0);
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!rollup) return;
    value.setValue(0);
    const id = value.addListener(({ value: v }) => setFraction(v));
    const run = Animated.timing(value, { toValue: 1, duration: rollup.durationMs, easing: Easing.bezier(...rollup.easing), useNativeDriver: false });
    run.start();
    return () => { run.stop(); value.removeListener(id); };
  }, [rollup, value]);
  return fraction;
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space[2], paddingVertical: space[2] },
  stats: { gap: space[2] },
});
