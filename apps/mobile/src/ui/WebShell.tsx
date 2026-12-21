import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { border, glow } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { WEB_SHELL_MAX_WIDTH, webShellFrame } from './webShellLayout.ts';

export function WebShell({ children }: { children: ReactNode }) {
  const { scheme, color } = useTheme();
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.backgroundColor = color.ground;
    document.body.style.backgroundColor = color.ground;
  }, [color.ground]);

  if (Platform.OS !== 'web') return <>{children}</>;
  const { framed } = webShellFrame(width);
  const frameStyle = framed
    ? { borderLeftWidth: border.thin, borderRightWidth: border.thin, borderColor: color.border, boxShadow: `0 0 36px ${glow[scheme]}` }
    : undefined;
  return (
    <View style={[styles.field, { backgroundColor: color.ground }]}>
      <View style={[styles.column, { backgroundColor: color.ground }, frameStyle as object]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, width: '100%', alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: WEB_SHELL_MAX_WIDTH, overflow: 'hidden' },
});
