import { StyleSheet, View } from 'react-native';

import { t } from '../i18n/index.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { statMeter } from './meters.ts';
import { Text } from './Text.tsx';

type Props = { name: string; value?: number; max: number; status?: 'loading' | 'error'; compact?: boolean; accessibilityLabel?: string };

export function StatBar({ name, value, max, status, compact = false, accessibilityLabel }: Props) {
  const { color } = useTheme();
  const meter = statMeter(name, value, max);
  const label = status === 'loading' ? t('stat.loading', { name }) : status === 'error' ? t('stat.error', { name }) : meter.label;
  return (
    <View accessible accessibilityLabel={accessibilityLabel ?? label} style={styles.root}>
      {compact ? null : <Text variant="label">{label}</Text>}
      {meter.fraction !== null && !status ? (
        <View style={[styles.track, { borderColor: color.border }]}>
          <View style={{ flex: meter.fraction, backgroundColor: color.action }} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[1], alignSelf: 'stretch' },
  track: { flexDirection: 'row', height: space[2], borderWidth: border.thin, borderRadius: radius.sm, overflow: 'hidden' },
});
