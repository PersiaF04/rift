import { useEffect, useMemo, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { rankColors, space } from '../theme/tokens.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { rollupStats, type MomentFeedback } from './playback.ts';
import { rankUpSpec } from './specs.ts';
import { useMomentTimeline } from './useMomentTimeline.ts';

type Stats = Record<string, number>;
type Props = { fromRank: Rank; toRank: Rank; before: Stats; after: Stats; onContinue: () => void; feedback?: MomentFeedback };

export function RankUpCeremony({ fromRank, toRank, before, after, onContinue, feedback }: Props) {
  const reducedMotion = useReducedMotion();
  const { play } = useSfx();
  useAnnounce(`Rank up. Promoted from Rank ${fromRank} to Rank ${toRank}`, { onMount: true });
  const [progress, setProgress] = useState(reducedMotion ? 1 : 0);
  const spec = useMemo(() => rankUpSpec(fromRank, toRank, reducedMotion), [fromRank, toRank, reducedMotion]);
  const { frame, pose } = useMomentTimeline(spec, { feedback, onComplete: () => { setProgress(1); play('stat-up'); } });

  useEffect(() => {
    setProgress(reducedMotion ? 1 : 0);
    play('rank-up');
  }, [fromRank, toRank, reducedMotion, play]);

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

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space[2], paddingVertical: space[2] },
  stats: { gap: space[2] },
});
