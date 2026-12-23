import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { border, glow } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { WEB_SHELL_ID, WEB_SHELL_MAX_WIDTH, webBodyScrollCss, webShellFrame } from './webShellLayout.ts';

const BODY_SCROLL_STYLE_ID = 'rift-body-scroll';

export function WebShell({ children }: { children: ReactNode }) {
  const { scheme, color } = useTheme();
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.backgroundColor = color.ground;
    document.body.style.backgroundColor = color.ground;
    if (!document.getElementById(BODY_SCROLL_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = BODY_SCROLL_STYLE_ID;
      style.textContent = webBodyScrollCss();
      document.head.appendChild(style);
    }
  }, [color.ground]);

  if (Platform.OS !== 'web') return <>{children}</>;
  const { framed } = webShellFrame(width);
  const frameStyle = framed
    ? { borderLeftWidth: border.thin, borderRightWidth: border.thin, borderColor: color.border, boxShadow: `0 0 36px ${glow[scheme]}` }
    : undefined;
  return (
    <View style={[styles.field, { backgroundColor: color.ground }]}>
      <View nativeID={WEB_SHELL_ID} style={[styles.column, { backgroundColor: color.ground }, frameStyle as object]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, width: '100%', alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: WEB_SHELL_MAX_WIDTH },
});
