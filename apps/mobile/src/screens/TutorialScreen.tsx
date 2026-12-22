import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { nextTutorialStep, tutorial, tutorialComplete } from '../flow/onboardingSteps.ts';
import { t } from '../i18n/index.ts';
import { acceptTutorial, scanDesk, sealTutorial } from '../flow/tutorial.ts';
import type { Frame } from '../lens/redact.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, 'Tutorial'>;
const newKey = createKeyFactory(randomUUID);

// The tutorial Rift: the Keeper guides with system windows over the Lens, no slides (E1.R3).
// SystemWindow is modal to VoiceOver, so everything the player needs sits inside it.
export function TutorialScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lensLines, setLensLines] = useState<string[]>([]);
  const [note, setNote] = useState<string>();
  const before = useRef<Frame | null>(null);
  const keys = useRef<{ accept?: IdempotencyKey; seal?: IdempotencyKey }>({});
  const { state, retry } = useScreen('Tutorial', nav.params?.state);
  useAnnounce(note);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    scanDesk(lens).then((s) => live && (s.ok ? (before.current = s.frame, setLensLines(s.lines)) : setNote(s.note)));
    return () => { live = false; };
  }, [state.kind]);

  const step = tutorial[index], next = nextTutorialStep(index), copy = copyFor('Tutorial');
  const advance = async () => {
    if (next === undefined) return opener(navigation).replace(tutorialComplete.name, tutorialComplete.params);
    if (index !== 0 && index !== 2) { setNote(undefined); return setIndex(next); }
    setBusy(true);
    const res = index === 0
      ? await acceptTutorial(provider, lens, keys.current.accept ??= newKey(), before.current)
      : await sealTutorial(provider, lens, before.current, keys.current.seal ??= newKey());
    setBusy(false);
    setNote(res.note);
    if (!res.ok) return;
    if ('before' in res) before.current = res.before;
    setIndex(next);
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copy} onAction={retry} /> : (
        <SystemWindow key={index} visible kicker={step.kicker} title={step.title}>
          <Text variant="caption" muted>{t('tutorial.progress', { n: index + 1, m: tutorial.length, line: state.data.lines[0] })}</Text>
          <Text>{step.body}</Text>
          {index < 3 ? lensLines.map((line) => <Text key={line} variant="caption" muted>{line}</Text>) : null}
          {state.data.lines.slice(1).map((line) => <Text key={line} variant="caption" muted>{line}</Text>)}
          {note && !state.data.lines.includes(note) ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <Button label={step.action} disabled={busy} onPress={advance} />
        </SystemWindow>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
