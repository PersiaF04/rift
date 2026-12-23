import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household } from '../api/types.ts';
import { claimConflict, rotaWeek } from '../house/rota.ts';
import { DEFAULT_CHORES, fairAssignments, parseMembers } from '../house/setup.ts';
import { formatWeekday, t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { houseChatNote } from './houseChatNote.ts';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
type HouseState = ScreenState<Household>;
type Nav = NativeStackScreenProps<ParamList, RouteName>['navigation'];
const toHouseState = (r: Awaited<ReturnType<typeof provider.getHousehold>>): HouseState =>
  !r.ok ? (r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true })
    : r.value && r.value.members.length >= 2 ? { kind: 'ready', data: r.value } : { kind: 'empty' };
const matesOf = (h: Household | null) => h ? h.members.filter((m) => m.id !== h.me).map((m) => m.name).join(', ') : 'Sam, Ali, Jo';
const leadOf = (h: Household | null) => h?.members.find((m) => m.id === h.me)?.name ?? 'You';

// S13: household overview, effort-fair rota setup (from empty or ready), and house-chat opt-in (E6.R6).
export function HouseholdScreen({ navigation, route }: NativeStackScreenProps<ParamList, RouteName>) {
  const [state, setState] = useState<ScreenState<Household>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const preview = previewState(route.params?.state) as ScreenState<Household> | undefined;
  useEffect(() => {
    if (preview) return setState(preview);
    let alive = true;
    setState({ kind: 'loading' });
    provider.getHousehold().then((r) => alive && setState(toHouseState(r)));
    return () => { alive = false; };
  }, [attempt, preview]);
  if (state.kind !== 'ready' && state.kind !== 'empty') return <StateView state={state} copy={copyFor('Household')} onAction={() => setAttempt((n) => n + 1)} />;
  return <HouseholdBody house={state.kind === 'ready' ? state.data : null} onHouse={(h) => setState({ kind: 'ready', data: h })} navigation={navigation} />;
}

function HouseholdBody({ house, onHouse, navigation }: { house: Household | null; onHouse: (h: Household) => void; navigation: Nav }) {
  const { color } = useTheme();
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [status, setStatus] = useState<string>();
  const [houseName, setHouseName] = useState(house?.name ?? 'Flat 3'), [mateText, setMateText] = useState(() => matesOf(house));
  useAnnounce(status);
  const draft = parseMembers(mateText, leadOf(house));
  const planLine = fairAssignments(draft, DEFAULT_CHORES).map((p) => `${p.chore}: ${p.member.name}`).join(' · ');
  const showForm = !house || editing, card = [styles.card, { backgroundColor: color.surface, borderColor: color.border }];
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const r = await provider.saveHouseholdRota(houseName, draft, DEFAULT_CHORES.map((c) => c.name), newKey());
    setBusy(false);
    if (r.ok) { onHouse(r.value); setEditing(false); setStatus(`Saved ${r.value.members.length}-person rota for ${r.value.name}.`); }
    else setStatus(r.error.kind === 'invalid' ? r.error.message : "That didn't save. Try again.");
  };
  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: color.ground }]}>
      {house ? <HouseCard house={house} planLine={planLine} editing={editing} onEdit={() => setEditing((v) => !v)} onNav={(to) => navigation.navigate(to)} />
        : <StateView state={{ kind: 'empty' }} copy={copyFor('Household')} />}
      {showForm && <RotaForm card={card} houseName={houseName} mateText={mateText} onName={setHouseName} onMates={setMateText} preview={house ? undefined : planLine} />}
      {house && <SystemPanel kicker={t('household.chatKicker')}><HouseChatToggle house={house} onHouse={onHouse} /></SystemPanel>}
      {status && <Text variant="body" accessibilityLiveRegion="polite">{status}</Text>}
      {showForm ? <Button label={`Save ${draft.length}-person rota`} disabled={busy} onPress={save} />
        : <Button label={t('route.Household.primary')} onPress={() => navigation.navigate('RotaWeek')} />}
    </ScrollView>
  );
}

function HouseChatToggle({ house, onHouse }: { house: Household; onHouse: (h: Household) => void }) {
  const [failed, setFailed] = useState(false);
  const change = async (next: boolean) => {
    onHouse({ ...house, chatOptIn: next });
    const r = await provider.setChatOptIn(next, newKey());
    setFailed(!r.ok);
    onHouse(r.ok ? r.value : { ...house, chatOptIn: !next });
  };
  return <SwitchRow label={t('household.chatLabel')} value={house.chatOptIn} onValueChange={change} note={houseChatNote({ on: house.chatOptIn, failed, chatLink: house.chatLink ?? null })} />;
}
function RotaForm({ card, houseName, mateText, onName, onMates, preview }: { card: object[]; houseName: string; mateText: string; onName: (s: string) => void; onMates: (s: string) => void; preview?: string }) {
  const { color } = useTheme(), input = [styles.input, { color: color.text, borderColor: color.border }];
  return (<View style={card}>
    <TextInput value={houseName} onChangeText={onName} placeholder={t('household.houseName')} placeholderTextColor={color.textMuted} accessibilityLabel={t('household.houseName')} style={input} />
    <TextInput value={mateText} onChangeText={onMates} placeholder={t('household.matesPlaceholder')} placeholderTextColor={color.textMuted} accessibilityLabel={t('household.matesLabel')} style={input} />
    {preview && <Text variant="caption" muted>{preview}</Text>}
  </View>);
}
function HouseCard({ house, planLine, editing, onEdit, onNav }: { house: Household; planLine: string; editing: boolean; onEdit: () => void; onNav: (to: 'Invite' | 'SpotCheck') => void }) {
  const { color } = useTheme();
  const conflict = claimConflict(rotaWeek(house.members, house.chores, house.claims), house.me);
  return (<SystemPanel kicker={t('household.kicker')} title={house.name}>
    <Text variant="body">{house.members.map((m) => (m.id === house.me ? `${m.name} (you)` : m.name)).join(', ')}</Text>
    <Text variant="caption" muted>{planLine}</Text>
    {conflict && <View accessibilityRole="alert" style={[styles.alert, { borderLeftColor: color.action }]}><Text variant="caption">{t('load.conflict', { name: conflict.first.name, day: formatWeekday(conflict.day), chore: conflict.chore })}</Text></View>}
    <View style={styles.row}>
      <Button label={editing ? 'Cancel setup' : 'Set up rota'} variant="secondary" onPress={onEdit} />
      <Button label={t('household.invite')} variant="secondary" onPress={() => onNav('Invite')} />
      <Button label={t('household.spotCheck')} variant="secondary" onPress={() => onNav('SpotCheck')} />
    </View>
  </SystemPanel>);
}
const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] }, card: { padding: space[4], borderRadius: radius.sm, borderWidth: 1, gap: space[2] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }, alert: { borderLeftWidth: border.thick, paddingLeft: space[3], paddingVertical: space[1] }, input: { minHeight: touchTarget, paddingHorizontal: space[4], borderWidth: 1, borderRadius: radius.sm },
});
