import { StyleSheet, View } from 'react-native';
import type { Rank } from '../api/types.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { rankMarkSpec, type RankMarkSize } from './primitives.ts';
import { Text } from './Text.tsx';
type Props = { rank: Rank; size?: RankMarkSize };
const dims: Record<RankMarkSize, number> = { sm: touchTarget, md: 56, hero: 80 };
export function RankMark({ rank, size = 'md' }: Props) {
  const { color } = useTheme();
  const spec = rankMarkSpec(rank);
  const box = dims[size];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spec.label}
      style={[styles.outer, { width: box, height: box, backgroundColor: color.surface, borderColor: spec.accent, borderWidth: spec.borderWidth }]}>
      <View style={[styles.inner, spec.doubleFrame && { borderColor: spec.accent, borderWidth: border.thin }]}>
        <Text variant={size === 'hero' ? 'display' : 'title'} style={{ color: spec.accent }}>{spec.rank}</Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  outer: { borderRadius: radius.sm, padding: space[1], alignItems: 'center', justifyContent: 'center' },
  inner: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: radius.none },
});
