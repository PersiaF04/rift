import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '../i18n/index.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from './Button.tsx';
import { describeRow, type RowStatus } from './row.ts';
import { Text } from './Text.tsx';

type Props = {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  trailingLabel?: string;
  status?: RowStatus;
  onPress?: () => void;
  onRetry?: () => void;
  hint?: string;
};

type RowView = ReturnType<typeof describeRow>;

function RowCopy({ view, borderColor }: { view: RowView; borderColor: string }) {
  return (
    <View
      accessible={!view.interactive}
      accessibilityRole={view.interactive ? undefined : view.role}
      accessibilityLabel={view.interactive ? undefined : view.label}
      style={styles.copy}
    >
      {view.statusText ? (
        <View style={[styles.status, { borderColor }]}>
          <Text variant="caption">{view.statusText}</Text>
        </View>
      ) : null}
      <Text variant="label">{view.title}</Text>
      {view.detail ? <Text variant="caption" muted>{view.detail}</Text> : null}
    </View>
  );
}

export function ListRow({ title, subtitle, trailing, trailingLabel, status = 'ready', onPress, onRetry, hint }: Props) {
  const { color } = useTheme();
  const view = describeRow({ title, subtitle, trailingLabel, status, interactive: Boolean(onPress) });
  const borderColor = status === 'error' ? color.danger : color.border;
  const frame = [styles.row, { backgroundColor: color.surface, borderColor, borderWidth: border[view.borderWeight] }];

  const body = (
    <View style={styles.main}>
      <RowCopy view={view} borderColor={borderColor} />
      {status === 'ready' && trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {status === 'error' && onRetry ? <Button variant="secondary" label={t('common.retry')} onPress={onRetry} /> : null}
    </View>
  );

  if (view.interactive && onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={view.label}
        accessibilityHint={hint}
        onPress={onPress}
        style={({ pressed }) => [...frame, { opacity: pressed ? 0.8 : 1 }]}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={frame}>{body}</View>;
}

const styles = StyleSheet.create({
  row: { alignSelf: 'stretch', minHeight: touchTarget, minWidth: touchTarget, borderRadius: radius.none, padding: space[3], justifyContent: 'center' },
  main: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' },
  copy: { flex: 1, gap: space[1], alignItems: 'flex-start' },
  trailing: { alignItems: 'flex-end', justifyContent: 'center' },
  status: { borderWidth: border.thin, paddingHorizontal: space[2], paddingVertical: space[1] },
});
