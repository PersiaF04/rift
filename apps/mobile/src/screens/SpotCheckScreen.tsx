import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household, SpotCheck } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const isOpen = (c: SpotCheck) => !c.confirmedBy && !c.questionedBy;
const describe = (c: SpotCheck) =>
  c.confirmedBy ? `Confirmed by ${c.confirmedBy}` : c.questionedBy ? `Questioned by ${c.questionedBy}` : 'Waiting for confirmation';

// S16: housemate spot-check confirmation or question with conflict protection.
export function SpotCheckScreen({ navigation, route }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Household>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  useAnnounce(status);

  const preview = previewState(route.params?.state) as ScreenState<Household> | undefined;
  useEffect(() => {
    if (preview) return setState(preview);
    let alive = true;
    setState({ kind: 'loading' });
    provider.getHousehold().then((r) => {
      if (!alive) return;
      if (r.ok) setState(r.value && r.value.spotChecks.length ? { kind: 'ready', data: r.value } : { kind: 'empty' });
      else setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
    });
    return () => { alive = false; };
  }, [attempt, preview]);

  if (state.kind !== 'ready') {
    return <StateView state={state} copy={copyFor('SpotCheck')} onAction={() => setAttempt((n) => n + 1)} />;
  }

  const nextOpen = state.data.spotChecks.find(isOpen);
  const decide = async (item: SpotCheck, decision: 'confirm' | 'question') => {
    if (busy) return;
    setBusy(true);
    const r = await provider.reviewSpotCheck(item.proofId, decision, newKey());
    setBusy(false);
    if (r.ok) {
      setState({ kind: 'ready', data: r.value });
      setStatus(decision === 'confirm' ? `Confirmed ${item.chore} by ${item.by}.` : `Questioned ${item.chore} by ${item.by}.`);
    } else {
      setStatus(r.error.kind === 'invalid' ? r.error.message : "That didn't save. Try again.");
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: color.ground }]}>
      <Text variant="title" accessibilityRole="header">{t('spotCheck.proofs')}</Text>
      {state.data.spotChecks.map((item) => (
        <View key={item.proofId} style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
          <Text variant="body">{`${item.chore} by ${item.by}`}</Text>
          <Text variant="caption" muted>{describe(item)}</Text>
          {isOpen(item) ? (
            <Button label={`Question ${item.chore}`} variant="secondary" disabled={busy} onPress={() => decide(item, 'question')} />
          ) : null}
        </View>
      ))}
      {status ? <Text variant="body" accessibilityLiveRegion="polite">{status}</Text> : null}
      {nextOpen ? (
        <Button label={`Confirm ${nextOpen.chore}`} disabled={busy} onPress={() => decide(nextOpen, 'confirm')} />
      ) : (
        <Button label={t('spotCheck.backToHouse')} onPress={() => navigation.navigate('Household')} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] },
  card: { padding: space[4], borderRadius: radius.sm, borderWidth: 1, gap: space[2] },
});
