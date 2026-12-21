import type { ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';

import { destination, type ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName> & { children?: ReactNode };

function StepHeader({ step, title }: { step: ReturnType<typeof onboardingStep>; title: string }) {
  return (
    <>
      {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
      <Text variant="title">{step?.heading ?? title}</Text>
      {step ? <Text muted>{step.body}</Text> : null}
    </>
  );
}

// A designed stub for S1–S11: the real flows replace the body in later issues.
export function StubScreen({ navigation, route: nav, children }: Props) {
  const { color } = useTheme();
  const screen = route(nav.name);
  const step = onboardingStep(nav.name, nav.params?.page);
  const next = destination(nav.name, nav.params);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const ready = state.kind === 'ready';
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <StepHeader step={step} title={screen.title} />
      {ready
        ? state.data.lines.map((line) => <Text key={line}>{line}</Text>)
        : <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />}
      {ready ? children : null}
      {screen.primary && ready ? (
        <Button label={screen.primary.label} disabled={!next}
          onPress={() => next && navigation.push(next.name, next.params)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
