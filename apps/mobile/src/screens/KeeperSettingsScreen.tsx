import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { KeeperSettingsInput, KeeperTone, QuietHours } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { formatHour, keyValueSettingsStorage, saveKeeperSettings, stepHour, syncKeeperSettings, toneOptions, validateQuietHours } from '../keeper/settings.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const storage = keyValueSettingsStorage(AsyncStorage);

const newKey = createKeyFactory(randomUUID);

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
    setNote(res.synced ? '' : t('keeper.savedLocal'));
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
    setNote(!res.ok ? (res.error.kind === 'invalid' ? res.error.message : t('keeper.saveFailed')) : t(res.synced ? 'keeper.savedSynced' : 'keeper.savedLocal'));
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {active.kind !== 'ready' ? <StateView state={active} copy={copyFor('KeeperSettings')} onAction={load} /> : draft ? (
        <KeeperEditor draft={draft} invalid={invalid} note={note} saving={saving} onDraft={setDraft} onQuiet={setQuiet} onSave={save} />
      ) : null}
    </ScrollView>
  );
}

type EditorProps = {
  draft: KeeperSettingsInput; invalid: string | null; note: string; saving: boolean;
  onDraft: (d: KeeperSettingsInput) => void; onQuiet: QuietProps['onChange']; onSave: () => void;
};
// The editor: tone, quiet hours, the validation or save note, and Save as the one primary action.
function KeeperEditor({ draft, invalid, note, saving, onDraft, onQuiet, onSave }: EditorProps) {
  const { color } = useTheme();
  return (
    <>
      <SystemPanel kicker={t('keeper.toneKicker')} title={t('keeper.tone')} accent>
        <ToneGroup tone={draft.tone} onChange={(tone) => onDraft({ ...draft, tone })} />
      </SystemPanel>
      <QuietHoursPanel quiet={draft.quietHours} onChange={onQuiet} />
      {invalid || note ? <Text variant="caption" style={invalid ? { color: color.danger } : undefined} muted={!invalid} accessibilityLiveRegion="polite">{invalid ?? note}</Text> : null}
      <PrimaryButton label={saving ? t('keeper.saving') : t('route.KeeperSettings.primary')} disabled={saving || !!invalid} onPress={onSave} />
    </>
  );
}

type QuietProps = { quiet: QuietHours; onChange: (p: Partial<QuietHours>) => void };
const steps = [
  { field: 'startHour', label: 'keeper.start', earlier: 'keeper.earlierStart', later: 'keeper.laterStart' },
  { field: 'endHour', label: 'keeper.end', earlier: 'keeper.earlierEnd', later: 'keeper.laterEnd' },
] as const;
// Quiet hours: the switch, then one stepper per edge with the hour as its heading.
function QuietHoursPanel({ quiet, onChange }: QuietProps) {
  const { color } = useTheme();
  return (
    <SystemPanel kicker={t('keeper.quietKicker')} title={t('keeper.quietTitle')}>
      <SwitchRow label={t('keeper.quietHours')} value={quiet.enabled} onValueChange={(enabled) => onChange({ enabled })}
        note={quiet.enabled ? t('keeper.silent', { start: formatHour(quiet.startHour), end: formatHour(quiet.endHour) }) : t('keeper.off')} />
      {quiet.enabled ? steps.map((s) => (
        <View key={s.field} style={[styles.stepper, { borderTopColor: color.border }]}>
          <Text variant="label">{t(s.label, { hour: formatHour(quiet[s.field]) })}</Text>
          <View style={styles.row}>
            <View style={styles.flex}><Button variant="secondary" label={t(s.earlier)} onPress={() => onChange({ [s.field]: stepHour(quiet[s.field], -1) })} /></View>
            <View style={styles.flex}><Button variant="secondary" label={t(s.later)} onPress={() => onChange({ [s.field]: stepHour(quiet[s.field], 1) })} /></View>
          </View>
        </View>
      )) : null}
    </SystemPanel>
  );
}

// One radio card per tone: the sample line shows how the Keeper will speak before the tone is saved.
function ToneGroup({ tone, onChange }: { tone: KeeperTone; onChange: (tone: KeeperTone) => void }) {
  const { color } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('keeper.tone')} style={styles.group}>
      {toneOptions(tone).map((o) => (
        <Pressable key={o.tone} accessibilityRole="radio" accessibilityState={{ checked: o.checked }} accessibilityLabel={o.label} accessibilityHint={o.sample}
          onPress={() => onChange(o.tone)} style={[styles.option, { borderColor: o.checked ? color.action : color.border, backgroundColor: color.ground }]}>
          <View style={styles.optionHead}>
            <View style={[styles.mark, { borderColor: o.checked ? color.action : color.border, backgroundColor: o.checked ? color.action : 'transparent' }]} />
            <Text variant="label">{o.label}</Text>
          </View>
          <Text variant="caption" muted>{o.sample}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  group: { gap: space[2] },
  option: { minHeight: touchTarget, minWidth: touchTarget, gap: space[1], padding: space[3], borderWidth: border.thin, borderRadius: radius.sm },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  mark: { width: 12, height: 12, borderWidth: border.thin, borderRadius: radius.sm },
  stepper: { gap: space[2], paddingTop: space[3], borderTopWidth: border.thin },
  row: { flexDirection: 'row', gap: space[2] },
  flex: { flex: 1 },
});
