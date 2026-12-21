import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { afterSend, appealView, initialAppeal, resultProofId, type Appeal } from '../result/verdict.ts';
import { space } from '../theme/tokens.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { StubScreen } from './StubScreen.tsx';

const newKey = createKeyFactory(randomUUID);

// S8: the verdict, and for a rejection the one-tap appeal with its receipt.
export function ResultScreen(props: NativeStackScreenProps<ParamList, RouteName>) {
  return <StubScreen {...props}><AppealAction proofId={props.route.params?.proofId ?? resultProofId} /></StubScreen>;
}

function AppealAction({ proofId }: { proofId: string }) {
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  const key = useRef<IdempotencyKey | null>(null);
  useEffect(() => { provider.getVerdict(proofId).then((r) => r.ok && setAppeal(initialAppeal(r.value))); }, [proofId]);
  if (!appeal) return null;
  const send = async () => {
    key.current ??= newKey(); // made on the first tap; every retry of this appeal reuses it
    setAppeal({ kind: 'sending' });
    setAppeal(afterSend(await provider.appeal(proofId, key.current)));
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
