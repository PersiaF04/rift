import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { nextTutorialStep, tutorial, tutorialComplete } from '../flow/onboardingSteps.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, 'Tutorial'>;

// The tutorial Rift: the Keeper guides with system windows only, no slides (E1.R3).
// SystemWindow carries the motion and its reduced-motion cross-fade. It is modal to
// VoiceOver, so everything the player needs, including the action, sits inside it.
export function TutorialScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [index, setIndex] = useState(0);
  const { state, retry } = useScreen('Tutorial', nav.params?.state);
  const step = tutorial[index];
  const next = nextTutorialStep(index);
  const copy = copyFor('Tutorial');
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copy} onAction={retry} /> : (
        <SystemWindow key={index} visible kicker={step.kicker} title={step.title}>
          <Text variant="caption" muted>{t('tutorial.progress', { n: index + 1, m: tutorial.length, line: state.data.lines[0] })}</Text>
          <Text>{step.body}</Text>
          {state.data.lines.slice(1).map((line) => <Text key={line} variant="caption" muted>{line}</Text>)}
          <Button label={step.action} onPress={() => (next === undefined
            ? navigation.replace(tutorialComplete.name, tutorialComplete.params) : setIndex(next))} />
        </SystemWindow>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
