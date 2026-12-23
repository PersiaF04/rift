import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household, SpotCheck } from '../api/types.ts';
import { describeCheck, spotCheckGroups } from '../house/spotCheck.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);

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

  const { pending, resolved } = spotCheckGroups(state.data.spotChecks);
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
      <SystemPanel kicker={t('spotCheck.kicker')} title={t('spotCheck.heading')} accent={pending.length > 0}>
        <Text variant="label">{t('spotCheck.pending')}</Text>
        {pending.length === 0 ? <Text muted>{t('spotCheck.allClear')}</Text> : null}
        {pending.map((item) => (
          <View key={item.proofId} style={[styles.item, { borderTopColor: color.border }]}>
            <Text variant="body">{`${item.chore} by ${item.by}`}</Text>
            <Text variant="caption" muted>{describeCheck(item)}</Text>
            <View style={styles.actions}>
              <PrimaryButton label={`Confirm ${item.chore}`} disabled={busy} onPress={() => decide(item, 'confirm')} />
              <Button label={`Question ${item.chore}`} variant="secondary" disabled={busy} onPress={() => decide(item, 'question')} />
            </View>
          </View>
        ))}
      </SystemPanel>
      {resolved.length > 0 ? (
        <SystemPanel title={t('spotCheck.resolved')}>
          {resolved.map((item) => (
            <View key={item.proofId} style={styles.settled}>
              <Text variant="body">{`${item.chore} by ${item.by}`}</Text>
              <Text variant="caption" muted>{describeCheck(item)}</Text>
            </View>
          ))}
        </SystemPanel>
      ) : null}
      {status ? <Text variant="body" accessibilityLiveRegion="polite">{status}</Text> : null}
      <Button label={t('spotCheck.back')} variant="secondary" onPress={() => navigation.navigate('Household')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] },
  item: { gap: space[2], paddingTop: space[3], borderTopWidth: border.thin },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  settled: { gap: space[1] },
});
