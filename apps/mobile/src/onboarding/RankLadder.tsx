import { Animated, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { border, glow, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { RankMark } from '../ui/RankMark.tsx';
import { Text } from '../ui/Text.tsx';
import { rungs } from './ladder.ts';

const step = 6;

// A staircase from E (bottom left) to S (top right) with the current rank lit. Rungs appear from the bottom up.
export function RankLadder({ current, progress }: { current: Rank; progress: Animated.Value }) {
  const { scheme, color } = useTheme();
  const reducedMotion = useReducedMotion();
  return (
    <View style={styles.ladder}>
      {rungs(current).map((r) => (
        <Animated.View key={r.rank} style={[styles.rung, {
          marginLeft: `${r.climb * step}%`,
          borderColor: r.current ? color.action : color.border,
          backgroundColor: r.current ? glow[scheme] : 'transparent',
          opacity: reducedMotion ? 1 : progress.interpolate({ inputRange: r.lights, outputRange: [0, 1], extrapolate: 'clamp' }),
        }]}>
          <RankMark rank={r.rank} size="sm" glowing={r.current} />
          <Text variant="label" muted={!r.current} style={styles.num}>
            {r.current ? t('ladder.current') : t('ladder.from', { xp: r.xp })}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  ladder: { flexGrow: 1, justifyContent: 'space-evenly', gap: space[2] },
  rung: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingRight: space[3], borderBottomWidth: border.thin, borderRadius: radius.sm },
  num: { fontVariant: ['tabular-nums'] },
});
