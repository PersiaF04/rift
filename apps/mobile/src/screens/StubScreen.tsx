import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';

import { destination, type ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { route, type RouteName } from '../navigation/routes.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';

type Props = NativeStackScreenProps<ParamList, RouteName>;

// A designed stub for S1–S11: the real flows replace the body in later issues.
export function StubScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const screen = route(nav.name);
  const step = onboardingStep(nav.name, nav.params?.page);
  const next = destination(nav.name, nav.params);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
      <Text variant="title">{step?.heading ?? screen.title}</Text>
      {step ? <Text muted>{step.body}</Text> : <Text muted>{`${screen.id} ${screen.title}`}</Text>}
      {screen.primary ? (
        <Button label={screen.primary.label} disabled={!next}
          onPress={() => next && navigation.push(next.name, next.params)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
