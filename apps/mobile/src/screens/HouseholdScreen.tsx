import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household } from '../api/types.ts';
import { DEFAULT_CHORES, fairAssignments, parseMembers } from '../house/setup.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const chatLabel = 'The Keeper posts in the house chat';
const chatNotes = { failed: "That didn't save. Try again.",
  on: 'On. Posting starts once your house chat is linked. Never proof photos.', off: 'Off. Nothing is posted.' };

// S13: household overview, 4-person effort-fair rota setup, and house-chat opt-in (E6.R6).
export function HouseholdScreen({ navigation, route }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Household>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [houseName, setHouseName] = useState('Flat 3');
  const [mateText, setMateText] = useState('Sam, Ali, Jo');
  const [chatFailed, setChatFailed] = useState(false);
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
      if (r.ok && r.value) {
        setHouseName(r.value.name);
        setMateText(r.value.members.filter((m) => m.id !== r.value!.me).map((m) => m.name).join(', '));
        setState(r.value.members.length >= 2 ? { kind: 'ready', data: r.value } : { kind: 'empty' });
      } else setState(r.ok ? { kind: 'empty' } : r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
    });
    return () => { alive = false; };
  }, [attempt, preview]);

  if (state.kind !== 'ready') return <StateView state={state} copy={copyFor('Household')} onAction={() => setAttempt((n) => n + 1)} />;

  const house = state.data;
  const draftMembers = parseMembers(mateText, house.members.find((m) => m.id === house.me)?.name ?? 'Persia');
  const plan = fairAssignments(draftMembers, DEFAULT_CHORES);

  const toggleChat = async (next: boolean) => {
    setState({ kind: 'ready', data: { ...house, chatOptIn: next } });
    const r = await provider.setChatOptIn(next, newKey());
    setChatFailed(!r.ok);
    setState({ kind: 'ready', data: r.ok ? r.value : { ...house, chatOptIn: !next } });
  };

  const saveSetup = async () => {
    if (busy) return;
    setBusy(true);
    const r = await provider.saveHouseholdRota(houseName, draftMembers, DEFAULT_CHORES.map((c) => c.name), newKey());
    setBusy(false);
    if (r.ok) { setState({ kind: 'ready', data: r.value }); setEditing(false); setStatus(`Saved ${r.value.members.length}-person rota for ${r.value.name}.`); }
    else setStatus(r.error.kind === 'invalid' ? r.error.message : "That didn't save. Try again.");
  };

  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: color.ground }]}>
      <Text variant="title" accessibilityRole="header">{house.name}</Text>
      <View style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
        <Text variant="body">{house.members.map((m) => (m.id === house.me ? `${m.name} (you)` : m.name)).join(', ')}</Text>
        <Text variant="caption" muted>{plan.map((p) => `${p.chore}: ${p.member.name}`).join(' · ')}</Text>
        <View style={styles.row}>
          <Button label={editing ? 'Cancel setup' : 'Set up 4-person rota'} variant="secondary" onPress={() => setEditing((v) => !v)} />
          <Button label="Invite" variant="secondary" onPress={() => navigation.navigate('Invite')} />
        </View>
      </View>
      {editing ? (
        <View style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
          <TextInput value={houseName} onChangeText={setHouseName} placeholder="House name" placeholderTextColor={color.textMuted}
            accessibilityLabel="House name" style={[styles.input, { color: color.text, borderColor: color.border }]} />
          <TextInput value={mateText} onChangeText={setMateText} placeholder="Sam, Ali, Jo" placeholderTextColor={color.textMuted}
            accessibilityLabel="Housemates, comma separated" style={[styles.input, { color: color.text, borderColor: color.border }]} />
        </View>
      ) : null}
      <SwitchRow label={chatLabel} value={house.chatOptIn} onValueChange={toggleChat}
        note={chatNotes[chatFailed ? 'failed' : house.chatOptIn ? 'on' : 'off']} />
      {status ? <Text variant="body" accessibilityLiveRegion="polite">{status}</Text> : null}
      {editing ? <Button label="Save 4-person rota" disabled={busy} onPress={saveSetup} />
        : <Button label="Claim my turn" onPress={() => navigation.navigate('RotaWeek')} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] },
  card: { padding: space[4], borderRadius: radius.sm, borderWidth: 1, gap: space[2] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  input: { minHeight: touchTarget, paddingHorizontal: space[4], borderWidth: 1, borderRadius: radius.sm },
});
