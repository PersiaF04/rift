import { Pressable, StyleSheet, View } from 'react-native';

import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from './Text.tsx';

type Props<T extends string> = { label: string; options: readonly T[]; value: T; labelFor: (option: T) => string; onChange: (next: T) => void };

// One-of-n picker: the chosen option gets the action edge and a thick border, so colour is never the only signal.
export function ChoiceGroup<T extends string>({ label, options, value, labelFor, onChange }: Props<T>) {
  const { color } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      <Text variant="label" style={styles.label}>{label}</Text>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable key={o} accessibilityRole="radio" accessibilityLabel={labelFor(o)} accessibilityState={{ checked: on }} aria-checked={on}
            onPress={() => onChange(o)}
            style={[styles.option, { borderColor: on ? color.action : color.border, borderWidth: on ? border.thick : border.thin, backgroundColor: on ? color.ground : color.surface }]}>
            <Text variant="label" style={{ color: on ? color.action : color.text, textAlign: 'center' }}>{labelFor(o)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  label: { width: '100%' },
  option: { flexGrow: 1, flexBasis: 88, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2], borderRadius: radius.sm },
});
