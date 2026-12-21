import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { KeeperSettingsInput, KeeperTone } from '../api/types.ts';
import { formatHour, keyValueSettingsStorage, saveKeeperSettings, stepHour, syncKeeperSettings, toneCopy, validateQuietHours } from '../keeper/settings.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const storage = keyValueSettingsStorage(AsyncStorage);

const newKey = createKeyFactory(randomUUID);
const tones: readonly KeeperTone[] = ['strict', 'encouraging'];

// S23 (E7.R4): Keeper tone (strict or encouraging) and quiet hours, persisted locally and synced.
export function KeeperSettingsScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const preview = previewState(nav.params?.state) as ScreenState<unknown> | undefined;
  const [state, setState] = useState<ScreenState<unknown>>({ kind: 'loading' });
  const [draft, setDraft] = useState<KeeperSettingsInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    const res = await syncKeeperSettings(provider, storage);
    if (!res.ok) return setState(res.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
    setDraft({ tone: res.settings.tone, quietHours: res.settings.quietHours });
    setNote(res.synced ? '' : 'Saved on this phone. Will sync when online.');
    setState({ kind: 'ready', data: res.settings });
  }, []);
  useEffect(() => { if (!preview) void load(); }, [load, preview]);
  const active = preview ?? state, invalid = draft ? validateQuietHours(draft.quietHours) : null;
  useAnnounce(invalid ?? (note || undefined));
  const setQuiet = (p: Partial<KeeperSettingsInput['quietHours']>) => { if (draft) setDraft({ ...draft, quietHours: { ...draft.quietHours, ...p } }); };
  const save = async () => {
    if (!draft || invalid) return;
    setSaving(true);
    const res = await saveKeeperSettings(draft, provider, storage, newKey());
    setSaving(false);
    setNote(!res.ok ? (res.error.kind === 'invalid' ? res.error.message : "That didn't save.") : res.synced ? 'Saved and synced.' : 'Saved on this phone. Will sync when online.');
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">Keeper settings</Text>
      {active.kind !== 'ready' ? <StateView state={active} copy={copyFor('KeeperSettings')} onAction={load} /> : draft ? (
        <>
          <Text variant="label">Keeper tone</Text>
          <View style={styles.row}>{tones.map((t) => <Button key={t} variant="secondary" label={draft.tone === t ? `${toneCopy[t].label} (selected)` : toneCopy[t].label} onPress={() => setDraft({ ...draft, tone: t })} />)}</View>
          <Text variant="caption" muted>{toneCopy[draft.tone].sample}</Text>
          <SwitchRow
            label="Quiet hours"
            note={draft.quietHours.enabled ? `Silent ${formatHour(draft.quietHours.startHour)} to ${formatHour(draft.quietHours.endHour)}` : 'Off'}
            value={draft.quietHours.enabled}
            onValueChange={(enabled) => setQuiet({ enabled })}
          />
          {draft.quietHours.enabled ? (['startHour', 'endHour'] as const).map((f) => (
            <View key={f} style={styles.row}>
              <Text variant="body" style={styles.flex}>{f === 'startHour' ? 'Start' : 'End'}: {formatHour(draft.quietHours[f])}</Text>
              <Button variant="secondary" label={f === 'startHour' ? 'Earlier start' : 'Earlier end'} onPress={() => setQuiet({ [f]: stepHour(draft.quietHours[f], -1) })} />
              <Button variant="secondary" label={f === 'startHour' ? 'Later start' : 'Later end'} onPress={() => setQuiet({ [f]: stepHour(draft.quietHours[f], 1) })} />
            </View>
          )) : null}
          {invalid || note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{invalid ?? note}</Text> : null}
          <Button label={saving ? 'Saving' : 'Save'} disabled={saving || !!invalid} onPress={save} />
        </>
      ) : null}
    </ScrollView>
  );
}
const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }, flex: { flex: 1 } });
