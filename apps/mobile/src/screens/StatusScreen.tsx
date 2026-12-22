import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { PlayerStatus } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { destination, type ParamList } from '../navigation/linking.ts';
import { pushRoute } from '../navigation/pushRoute.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { statGuide, statusView } from '../progression/status.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { RankBadge } from '../ui/RankBadge.tsx';
import { StatBar } from '../ui/StatBar.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

type StatusState = ScreenState<PlayerStatus>;

// S11: rank, five stats with VoiceOver labels, history, and Rank Trial entry.
export function StatusScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<StatusState>({ kind: 'loading' });
  const next = destination('Status', nav.params);

  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as StatusState);
    setState({ kind: 'loading' });
    provider.getStatus().then((r) => {
      if (!live) return;
      if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' });
      setState(statusView(r.value).isNewPlayer ? { kind: 'empty' } : { kind: 'ready', data: r.value });
    });
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);

  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <StateView state={state} copy={copyFor('Status')} onAction={load} />
        {state.kind === 'empty' ? (
          <View style={styles.section}>
            <Text variant="label">{t('status.statHelp')}</Text>
            {statGuide().map((g) => (
              <View key={g.stat} accessible accessibilityLabel={g.accessibilityLabel} style={[styles.card, { borderColor: color.border, backgroundColor: color.surface }]}>
                <Text variant="label">{g.name}</Text>
                <Text variant="caption" muted>{g.meaning}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    );
  }

  const view = statusView(state.data);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <View style={styles.header} accessible accessibilityLabel={`Rank ${view.rank}. ${view.xpLine}`}>
        <RankBadge rank={view.rank} />
        <View style={styles.headerText}>
          <Text variant="title">{`Rank ${view.rank}`}</Text>
          <Text muted>{view.xpLine}</Text>
        </View>
      </View>
      <View style={styles.section}>
        <Text variant="label">{t('status.stats')}</Text>
        {view.stats.map((s) => <StatBar key={s.stat} name={s.name} value={s.value} max={s.max} accessibilityLabel={s.accessibilityLabel} />)}
      </View>
      <View style={styles.section}>
        <Text variant="label">{t('status.history')}</Text>
        {view.history.length ? view.history.map((h) => (
          <View key={h.id} accessible accessibilityLabel={`${h.title}, ${h.detail}, ${h.at}`} style={[styles.card, { borderColor: color.border, backgroundColor: color.surface }]}>
            <Text variant="label">{h.title}</Text>
            <Text variant="caption" muted>{`${h.detail} · ${h.at}`}</Text>
          </View>
        )) : <Text variant="caption" muted>{t('status.noHistory')}</Text>}
      </View>
      <View style={styles.section}>
        <Button label={view.trialAction.label} disabled={!view.trialAction.enabled || !next} onPress={() => next && pushRoute(navigation, next.name, next.params)} />
        <Text variant="caption" muted>{view.trialAction.note}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[6], padding: space[4] },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  headerText: { flex: 1, gap: space[1] },
  section: { gap: space[3] },
  card: { borderWidth: border.thin, padding: space[3], gap: space[1] },
});
