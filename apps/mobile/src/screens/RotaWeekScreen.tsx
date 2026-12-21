import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { ApiResult, Household, IdempotencyKey } from '../api/types.ts';
import { claimConflict, claimFeedback, days, firstClaim, rotaWeek, slotOwner, swapPeers, swapRequestFeedback, swapResponseFeedback } from '../house/rota.ts';
import { destination, type ParamList } from '../navigation/linking.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);

// S14: weekly rota with idempotent claims, swap requests (with acceptance), and "Sam claimed it first".
export function RotaWeekScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const screen = route(nav.name), next = destination(nav.name, nav.params), { state, retry } = useScreen(nav.name, nav.params?.state);
  const [house, setHouse] = useState<Household | null>(null), [peerId, setPeerId] = useState<string>(), [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; seq: number }>(), keys = useRef(new Map<string, IdempotencyKey>());

  useEffect(() => {
    let active = true;
    provider.getHousehold().then((r) => active && r.ok && setHouse(r.value));
    return () => { active = false; };
  }, [state.kind]);

  useAnnounce(feedback?.text, feedback?.seq);
  const week = house ? rotaWeek(house.members, house.chores, house.claims) : [];
  const peers = house ? swapPeers(house.members, house.me) : [], peer = peers.find((m) => m.id === peerId) ?? peers[0];
  const incoming = (house?.swaps ?? []).filter((s) => s.status === 'pending' && s.toMemberId === house?.me);
  const conflict = house ? claimConflict(week, house.me) : undefined;
  const note = feedback?.text ?? (conflict ? `${conflict.first.name} claimed it first: ${days[conflict.day]}, ${conflict.chore}. Pick another day.` : undefined);
  const nameOf = (id: string) => house?.members.find((m) => m.id === id)?.name ?? id;
  const keyFor = (id: string) => keys.current.get(id) ?? (keys.current.set(id, newKey()), keys.current.get(id)!);
  const run = async <T,>(id: string, call: (k: IdempotencyKey) => Promise<ApiResult<T>>, pick: (v: T) => Household, msg: (r: ApiResult<T>) => string) => {
    setBusy(true);
    const r = await call(keyFor(id));
    if (r.ok) { keys.current.delete(id); setHouse(pick(r.value)); }
    setFeedback((p) => ({ text: msg(r), seq: (p?.seq ?? 0) + 1 }));
    setBusy(false);
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{screen.title}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor(nav.name)} onAction={retry} /> : (
        <>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          {peers.length > 0 && (
            <View style={styles.row}>
              <Text variant="caption" muted>{`Swap with: ${peer?.name ?? ''}`}</Text>
              {peers.map((p) => <Button key={p.id} label={p.id === peer?.id ? `${p.name} (selected)` : p.name} variant="secondary" onPress={() => setPeerId(p.id)} />)}
            </View>
          )}
          {incoming.map((s) => (
            <View key={s.id} style={styles.row}>
              <Text style={styles.slot}>{`${nameOf(s.fromMemberId)} offered ${days[s.day]} (${week[s.day]?.chore ?? 'Chore'})`}</Text>
              <Button label={`Accept ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`r-${s.id}-1`, (k) => provider.respondSwap(s.id, true, k), (h) => h, (r) => swapResponseFeedback(r, s.day, week[s.day]?.chore ?? 'Chore', nameOf(s.fromMemberId), true))} />
              <Button label={`Decline ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`r-${s.id}-0`, (k) => provider.respondSwap(s.id, false, k), (h) => h, (r) => swapResponseFeedback(r, s.day, week[s.day]?.chore ?? 'Chore', nameOf(s.fromMemberId), false))} />
            </View>
          ))}
          {week.map((s) => (
            <View key={s.day} style={styles.row}>
              <Text style={styles.slot}>{`${days[s.day]}: ${s.chore}, ${firstClaim(s.claims)?.name ?? s.member.name}`}</Text>
              {slotOwner(s) === house?.me && peer
                ? <Button label={`Swap ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`s-${s.day}-${peer.id}`, (k) => provider.requestSwap(s.day, peer.id, k), (h) => h, (r) => swapRequestFeedback(r, s.day, s.chore, peer.name))} />
                : <Button label={`Claim ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`c-${s.day}`, (k) => provider.claimSlot(s.day, k), (v) => v.household, (r) => claimFeedback(r, s.day, s.chore))} />}
            </View>
          ))}
          {screen.primary && <Button label={screen.primary.label} disabled={!next} onPress={() => next && navigation.push(next.name, next.params)} />}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[3], padding: space[4] }, row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] }, slot: { flex: 1 } });
