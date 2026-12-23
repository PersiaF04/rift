import { Pressable, StyleSheet, View } from 'react-native';

import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { choiceSpec, segmentBasis } from './primitives.ts';
import { Text } from './Text.tsx';

type Props<T extends string> = {
  label: string; options: readonly T[]; value: T; labelFor: (option: T) => string; onChange: (next: T) => void;
  // With hints, options stack as full-width rows (marker, label, hint); without, they sit side by side as segments.
  hintFor?: (option: T) => string; note?: string;
};

// One-of-n picker: the chosen option gets the action edge and a thick border, so colour is never the only signal.
export function ChoiceGroup<T extends string>({ label, options, value, labelFor, onChange, hintFor, note }: Props<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={hintFor ? styles.list : styles.group}>
      <Text variant="label" style={styles.label}>{label}</Text>
      {note ? <Text variant="caption" muted style={styles.label}>{note}</Text> : null}
      {options.map((o) => (
        <ChoiceOption key={o} on={o === value} label={labelFor(o)} hint={hintFor?.(o)} basis={segmentBasis(options.length)} onSelect={() => onChange(o)} />
      ))}
    </View>
  );
}

type OptionProps = { on: boolean; label: string; hint?: string; basis: number | `${number}%`; onSelect: () => void };

function ChoiceOption({ on, label, hint, basis, onSelect }: OptionProps) {
  const { color, scheme } = useTheme();
  const spec = choiceSpec(on, scheme), segment = { borderColor: on ? color.action : color.border, borderWidth: on ? border.thick : border.thin, backgroundColor: on ? color.ground : color.surface, flexBasis: basis };
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={hint ? `${label}: ${hint}` : label}
      onPress={onSelect} style={hint ? [styles.row, spec.box] : [styles.option, segment]}>
      {hint ? <View style={[styles.marker, spec.marker]} /> : null}
      <Text variant="label" style={hint ? styles.grow : { color: on ? color.action : color.text, textAlign: 'center' }}>{label}</Text>
      {hint ? <Text variant="caption" muted>{hint}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  list: { gap: space[2] },
  label: { width: '100%' },
  grow: { flexGrow: 1 },
  option: { flexGrow: 1, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2], borderRadius: radius.sm },
  row: { minHeight: touchTarget, minWidth: touchTarget, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2], borderRadius: radius.sm },
  marker: { width: space[3], height: space[3], borderWidth: border.thin, borderRadius: radius.none },
});
