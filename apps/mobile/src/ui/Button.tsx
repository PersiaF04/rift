import { Pressable, StyleSheet } from 'react-native';

import type { SfxCue } from '../sound/sfx.ts';
import { useSfx } from '../sound/useSfx.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from './Text.tsx';

type Props = {
  label: string;
  onPress: () => void;
  hint?: string;
  variant?: 'primary' | 'secondary' | 'link';
  disabled?: boolean;
};

// Primary and secondary differ by fill *and* border weight, so colour is never the only signal.
// A link is a quiet underlined way out that never competes with the primary.
export function Button({ label, onPress, hint, variant = 'primary', disabled = false }: Props) {
  const { color } = useTheme();
  const primary = variant === 'primary';
  const link = variant === 'link';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: primary ? color.action : 'transparent',
          borderColor: primary ? color.action : link ? 'transparent' : color.border,
          borderWidth: primary ? border.thick : border.thin,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text variant="label" style={[{ color: primary ? color.onAction : link ? color.textMuted : color.text, textAlign: 'center' }, link && styles.link]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function PrimaryButton({ label, onPress, sfx = 'button-tap', ...rest }: Omit<Props, 'variant'> & { sfx?: SfxCue | null }) {
  const { play } = useSfx();
  return <Button {...rest} label={label} variant="primary" onPress={() => { if (sfx) play(sfx, { userGesture: true }); onPress(); }} />;
}

export function GhostButton(props: Omit<Props, 'variant'>) {
  return <Button {...props} variant="secondary" />;
}

const styles = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
  base: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.sm,
  },
});
