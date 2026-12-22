import { useEffect, useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank, Surface } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { space } from '../theme/tokens.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import type { MomentFeedback } from './playback.ts';
import { riftOpeningSpec } from './specs.ts';
import { useMomentTimeline } from './useMomentTimeline.ts';

type Props = { surface?: Surface; rank?: Rank; title: string; details: string[]; actionLabel: string; onAccept: () => void; feedback?: MomentFeedback };

// Short reveal using opacity/transform only — zero layout shift during motion.
export function RiftOpenAlert({ surface = 'desk', rank = 'E', title, details, actionLabel, onAccept, feedback }: Props) {
  const reducedMotion = useReducedMotion();
  const { play } = useSfx();
  useAnnounce(`Rift opened. ${title}`, { onMount: true });
  const spec = useMemo(() => riftOpeningSpec(surface, reducedMotion), [surface, reducedMotion]);
  const { frame, pose } = useMomentTimeline(spec, { feedback });

  useEffect(() => { play('rift-open'); }, [surface, reducedMotion, play]);

  return (
    <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite" style={pose}>
      <SystemPanel kicker={t('moment.riftOpenedKicker')} title={t('tutorial.1.kicker')} accent>
        <View style={styles.row}>
          <RankMark rank={rank} size="md" />
          <View style={styles.head}>
            <Text variant="display">{title}</Text>
            <Text variant="caption" muted>{frame.caption}</Text>
          </View>
        </View>
        {details.map((line) => <Text key={line} muted>{line}</Text>)}
        <PrimaryButton label={actionLabel} sfx="quest-accepted" onPress={onAccept} />
      </SystemPanel>
    </Animated.View>
  );
}

export { RiftOpenAlert as RiftOpening };

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  head: { flex: 1, gap: space[1] },
});
