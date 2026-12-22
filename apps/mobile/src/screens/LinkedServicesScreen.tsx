import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { createReplayLinkedServices, previewLinkedState, primaryTarget, serviceRowView, toLinkedState, type LinkedService, type ServiceId } from '../services/linkedServices.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';

const newKey = createKeyFactory(randomUUID);
const defaultPort = createReplayLinkedServices();

// S28: connect, status and disconnect for each linked service, with auth failed and revoked states.
export function LinkedServicesScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const preview = previewLinkedState(nav.params?.state);
  const port = useMemo(() => (nav.params?.state ? createReplayLinkedServices() : defaultPort), [nav.params?.state]);
  const [state, setState] = useState<ScreenState<LinkedService[]>>(preview ?? { kind: 'loading' });
  const [announcement, setAnnouncement] = useState<string>();
  useAnnounce(announcement);
  const keys = useRef<Partial<Record<string, IdempotencyKey>>>({});
  const patch = (id: ServiceId, fn: (s: LinkedService) => LinkedService) =>
    setState((prev) => (prev.kind === 'ready' ? { kind: 'ready', data: prev.data.map((s) => (s.id === id ? fn(s) : s)) } : prev));

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    setState(toLinkedState(await port.list()));
  }, [port]);

  useEffect(() => { keys.current = {}; if (preview) setState(preview); else void load(); }, [nav.params?.state, load]);

  const act = async (kind: 'connect' | 'disconnect', id: ServiceId) => {
    const slot = `${kind}:${id}`;
    const key = (keys.current[slot] ??= newKey());
    const wasReady = state.kind === 'ready';
    if (kind === 'connect') patch(id, (s) => ({ ...s, status: 'connecting' }));
    const res = await (kind === 'connect' ? port.connect(id, key) : port.disconnect(id, key));
    if (!res.ok) {
      if (wasReady) {
        const cur = state.data.find((s) => s.id === id);
        if (cur) setAnnouncement(`${cur.name}: ${serviceRowView({ ...cur, status: 'auth_failed' }).note}`);
        return patch(id, (s) => ({ ...s, status: 'auth_failed' }));
      }
      return setState(toLinkedState(res));
    }
    delete keys.current[slot];
    setAnnouncement(`${res.value.name}: ${serviceRowView(res.value).note}`);
    if (wasReady) return patch(id, () => res.value);
    setState(toLinkedState(await port.list()));
  };

  const target = state.kind === 'ready' ? primaryTarget(state.data) : null;
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: color.ground }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text muted>Link accounts to verify coding and reading Rifts. Past awards stay safe if a link breaks.</Text>
        {state.kind !== 'ready' ? (
          <StateView state={state} copy={copyFor('LinkedServices')} onAction={() => (state.kind === 'empty' ? void act('connect', 'github') : void load())} />
        ) : state.data.map((s) => {
          const row = serviceRowView(s);
          const edge = row.isAlert ? color.danger : color.border;
          return (
            <View key={s.id} style={[styles.card, { backgroundColor: color.surface, borderColor: edge }]}>
              <View style={styles.row}>
                <Text variant="label">{s.name}</Text>
                <View accessible accessibilityRole={row.isAlert ? 'alert' : 'text'} accessibilityLabel={`${s.name}: ${row.statusLabel}`} style={[styles.status, { borderColor: edge }]}>
                  <Text variant="caption" style={row.isAlert ? { color: color.danger } : undefined}>{row.statusLabel}</Text>
                </View>
              </View>
              <Text variant="caption" muted accessibilityLiveRegion="polite">{row.note}</Text>
              {s.status === 'connected' || (target && target.id !== s.id) ? (
                <Button label={row.actionLabel} variant="secondary" disabled={row.busy} hint={`${row.actionLabel} ${s.name}`} onPress={() => void act(row.actionKind, s.id)} />
              ) : null}
            </View>
          );
        })}
      </ScrollView>
      {target ? (
        <View style={[styles.footer, { backgroundColor: color.surface, borderTopColor: color.border }]}>
          <Button label={target.label} hint={target.hint} disabled={target.busy} onPress={() => void act('connect', target.id)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { gap: space[4], padding: space[4] },
  card: { gap: space[2], padding: space[4], borderWidth: border.thin, borderRadius: radius.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2], flexWrap: 'wrap' },
  status: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1] },
  footer: { padding: space[4], borderTopWidth: border.thin },
});
