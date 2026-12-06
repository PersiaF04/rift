import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { describeState, type ScreenState, type StateCopy } from './screenState.ts';

type Props<T> = {
  state: Exclude<ScreenState<T>, { kind: 'ready' }>;
  copy: StateCopy;
  onAction?: () => void;
};

// The status is spelled out as text, so the state never depends on colour or an icon alone.
export function StateView<T>({ state, copy, onAction }: Props<T>) {
  const { color } = useTheme();
  const view = describeState(state, copy);
  return (
    <View style={styles.root} accessibilityLiveRegion="polite">
      <View style={[styles.status, { borderColor: color.border }]}>
        <Text variant="caption">{view.status}</Text>
      </View>
      {state.kind === 'loading' ? (
        <ActivityIndicator accessibilityLabel={view.title} color={color.text} />
      ) : null}
      <Text variant="title">{view.title}</Text>
      {view.body ? <Text muted>{view.body}</Text> : null}
      {view.action && onAction ? <Button label={view.action} onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3], padding: space[4], alignItems: 'flex-start' },
  status: { borderWidth: border.thin, paddingHorizontal: space[2], paddingVertical: space[1] },
});
