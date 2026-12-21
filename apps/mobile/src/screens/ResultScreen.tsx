import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, Verdict } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { ProofSeal } from '../moments/ProofSeal.tsx';
import {
  afterSend, appealView, initialAppeal, nextAfterVerdict, resolveProofId, verdictLines, type Appeal,
} from '../result/verdict.ts';
import type { ScreenState } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const awardedXp = (v: Verdict) => (v.status === 'approved' ? v.xpAwarded : 0);

// S8: the verdict, Seal signature moment on approval, one-tap appeal on rejection.
export function ResultScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { play } = useSfx();
  const screen = route(nav.name);
  const proofId = resolveProofId(nav.params?.proofId);
  const [state, setState] = useState<ScreenState<Verdict>>({ kind: 'loading' });
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  const key = useRef<IdempotencyKey | null>(null);
  const load = useCallback(() => {
    let live = true;
    key.current = null;
    const forced = previewState(nav.params?.state);
    if (forced) { setState(forced as ScreenState<Verdict>); setAppeal(null); return; }
    setState({ kind: 'loading' });
    provider.getVerdict(proofId).then((r) => {
      if (!live) return;
      if (r.ok) { setState({ kind: 'ready', data: r.value }); setAppeal(initialAppeal(r.value)); return; }
      const retryable = r.error.kind === 'unavailable' || r.error.kind === 'rate_limited';
      setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable });
    });
    return () => { live = false; };
  }, [proofId, nav.params?.state]);
  useEffect(load, [load]);
  useEffect(() => {
    if (state.kind !== 'ready') return;
    if (state.data.status === 'approved') play('proof-accepted');
    else if (state.data.status === 'rejected') play('proof-rejected');
  }, [state, play]);

  const sendAppeal = async () => {
    key.current ??= newKey(); // made on the first tap; every retry of this appeal reuses it
    setAppeal({ kind: 'sending' });
    setAppeal(afterSend(await provider.appeal(proofId, key.current)));
  };
  const view = appeal ? appealView(appeal) : null;

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{screen.title}</Text>
      {state.kind === 'ready' ? (
        <>
          <ProofSeal status={state.data.status} xpAwarded={awardedXp(state.data)} />
          {verdictLines(state.data).map((line) => <Text key={line}>{line}</Text>)}
          {view ? (
            <View style={styles.box}>
              {view.title ? <Text variant="label">{view.title}</Text> : null}
              {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
              {view.action ? <Button label={view.action} variant="secondary" disabled={view.busy} onPress={sendAppeal} /> : null}
              {appeal?.kind === 'open' ? <Button label="Open inbox" variant="secondary" onPress={() => navigation.push('Inbox')} /> : null}
            </View>
          ) : null}
          {screen.primary ? <Button label={screen.primary.label} onPress={() => navigation.push(nextAfterVerdict(state.data))} /> : null}
        </>
      ) : <StateView state={state} copy={copyFor(nav.name)} onAction={load} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, box: { gap: space[2] } });
