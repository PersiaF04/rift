import { StyleSheet, View } from 'react-native';

import { t } from '../i18n/index.ts';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { statMeter } from './meters.ts';
import { Text } from './Text.tsx';

type Props = { name: string; value?: number; max: number; status?: 'loading' | 'error' };

export function StatBar({ name, value, max, status }: Props) {
  const { color } = useTheme();
  const meter = statMeter(name, value, max);
  const label = status === 'loading' ? t('stat.loading', { name }) : status === 'error' ? t('stat.error', { name }) : meter.label;
  return (
    <View accessible accessibilityLabel={label} style={styles.root}>
      <Text variant="label">{label}</Text>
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
  track: { flexDirection: 'row', height: space[2], borderWidth: border.thin },
});
