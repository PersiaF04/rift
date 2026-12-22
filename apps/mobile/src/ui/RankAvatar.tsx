import { StyleSheet, View } from 'react-native';

import type { Rank } from '../api/types.ts';
import { rankAvatarSpec } from '../profile/profile.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from './Text.tsx';

export function RankAvatar({ rank }: { rank: Rank }) {
  const spec = rankAvatarSpec(rank, useTheme().scheme);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spec.label}
      style={[styles.outer, { backgroundColor: spec.bg, borderColor: spec.borderColor, borderWidth: spec.borderWidth }]}>
      <View style={[styles.inner, spec.doubleFrame && { borderColor: spec.fg, borderWidth: border.thin }]}>
        <Text variant="display" style={{ color: spec.fg }}>{spec.rank}</Text>
        <View style={styles.pips}>{Array.from({ length: spec.pips }, (_, i) => <View key={i} style={[styles.pip, { backgroundColor: spec.fg }]} />)}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { minWidth: 72, minHeight: 72, padding: space[1], borderRadius: radius.none },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[1] },
  pips: { flexDirection: 'row', gap: 2 },
  pip: { width: 6, height: 4 },
});
