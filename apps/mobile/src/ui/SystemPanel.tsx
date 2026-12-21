import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { border, glow, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { panelTag } from './primitives.ts';
import { Text } from './Text.tsx';
type Props = { title?: string; kicker?: string; accent?: boolean; children: ReactNode };
export function SystemPanel({ title, kicker, accent = false, children }: Props) {
  const { scheme, color } = useTheme();
  const tag = panelTag(kicker);
  const edge = accent ? color.action : color.border;
  const webGlow = Platform.OS === 'web' ? ({ boxShadow: `0 0 18px ${glow[scheme]}` } as object) : undefined;
  return (
    <View style={[styles.panel, { backgroundColor: color.surface, borderColor: edge }, webGlow]}>
      {tag || title ? (
        <View style={[styles.bar, { borderBottomColor: edge }]}>
          <View style={[styles.tick, { backgroundColor: color.action }]} />
          <View style={styles.barText}>
            {tag ? <Text variant="caption" style={{ color: color.action }}>{tag}</Text> : null}
            {title ? <Text variant="label">{title}</Text> : null}
          </View>
        </View>
      ) : null}
      <View style={styles.body}>{children}</View>
    </View>
  );
}
const styles = StyleSheet.create({
  panel: { alignSelf: 'stretch', borderWidth: border.thin, borderRadius: radius.md, overflow: 'hidden' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[3], paddingVertical: space[2], borderBottomWidth: border.thin },
  tick: { width: 3, alignSelf: 'stretch' },
  barText: { flex: 1, gap: 2 },
  body: { padding: space[4], gap: space[3] },
});
