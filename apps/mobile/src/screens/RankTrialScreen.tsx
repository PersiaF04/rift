import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, RankTrial } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { trialView, type TrialPhase } from '../progression/trial.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
import { Button } from '../ui/Button.tsx';
import { RankBadge } from '../ui/RankBadge.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

type TrialState = ScreenState<RankTrial>;
const newKey = createKeyFactory(randomUUID);

// S12: Rank Trial inside the signature SystemWindow (with built-in reduced motion).
export function RankTrialScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<TrialState>({ kind: 'loading' });
  const [phase, setPhase] = useState<TrialPhase>('idle');
  const startKey = useRef<IdempotencyKey | null>(null);

  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as TrialState);
    setState({ kind: 'loading' });
    provider.getRankTrial().then((r) => {
      if (!live) return;
      if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' });
      setState(r.value ? { kind: 'ready', data: r.value } : { kind: 'empty' });
    });
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);

  const readyView = state.kind === 'ready' ? trialView(state.data, phase) : null;
  useAnnounce(readyView?.note);

  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <StateView state={state} copy={copyFor('RankTrial')} onAction={load} />
      </ScrollView>
    );
  }

  const trial = state.data;
  const view = readyView ?? trialView(trial, phase);
  const onPrimary = async () => {
    if (view.action.kind === 'rankUp') return navigation.push('RankUp');
    if (view.action.kind === 'home') return navigation.push('Home');
    startKey.current ??= newKey();
    setPhase('starting');
    const r = await provider.startRankTrial(startKey.current);
    if (!r.ok) return setPhase(r.error.kind === 'offline' ? 'offline' : 'failed');
    startKey.current = null;
    setPhase('idle');
    setState({ kind: 'ready', data: r.value });
  };

  return (
    <ActionScroll>
      <SystemWindow visible kicker={view.kicker} title={view.title}>
        <View style={styles.ranks} accessible accessibilityLabel={`From Rank ${trial.fromRank} to Rank ${trial.targetRank}. ${view.progress}`}>
          <RankBadge rank={trial.fromRank} /><Text variant="label">{t('common.to')}</Text><RankBadge rank={trial.targetRank} />
        </View>
        <Text variant="label">{view.progress}</Text>
        <View style={styles.list}>
          {view.tasks.map((task) => (
            <View key={task.id} accessible accessibilityLabel={task.accessibilityLabel} style={[styles.task, { borderColor: color.border }]}>
              <Text variant="body">{task.title}</Text><Text variant="caption" muted>{task.statusText}</Text>
            </View>
          ))}
        </View>
        <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text>
      </SystemWindow>
      {/* The window reads from the top; only the primary action sinks to the thumb zone. */}
      <ActionFooter>
        <Button label={view.action.label} disabled={view.action.busy} onPress={onPrimary} />
      </ActionFooter>
    </ActionScroll>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  ranks: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  list: { gap: space[2] },
  task: { borderWidth: border.thin, padding: space[3], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
});
