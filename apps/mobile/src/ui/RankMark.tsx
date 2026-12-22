import { Platform, StyleSheet, View } from 'react-native';
import type { Rank } from '../api/types.ts';
import { border, glow, radius, rankMarkSize, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { rankMarkSpec, type RankMarkSize } from './primitives.ts';
import { Text } from './Text.tsx';
type Props = { rank: Rank; size?: RankMarkSize; glowing?: boolean };
export function RankMark({ rank, size = 'md', glowing = false }: Props) {
  const { scheme, color } = useTheme();
  const spec = rankMarkSpec(rank);
  const box = rankMarkSize[size];
  const aura = glowing
    ? Platform.OS === 'web'
      ? ({ boxShadow: `0 0 ${space[8]}px ${glow[scheme]}, 0 0 ${space[3]}px ${glow[scheme]}, inset 0 0 ${space[4]}px ${glow[scheme]}` } as object)
      : { shadowColor: color.action, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: space[4], elevation: space[2] }
    : undefined;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spec.label}
      style={[styles.outer, { minWidth: box, minHeight: box, backgroundColor: color.surface, borderColor: glowing ? color.action : spec.accent, borderWidth: glowing ? border.thick : spec.borderWidth }, aura]}>
      <View style={[styles.inner, (spec.doubleFrame || glowing) && { borderColor: spec.accent, borderWidth: border.thin }]}>
        <Text variant={size === 'hero' ? 'display' : 'title'} style={{ color: spec.accent }}>{spec.rank}</Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  outer: { borderRadius: radius.sm, padding: space[1], alignItems: 'center', justifyContent: 'center' },
  inner: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: radius.none },
});
