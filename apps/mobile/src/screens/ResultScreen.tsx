import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { shouldPromptClaim } from '../auth/flow.ts';
import type { ParamList } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { afterSend, appealView, initialAppeal, resultProofId, type Appeal } from '../result/verdict.ts';
import { space } from '../theme/tokens.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { StubScreen } from './StubScreen.tsx';

const newKey = createKeyFactory(randomUUID);

// S8: the verdict, post-first-clear account claim prompt (E1.R4), and one-tap appeal on rejection.
export function ResultScreen(props: NativeStackScreenProps<ParamList, RouteName>) {
  return (
    <StubScreen {...props}>
      <ClaimPrompt onClaim={() => props.navigation.push('AccountClaim')} />
      <AppealAction />
    </StubScreen>
  );
}

function ClaimPrompt({ onClaim }: { onClaim: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    Promise.all([provider.getVerdict(resultProofId), provider.getAccount()]).then(([v, a]) => {
      if (v.ok && a.ok) setShow(shouldPromptClaim(v.value, a.value));
    });
  }, []);
  if (!show) return null;
  return (
    <View style={styles.box}>
      <Text variant="label">Keep your progress</Text>
      <Text variant="caption" muted>First Rift cleared. Save your account with a passkey, Apple or Google without losing XP.</Text>
      <Button label="Save your account" variant="secondary" onPress={onClaim} />
    </View>
  );
}

function AppealAction() {
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  const key = useRef<IdempotencyKey | null>(null);
  useEffect(() => { provider.getVerdict(resultProofId).then((r) => r.ok && setAppeal(initialAppeal(r.value))); }, []);
  if (!appeal) return null;
  const send = async () => {
    key.current ??= newKey(); // made on the first tap; every retry of this appeal reuses it
    setAppeal({ kind: 'sending' });
    setAppeal(afterSend(await provider.appeal(resultProofId, key.current)));
  };
  const view = appealView(appeal);
  return (
    <View style={styles.box}>
      {view.title ? <Text variant="label">{view.title}</Text> : null}
      {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
      {view.action ? <Button label={view.action} variant="secondary" disabled={view.busy} onPress={send} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: space[2] } });
