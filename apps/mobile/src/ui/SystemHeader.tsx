import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n/index.ts';
import { border, glow, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { headerSpec } from './systemHeader.ts';
import { Text } from './Text.tsx';

type Props = {
  routeName: string;
  title?: string;
  canGoBack: boolean;
  onBack: () => void;
};

// Single in-world System-window header replacing React Navigation's stock header everywhere.
export function SystemHeader({ routeName, title, canGoBack, onBack }: Props) {
  const { scheme, color } = useTheme();
  const insets = useSafeAreaInsets();
  const spec = headerSpec({ routeName, title, canGoBack, insets });
  const webGlow = Platform.OS === 'web' ? ({ boxShadow: `0 1px 12px ${glow[scheme]}` } as object) : undefined;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: color.surface,
          borderBottomColor: color.border,
          paddingTop: spec.paddingTop,
          paddingLeft: spec.paddingLeft,
          paddingRight: spec.paddingRight,
        },
        webGlow,
      ]}
    >
      <View style={styles.row}>
        {spec.showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('header.back')}
            onPress={onBack}
            style={({ pressed }) => [
              styles.back,
              {
                backgroundColor: color.ground,
                borderColor: pressed ? color.action : color.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text variant="title" style={{ color: color.action }}>{t('header.backSymbol')}</Text>
          </Pressable>
        ) : null}
        <View style={[styles.tick, { backgroundColor: color.action }]} />
        <View style={styles.titleWrap}>
          <Text variant="title">{spec.title}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: border.thin, paddingBottom: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: touchTarget },
  back: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    borderWidth: border.thin,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: { width: 3, height: space[6] },
  titleWrap: { flex: 1 },
});
