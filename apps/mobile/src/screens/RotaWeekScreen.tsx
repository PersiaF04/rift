import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { Household, IdempotencyKey } from '../api/types.ts';
import { claimConflict, claimFeedback, days, firstClaim, rotaWeek, swapFeedback, swapTarget } from '../house/rota.ts';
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

// S14: weekly rota with idempotent claim/swap actions and live "Sam claimed it first" conflict state.
export function RotaWeekScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const screen = route(nav.name);
  const next = destination(nav.name, nav.params);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const [house, setHouse] = useState<Household | null>(null);
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  const keys = useRef(new Map<string, IdempotencyKey>());

  useEffect(() => {
    let active = true;
    provider.getHousehold().then((r) => active && r.ok && setHouse(r.value));
    return () => { active = false; };
  }, [state.kind]);

  const week = house ? rotaWeek(house.members, house.chores, house.claims) : [];
  const peer = house ? swapTarget(house.members, house.me) : undefined;
  const mySlot = house ? week.find((s) => (firstClaim(s.claims)?.memberId ?? s.member.id) === house.me) : undefined;
  const conflict = house ? claimConflict(week, house.me) : undefined;
  const note = status ?? (conflict ? `${conflict.first.name} claimed it first: ${days[conflict.day]}, ${conflict.chore}. Pick another day.` : undefined);

  const keyFor = (id: string) => keys.current.get(id) ?? (keys.current.set(id, newKey()), keys.current.get(id)!);
  const claim = async (day: number, chore: string) => {
    setBusy(true);
    const r = await provider.claimSlot(day, keyFor(`c-${day}`));
    if (r.ok) { keys.current.delete(`c-${day}`); setHouse(r.value.household); }
    setStatus(claimFeedback(r, day, chore));
    setBusy(false);
  };
  const swap = async () => {
    if (!peer || !mySlot) return;
    setBusy(true);
    const id = `s-${mySlot.day}-${peer.id}`;
    const r = await provider.swapSlot(mySlot.day, peer.id, keyFor(id));
    if (r.ok) { keys.current.delete(id); setHouse(r.value); }
    setStatus(swapFeedback(r, mySlot.day, mySlot.chore, peer.name));
    setBusy(false);
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{screen.title}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor(nav.name)} onAction={retry} /> : (
        <>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          {week.map((s) => (
            <View key={s.day} style={styles.row}>
              <Text style={styles.slot}>{`${days[s.day]}: ${s.chore}, ${firstClaim(s.claims)?.name ?? s.member.name}`}</Text>
              <Button label={`Claim ${days[s.day]}`} variant="secondary" disabled={busy} onPress={() => claim(s.day, s.chore)} />
            </View>
          ))}
          {peer && mySlot ? <Button label={`Swap ${days[mySlot.day]} with ${peer.name}`} variant="secondary" disabled={busy} onPress={swap} /> : null}
          {screen.primary ? <Button label={screen.primary.label} disabled={!next} onPress={() => next && navigation.push(next.name, next.params)} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[3], padding: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  slot: { flex: 1 },
});
