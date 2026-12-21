import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { KIND_LABEL, NOTIFICATION_KINDS, type NotificationKind } from '../notifications/deepLinks.ts';
import {
  afterSave, defaultNotificationSettings, saveStatusNote, validateNotificationSettings,
  type NotificationSettings, type NotificationSettingsActions, type SaveState,
} from '../notifications/settings.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';

const defaultNewKey = createKeyFactory(randomUUID);
type Props = { initial?: NotificationSettings; actions: NotificationSettingsActions; newKey?: () => IdempotencyKey };

// S23: Notifications settings — per-kind toggles, quiet hours, weekly cap, smart send time, Save.
export function NotificationSettingsScreen({ initial = defaultNotificationSettings(), actions, newKey = defaultNewKey }: Props) {
  const { color } = useTheme();
  const [settings, setSettings] = useState<NotificationSettings>(initial);
  const [capText, setCapText] = useState(String(initial.weeklyCap));
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const keyRef = useRef<IdempotencyKey | null>(null);

  const edit = (next: NotificationSettings) => { keyRef.current = null; setSaveState({ kind: 'idle' }); setSettings(next); };
  const toggleKind = (k: NotificationKind, on: boolean) => edit({ ...settings, kinds: { ...settings.kinds, [k]: on } });
  const validation = validateNotificationSettings(settings);
  const note = validation ?? saveStatusNote(saveState);
  const inputStyle = [styles.input, { color: color.text, borderColor: color.border, backgroundColor: color.surface }];

  const save = async () => {
    if (validation) return;
    keyRef.current ??= newKey();
    setSaveState({ kind: 'saving' });
    const res = await actions.saveSettings(settings, keyRef.current);
    if (res.ok) keyRef.current = null;
    setSaveState(afterSave(res));
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: color.ground }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="title">Notification settings</Text>
        <View style={styles.section}>
          <Text variant="label">Nudge kinds</Text>
          {NOTIFICATION_KINDS.map((k) => (
            <View key={k} style={styles.row}>
              <Text style={styles.flex}>{KIND_LABEL[k]}</Text>
              <Switch value={settings.kinds[k]} onValueChange={(v) => toggleKind(k, v)} accessibilityLabel={KIND_LABEL[k]} />
            </View>
          ))}
        </View>
        <View style={styles.section}>
          <View style={styles.row}>
            <Text variant="label" style={styles.flex}>Quiet hours</Text>
            <Switch value={settings.quietHours.enabled} accessibilityLabel="Quiet hours"
              onValueChange={(enabled) => edit({ ...settings, quietHours: { ...settings.quietHours, enabled } })} />
          </View>
          {settings.quietHours.enabled ? (
            <View style={styles.row}>
              <TextInput value={settings.quietHours.start} accessibilityLabel="Quiet hours start" placeholder="22:00"
                placeholderTextColor={color.textMuted} style={inputStyle}
                onChangeText={(start) => edit({ ...settings, quietHours: { ...settings.quietHours, start } })} />
              <Text variant="caption" muted>to</Text>
              <TextInput value={settings.quietHours.end} accessibilityLabel="Quiet hours end" placeholder="08:00"
                placeholderTextColor={color.textMuted} style={inputStyle}
                onChangeText={(end) => edit({ ...settings, quietHours: { ...settings.quietHours, end } })} />
            </View>
          ) : null}
        </View>
        <View style={styles.section}>
          <Text variant="label">Weekly cap</Text>
          <TextInput value={capText} keyboardType="number-pad" accessibilityLabel="Weekly cap"
            placeholderTextColor={color.textMuted} style={inputStyle}
            onChangeText={(t) => { setCapText(t); edit({ ...settings, weeklyCap: Number(t) }); }} />
          <View style={styles.row}>
            <Text style={styles.flex}>Smart send time from energy pattern</Text>
            <Switch value={settings.smartSendTime} accessibilityLabel="Smart send time from energy pattern"
              onValueChange={(smartSendTime) => edit({ ...settings, smartSendTime })} />
          </View>
        </View>
        {note ? <Text variant="caption" muted={!validation} accessibilityLiveRegion="polite">{note}</Text> : null}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: color.border, backgroundColor: color.ground }]}>
        <Button label={saveState.kind === 'saving' ? 'Saving' : 'Save'} disabled={Boolean(validation) || saveState.kind === 'saving'} onPress={save} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, content: { gap: space[4], padding: space[4] }, section: { gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] }, flex: { flex: 1 },
  input: { flex: 1, minWidth: touchTarget, minHeight: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3] },
  footer: { borderTopWidth: border.thin, padding: space[4] },
});
