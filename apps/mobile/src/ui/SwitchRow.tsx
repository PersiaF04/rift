import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { space, touchTarget } from '../theme/tokens.ts';
import { Text } from './Text.tsx';

type Props = {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  note?: string;
  disabled?: boolean;
};

// Whole row is the switch control (>=44pt hit area) so the label is read once and iOS's 31pt Switch isn't the target.
export function SwitchRow({ label, value, onValueChange, note, disabled = false }: Props) {
  useAnnounce(note);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={note}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [styles.row, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      <View style={styles.text}>
        <Text variant="label">{label}</Text>
        {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
      </View>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
        <Switch value={value} disabled={disabled} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: touchTarget, minWidth: touchTarget },
  text: { flex: 1, gap: space[1] },
});
