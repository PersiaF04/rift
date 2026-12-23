import { StyleSheet, View } from 'react-native';
import { space } from '../theme/tokens.ts';
import { StatBar } from './StatBar.tsx';
import { Text } from './Text.tsx';
type Props = { name: string; value?: number; max: number; status?: 'loading' | 'error'; accessibilityLabel?: string };
export function StatRow({ name, value, max, status, accessibilityLabel }: Props) {
  const readout = status === 'loading' ? '…' : status === 'error' ? '!' : value === undefined ? '—' : `${value}/${max}`;
  return (
    <View accessible={Boolean(accessibilityLabel)} accessibilityLabel={accessibilityLabel} style={styles.root}>
      <View style={styles.head}>
        <Text variant="label">{name}</Text>
        <Text variant="caption" muted style={styles.num}>{readout}</Text>
      </View>
      <StatBar name={name} value={value} max={max} status={status} compact />
    </View>
  );
}
const styles = StyleSheet.create({
  root: { gap: space[1], alignSelf: 'stretch' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  num: { fontVariant: ['tabular-nums'] },
});
