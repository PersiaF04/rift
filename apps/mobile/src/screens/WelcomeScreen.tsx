import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';

import { skipTarget, welcomeNext } from '../flow/onboardingSteps.ts';
import type { ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;

// S1: up to three welcome steps, one primary button each, and a skip into the tutorial Rift.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const step = onboardingStep(nav.name, nav.params?.page);
  const next = welcomeNext(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const skip = () => navigation.push(skipTarget.name, skipTarget.params);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
      {state.kind === 'ready' ? (
        <>
          <Text variant="display">{step?.heading ?? route(nav.name).title}</Text>
          {step ? <Text muted>{step.body}</Text> : null}
          <Button label={route(nav.name).primary?.label ?? 'Continue'} disabled={!next}
            onPress={() => next && navigation.push(next.name, next.params)} />
          <Button variant="secondary" label="Skip to the tutorial Rift" onPress={skip} />
        </>
      ) : (
        <>
          <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
          {state.kind === 'offline' ? <Button label="Play the tutorial Rift" onPress={skip} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
