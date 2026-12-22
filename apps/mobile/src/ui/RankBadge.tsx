import { StyleSheet, View } from 'react-native';

import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { rankTier } from './meters.ts';
import { Text } from './Text.tsx';

export function RankBadge({ rank }: { rank: Rank }) {
  const { color } = useTheme();
  const tier = rankTier(rank);
  const filled = tier === 'filled';
  return (
    <View accessible accessibilityLabel={t('load.rank', { rank })}
      style={[styles.badge, {
        borderColor: filled ? color.action : color.border,
        borderWidth: tier === 'plain' ? border.thin : border.thick,
        backgroundColor: filled ? color.action : color.surface,
      }]}>
      <Text variant="title" accessibilityRole="text" style={{ color: filled ? color.onAction : color.text }}>{rank}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', padding: space[1], borderRadius: radius.none },
});
