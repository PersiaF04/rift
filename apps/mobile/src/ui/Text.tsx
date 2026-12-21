import type { ReactNode } from 'react';
import { Text as RNText, type TextProps } from 'react-native';

import { fontFamily, typeScale, type TypeRole } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

type Props = Omit<TextProps, 'role'> & { variant?: TypeRole; muted?: boolean; children: ReactNode };

// Dynamic Type: font scaling stays on with no cap, so text grows to the largest OS size.
export function Text({ variant = 'body', muted = false, style, ...rest }: Props) {
  const { color, textScale } = useTheme();
  const type = typeScale[variant];
  const family = variant === 'display' || variant === 'title' ? fontFamily.display : fontFamily.text;
  return (
    <RNText
      allowFontScaling
      accessibilityRole={variant === 'display' || variant === 'title' ? 'header' : undefined}
      style={[
        { ...type, fontFamily: family, fontSize: type.fontSize * textScale, lineHeight: type.lineHeight * textScale },
        { color: muted ? color.textMuted : color.text },
        style,
      ]}
      {...rest}
    />
  );
}
