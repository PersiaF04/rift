import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import type { AppealItem } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { inboxLines, topAppealProofId } from '../result/inbox.ts';
import type { ScreenState } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

// S21: appeal status list; Open passes the top appeal's proofId into S8 Result.
export function InboxScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const screen = route(nav.name);
  const [state, setState] = useState<ScreenState<AppealItem[]>>({ kind: 'loading' });

  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) { setState(forced as ScreenState<AppealItem[]>); return; }
    setState({ kind: 'loading' });
    provider.getAppeals().then((r) => {
      if (!live) return;
      if (r.ok) { setState(r.value.length ? { kind: 'ready', data: r.value } : { kind: 'empty' }); return; }
      const retryable = r.error.kind === 'unavailable' || r.error.kind === 'rate_limited';
      setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable });
    });
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);

  const topProofId = state.kind === 'ready' ? topAppealProofId(state.data) : undefined;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{screen.title}</Text>
      {state.kind === 'ready' ? (
        <>
          {inboxLines(state.data).map((line, i) => <Text key={state.data[i].appealId}>{line}</Text>)}
          {screen.primary && topProofId ? (
            <Button label={screen.primary.label} onPress={() => navigation.push('Result', { proofId: topProofId })} />
          ) : null}
        </>
      ) : <StateView state={state} copy={copyFor(nav.name)} onAction={load} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
