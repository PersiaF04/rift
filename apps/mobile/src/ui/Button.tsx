import { Pressable, StyleSheet } from 'react-native';

import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from './Text.tsx';

type Props = {
  label: string;
  onPress: () => void;
  hint?: string;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
};

// Primary and secondary differ by fill *and* border weight, so colour is never the only signal.
export function Button({ label, onPress, hint, variant = 'primary', disabled = false }: Props) {
  const { color } = useTheme();
  const primary = variant === 'primary';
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
          borderColor: primary ? color.action : color.border,
          borderWidth: primary ? border.thick : border.thin,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text variant="label" style={{ color: primary ? color.onAction : color.text, textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function PrimaryButton(props: Omit<Props, 'variant'>) {
  return <Button {...props} variant="primary" />;
}

export function GhostButton(props: Omit<Props, 'variant'>) {
  return <Button {...props} variant="secondary" />;
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.sm,
  },
});
