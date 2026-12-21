import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { NotificationKind, NotificationSettings } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { notificationKinds, validateNotificationSettings } from '../notifications/deepLinks.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

// S23: quiet hours, per-kind toggles, weekly cap and smart send time (E11.R3).
export function NotificationSettingsScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('NotificationSettings', nav.params?.state, nav.params);
  const [draft, setDraft] = useState<NotificationSettings | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => { if (state.kind === 'ready') provider.getNotificationSettings().then((r) => r.ok && setDraft(r.value)); }, [state.kind]);

  const toggleKind = (k: NotificationKind, on: boolean) => { if (draft) setDraft({ ...draft, kinds: { ...draft.kinds, [k]: on } }); };
  const shiftCap = (d: number) => { if (draft) setDraft({ ...draft, weeklyCap: Math.max(0, Math.min(50, draft.weeklyCap + d)) }); };
  const save = async () => {
    if (!draft) return;
    const err = validateNotificationSettings(draft);
    if (err) return setStatus(err);
    setStatus('Saving');
    setStatus((await provider.saveNotificationSettings(draft, newKey())).ok ? 'Saved.' : "That didn't save. Try again.");
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">Notifications</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('NotificationSettings')} onAction={retry} /> : !draft ? <StateView state={{ kind: 'loading' }} copy={copyFor('NotificationSettings')} /> : (
        <View style={styles.list}>
          <View style={styles.row}>
            <View style={styles.text}><Text variant="label">Quiet hours</Text><Text variant="caption" muted>{draft.quietHours.enabled ? `${hour(draft.quietHours.startHour)}–${hour(draft.quietHours.endHour)}` : 'Off'}</Text></View>
            <Switch value={draft.quietHours.enabled} accessibilityLabel="Quiet hours" onValueChange={(enabled) => setDraft({ ...draft, quietHours: { ...draft.quietHours, enabled } })} />
          </View>
          <View style={styles.row}>
            <View style={styles.text}><Text variant="label">Smart send time</Text><Text variant="caption" muted>Match your usual energy pattern</Text></View>
            <Switch value={draft.smartSend} accessibilityLabel="Smart send time" onValueChange={(smartSend) => setDraft({ ...draft, smartSend })} />
          </View>
          <View style={styles.row}>
            <Text variant="label" style={styles.text}>Weekly cap: {draft.weeklyCap}</Text>
            <Button label="-1" variant="secondary" onPress={() => shiftCap(-1)} />
            <Button label="+1" variant="secondary" onPress={() => shiftCap(1)} />
          </View>
          {notificationKinds.map(({ kind, label }) => (
            <View key={kind} style={styles.row}><Text style={styles.text}>{label}</Text><Switch value={draft.kinds[kind]} accessibilityLabel={label} onValueChange={(on) => toggleKind(kind, on)} /></View>
          ))}
          {status ? <Text variant="caption" muted accessibilityLiveRegion="polite">{status}</Text> : null}
          <Button label="Save" onPress={save} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, list: { gap: space[3] }, row: { flexDirection: 'row', alignItems: 'center', gap: space[2] }, text: { flex: 1, gap: space[1] } });
