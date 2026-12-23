import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { ApiResult, Household, IdempotencyKey, Member } from '../api/types.ts';
import { claimConflict, claimFeedback, days, firstClaim, openOffers, rotaWeek, slotActions, swapPeers, swapRequestFeedback, swapResponseFeedback } from '../house/rota.ts';
import { destination, opener, type ParamList } from '../navigation/linking.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { t } from '../i18n/index.ts';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);

function rotaView(house: Household | null, peerId?: string) {
  if (!house) return { week: [], peers: [], peer: undefined, incoming: [], conflictNote: undefined };
  const week = rotaWeek(house.members, house.chores, house.claims);
  const peers = swapPeers(house.members, house.me), conflict = claimConflict(week, house.me);
  return {
    week, peers, peer: peers.find((m) => m.id === peerId) ?? peers[0],
    incoming: openOffers(house.swaps ?? [], week, house.me),
    conflictNote: conflict ? `${conflict.first.name} claimed it first: ${days[conflict.day]}, ${conflict.chore}. Pick another day.` : undefined,
  };
}

// S14: weekly rota with idempotent claims, swap requests (with acceptance), and "Sam claimed it first".
export function RotaWeekScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const screen = route(nav.name), next = destination(nav.name, nav.params), { state, retry } = useScreen(nav.name, nav.params?.state);
  const [house, setHouse] = useState<Household | null>(null);
  const [peerId, setPeerId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const keys = useRef(new Map<string, IdempotencyKey>());

  useEffect(() => {
    let active = true;
    provider.getHousehold().then((r) => active && r.ok && setHouse(r.value));
    return () => { active = false; };
  }, [state.kind]);

  useAnnounce(status);
  const { week, peers, peer, incoming, conflictNote } = rotaView(house, peerId);
  const note = status ?? conflictNote;
  const nameOf = (id: string) => house?.members.find((m) => m.id === id)?.name ?? id;
  const keyFor = (id: string) => keys.current.get(id) ?? (keys.current.set(id, newKey()), keys.current.get(id)!);
  const run = async <T,>(
    id: string,
    call: { (k: IdempotencyKey): Promise<ApiResult<T>> },
    pick: (v: T) => Household,
    msg: (r: ApiResult<T>) => string,
  ) => {
    setBusy(true);
    const r = await call(keyFor(id));
    if (r.ok) { keys.current.delete(id); setHouse(pick(r.value)); }
    setStatus(msg(r));
    setBusy(false);
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor(nav.name)} onAction={retry} /> : (
        <>
          <RotaAlert note={note} />
          {incoming.length > 0 && (
            <SystemPanel kicker={t('rota.offersKicker')} accent>
              {incoming.map((s) => (
                <View key={s.id} style={styles.row}>
                  <Text style={styles.slot}>{`${nameOf(s.fromMemberId)} offered ${days[s.day]} (${week[s.day]?.chore ?? 'Chore'})`}</Text>
                  <Button label={`Accept ${days[s.day]}`} disabled={busy} onPress={() => run(`r-${s.id}-1`, (k) => provider.respondSwap(s.id, true, k), (h) => h, (r) => swapResponseFeedback(r, s.day, week[s.day]?.chore ?? 'Chore', nameOf(s.fromMemberId), true))} />
                  <Button label={`Decline ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`r-${s.id}-0`, (k) => provider.respondSwap(s.id, false, k), (h) => h, (r) => swapResponseFeedback(r, s.day, week[s.day]?.chore ?? 'Chore', nameOf(s.fromMemberId), false))} />
                </View>
              ))}
            </SystemPanel>
          )}
          <SystemPanel kicker={t('rota.kicker')}>
            <PeerPicker peers={peers} selected={peer?.id} onPick={setPeerId} />
            {week.map((s) => (
              <View key={s.day} style={[styles.row, styles.day, { borderTopColor: color.border }]}>
                <Text variant="label" style={styles.dayName}>{days[s.day]}</Text>
                <View style={styles.slot}>
                  <Text>{s.chore}</Text>
                  <Text variant="caption" muted>{firstClaim(s.claims)?.name ?? s.member.name}</Text>
                </View>
                {house ? slotActions(s, house.me, !!peer).map((a) => (a === 'swap' && peer
                  ? <Button key={a} label={`Swap ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`s-${s.day}-${peer.id}`, (k) => provider.requestSwap(s.day, peer.id, k), (h) => h, (r) => swapRequestFeedback(r, s.day, s.chore, peer.name))} />
                  : <Button key={a} label={`Claim ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => run(`c-${s.day}`, (k) => provider.claimSlot(s.day, k), (v) => v.household, (r) => claimFeedback(r, s.day, s.chore))} />)) : null}
              </View>
            ))}
          </SystemPanel>
          {screen.primary && <Button label={screen.primary.label} disabled={!next} onPress={() => next && opener(navigation).push(next.name, next.params)} />}
        </>
      )}
    </ScrollView>
  );
}

function RotaAlert({ note }: { note?: string }) {
  const { color } = useTheme();
  if (!note) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.alert, { borderLeftColor: color.action, backgroundColor: color.surface }]}>
      <Text variant="caption">{note}</Text>
    </View>
  );
}

function PeerPicker({ peers, selected, onPick }: { peers: Member[]; selected?: string; onPick: (id: string) => void }) {
  if (peers.length === 0) return null;
  return (
    <View style={styles.row}>
      <Text variant="caption" muted>{t('rota.swapWith')}</Text>
      {peers.map((p) => <Button key={p.id} label={p.id === selected ? `${p.name} (selected)` : p.name} variant="secondary" onPress={() => onPick(p.id)} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] }, slot: { flex: 1, gap: 2 },
  day: { borderTopWidth: border.thin, paddingTop: space[3] }, dayName: { width: 40 },
  alert: { borderLeftWidth: border.thick, paddingHorizontal: space[3], paddingVertical: space[2] },
});
