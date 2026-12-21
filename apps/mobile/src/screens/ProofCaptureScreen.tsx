import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, Rift } from '../api/types.ts';
import { proofLabel, selectRift } from '../lens/cameraPermission.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { StubScreen } from './StubScreen.tsx';

const newKey = createKeyFactory(randomUUID);
type Props = NativeStackScreenProps<ParamList, 'ProofCapture'>;

// S6: on the no-camera path, submit a non-camera proof with a client idempotency key and pass its proofId forward.
export function ProofCaptureScreen(props: Props) {
  if (!props.route.params?.noCamera) return <StubScreen {...props} />;
  return <NoCameraProof {...props} />;
}

function NoCameraProof({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Rift>>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const key = useRef<IdempotencyKey | null>(null);
  const load = () => {
    let live = true;
    setState({ kind: 'loading' });
    provider.getQuestBoard().then((r) => {
      if (!live) return;
      if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
      const rift = selectRift(r.value.rifts, nav.params);
      setState(rift ? { kind: 'ready', data: rift } : { kind: 'empty' });
    });
    return () => { live = false; };
  };
  useEffect(load, [nav.params?.riftId]);
  const submit = async (rift: Rift) => {
    key.current ??= newKey();
    setBusy(true);
    setNote(null);
    const res = await provider.submitProof({ riftId: rift.id, kind: rift.proofKind }, key.current);
    setBusy(false);
    if (res.ok) return navigation.push('Judging', { noCamera: true, riftId: rift.id, proofId: res.value.proofId });
    setNote(res.error.kind === 'offline' ? copyFor('ProofCapture').offline.body : copyFor('ProofCapture').error.body);
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">Confirm without the camera</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('ProofCapture')} onAction={load} /> : (
        <>
          <Text>{state.data.title}</Text>
          <Text muted>{`${proofLabel(state.data.proofKind)}. The server records this as pending verification until confirmed.`}</Text>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <Button label="Seal proof" disabled={busy} onPress={() => void submit(state.data)} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
