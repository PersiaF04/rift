import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PlayerStatus } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { destination, opener, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { statGuide, statusView } from '../progression/status.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
import { Button } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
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
      <ActionScroll>
        <SystemPanel kicker={t('status.kicker')} accent={state.kind === 'empty'}>
          <StateView state={state} copy={copyFor('Status')} onAction={load} />
        </SystemPanel>
        {state.kind === 'empty' ? (
          <SystemPanel kicker={t('status.attributesKicker')} title={t('status.statHelp')}>
            {statGuide().map((g) => (
              <View key={g.stat} accessible accessibilityLabel={g.accessibilityLabel} style={styles.row}>
                <Text variant="label">{g.name}</Text>
                <Text variant="caption" muted>{g.meaning}</Text>
              </View>
            ))}
          </SystemPanel>
        ) : null}
      </ActionScroll>
    );
  }

  const view = statusView(state.data);
  return (
    <ActionScroll>
      <SystemPanel kicker={t('status.kicker')} accent>
        <View style={styles.header} accessible accessibilityLabel={`Rank ${view.rank}. ${view.xpLine}`}>
          <RankMark rank={view.rank} glowing />
          <View style={styles.headerText}>
            <Text variant="title">{`Rank ${view.rank}`}</Text>
            <Text muted style={styles.num}>{view.xpLine}</Text>
          </View>
        </View>
      </SystemPanel>
      <SystemPanel kicker={t('status.attributesKicker')}>
        {view.stats.map((s) => <StatRow key={s.stat} name={s.name} value={s.value} max={s.max} accessibilityLabel={s.accessibilityLabel} />)}
      </SystemPanel>
      <SystemPanel kicker={t('status.clearsKicker')}>
        {view.history.length ? view.history.map((h, i) => (
          <View key={h.id} accessible accessibilityLabel={`${h.title}, ${h.detail}, ${h.at}`} style={[styles.row, i > 0 && [styles.divided, { borderTopColor: color.border }]]}>
            <Text variant="label">{h.title}</Text>
            <Text variant="caption" muted>{`${h.detail} · ${h.at}`}</Text>
          </View>
        )) : <Text variant="caption" muted>{t('status.noHistory')}</Text>}
      </SystemPanel>
      <ActionFooter>
        <Text variant="label">{view.trialAction.note}</Text>
        <Button label={view.trialAction.label} disabled={!view.trialAction.enabled || !next} onPress={() => next && opener(navigation).push(next.name, next.params)} />
      </ActionFooter>
    </ActionScroll>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  headerText: { flex: 1, gap: space[1] },
  num: { fontVariant: ['tabular-nums'] },
  row: { gap: space[1] },
  divided: { borderTopWidth: border.thin, paddingTop: space[3] },
});
