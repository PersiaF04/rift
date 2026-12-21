import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { describeState, statusRole, type ScreenState, type StateCopy } from './screenState.ts';

type Props<T> = {
  state: Exclude<ScreenState<T>, { kind: 'ready' }>;
  copy: StateCopy;
  onAction?: () => void;
  announce?: boolean;
};

// The status is spelled out as text, so the state never depends on colour or an icon alone.
// Under reduced motion the spinner goes; the Loading status and title still say it.
export function StateView<T>({ state, copy, onAction, announce = true }: Props<T>) {
  const { color } = useTheme();
  const reducedMotion = useReducedMotion();
  const view = describeState(state, copy);
  useAnnounce(announce ? `${view.status}. ${view.title}` : undefined, { onMount: true });
  return (
    <View style={styles.root} accessibilityLiveRegion="polite">
      <View accessible accessibilityRole={statusRole(state.kind)} accessibilityLabel={view.status}
        style={[styles.status, { borderColor: color.border }]}>
        <Text variant="caption">{view.status}</Text>
      </View>
      {state.kind === 'loading' && !reducedMotion ? (
        <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={view.title} color={color.text} />
      ) : null}
      <Text variant="title">{view.title}</Text>
      {view.body ? <Text muted>{view.body}</Text> : null}
      {view.action && onAction ? <PrimaryButton label={view.action} onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3], paddingVertical: space[2], alignItems: 'flex-start' },
  status: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1] },
});
