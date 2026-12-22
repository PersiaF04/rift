import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, LinkedService } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, route } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { afterConnect, afterDisconnect, previewServices, primaryServiceId, serviceView } from '../services/linked.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState, toState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
// S28: connect, status and disconnect per linked service, with designed auth-failed and revoked states.
export function LinkedServicesScreen({ route: nav }: NativeStackScreenProps<ParamList, 'LinkedServices'>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<LinkedService[]>>({ kind: 'loading' });
  const [notice, setNotice] = useState<string>();
  const keys = useRef(new Map<string, IdempotencyKey>());
  const preview = nav.params?.state;
  useAnnounce(notice);
  const load = useCallback(() => {
    let live = true;
    const forced = previewState<LinkedService[]>(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    provider.getLinkedServices().then((r) => live && setState(toState(r.ok ? { ok: true, value: r.value.length ? previewServices(r.value, preview) : null } : r)));
    return () => { live = false; };
  }, [preview]);
  useEffect(load, [load]);
  const act = async (service: LinkedService, intent: 'connect' | 'disconnect') => {
    const slot = `${service.id}:${intent}`;
    const key = keys.current.get(slot) ?? (keys.current.set(slot, newKey()), keys.current.get(slot)!);
    const patch = (next: LinkedService) => { setNotice(`${next.name}: ${serviceView(next).note}`); setState((s) => (s.kind === 'ready' ? { kind: 'ready', data: s.data.map((x) => (x.id === service.id ? next : x)) } : s)); };
    if (intent === 'connect') patch({ ...service, status: 'connecting', note: undefined });
    const r = intent === 'connect' ? await provider.connectService(service.id, key) : await provider.disconnectService(service.id, key);
    if (r.ok) keys.current.delete(slot);
    patch(intent === 'connect' ? afterConnect(service, r) : afterDisconnect(service, r));
  };
  const primaryId = state.kind === 'ready' ? primaryServiceId(state.data) : undefined;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{route('LinkedServices').title}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('LinkedServices')} onAction={load} /> : state.data.map((s) => {
        const v = serviceView(s);
        return (
          <View key={s.id} style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
            <View style={styles.row}>
              <Text variant="label">{s.name}</Text>
              <View accessible accessibilityRole={v.alert ? 'alert' : 'text'} accessibilityLabel={`${s.name}: ${v.badge}`}
                style={[styles.badge, { borderColor: color.border, borderWidth: v.alert ? border.thick : border.thin }]}>
                <Text variant="caption">{v.badge}</Text>
              </View>
            </View>
            <Text variant="caption" muted accessibilityLiveRegion="polite">{v.note}</Text>
            <Button label={v.action} hint={s.name} variant={s.id === primaryId ? 'primary' : 'secondary'} disabled={v.busy} onPress={() => v.intent && act(s, v.intent)} />
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, badge: { paddingHorizontal: space[2], paddingVertical: space[1] },
  card: { gap: space[3], padding: space[4], borderWidth: border.thin, borderRadius: radius.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
});
