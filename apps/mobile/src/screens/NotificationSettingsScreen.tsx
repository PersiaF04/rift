import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, NotificationKind, NotificationSettings } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { notificationKinds, validateNotificationSettings } from '../notifications/deepLinks.ts';
import { afterSave, saveStatusKey, shiftHour, shiftWeeklyCap, type SaveState } from '../notifications/settings.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

// S23: quiet hours, per-kind toggles, weekly cap and smart send time (E11.R3).
export function NotificationSettingsScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('NotificationSettings', nav.params?.state, nav.params);
  const [draft, setDraft] = useState<NotificationSettings | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const keyRef = useRef<IdempotencyKey | null>(null);

  const validation = draft ? validateNotificationSettings(draft) : null;
  const statusKey = saveStatusKey(saveState);
  const status = validation ?? (statusKey ? t(statusKey) : '');
  useAnnounce(status || undefined);
  useEffect(() => { if (state.kind === 'ready') provider.getNotificationSettings().then((r) => r.ok && setDraft(r.value)); }, [state.kind]);

  const edit = (next: NotificationSettings) => { keyRef.current = null; setSaveState({ kind: 'idle' }); setDraft(next); };
  const toggleKind = (k: NotificationKind, on: boolean) => { if (draft) edit({ ...draft, kinds: { ...draft.kinds, [k]: on } }); };
  const stepCap = (d: number) => { if (draft) edit({ ...draft, weeklyCap: shiftWeeklyCap(draft.weeklyCap, d) }); };
  const stepQuiet = (bound: 'startHour' | 'endHour', d: number) => {
    if (draft) edit({ ...draft, quietHours: { ...draft.quietHours, [bound]: shiftHour(draft.quietHours[bound], d) } });
  };
  const save = async () => {
    if (!draft || validation || saveState.kind === 'saving') return;
    keyRef.current ??= newKey();
    setSaveState({ kind: 'saving' });
    const res = await provider.saveNotificationSettings(draft, keyRef.current);
    if (res.ok) keyRef.current = null;
    setSaveState(afterSave(res));
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' || !draft ? <StateView state={state.kind !== 'ready' ? state : { kind: 'loading' }} copy={copyFor('NotificationSettings')} onAction={retry} /> : (
        <View style={styles.list}>
          <SwitchRow
            label={t('notify.quietHours')}
            note={draft.quietHours.enabled ? t('notify.hours', { start: hour(draft.quietHours.startHour), end: hour(draft.quietHours.endHour) }) : t('keeper.off')}
            value={draft.quietHours.enabled}
            onValueChange={(enabled) => edit({ ...draft, quietHours: { ...draft.quietHours, enabled } })}
          />
          {draft.quietHours.enabled ? (
            <View style={styles.list}>
              <View style={styles.row}>
                <Text variant="label" style={styles.text}>{t('keeper.start', { hour: hour(draft.quietHours.startHour) })}</Text>
                <Button label="-1" variant="secondary" onPress={() => stepQuiet('startHour', -1)} />
                <Button label="+1" variant="secondary" onPress={() => stepQuiet('startHour', 1)} />
              </View>
              <View style={styles.row}>
                <Text variant="label" style={styles.text}>{t('keeper.end', { hour: hour(draft.quietHours.endHour) })}</Text>
                <Button label="-1" variant="secondary" onPress={() => stepQuiet('endHour', -1)} />
                <Button label="+1" variant="secondary" onPress={() => stepQuiet('endHour', 1)} />
              </View>
            </View>
          ) : null}
          <SwitchRow
            label={t('notify.smartSend')}
            note={t('notify.smartSendNote')}
            value={draft.smartSend}
            onValueChange={(smartSend) => edit({ ...draft, smartSend })}
          />
          <View style={styles.row}>
            <Text variant="label" style={styles.text}>{t('notify.weeklyCap', { cap: draft.weeklyCap })}</Text>
            <Button label="-1" variant="secondary" onPress={() => stepCap(-1)} />
            <Button label="+1" variant="secondary" onPress={() => stepCap(1)} />
          </View>
          {notificationKinds.map(({ kind, label }) => (
            <SwitchRow key={kind} label={label} value={draft.kinds[kind]} onValueChange={(on) => toggleKind(kind, on)} />
          ))}
          {status ? <Text variant="caption" muted accessibilityLiveRegion="polite">{status}</Text> : null}
          <Button label={t('route.NotificationSettings.primary')} onPress={save} disabled={Boolean(validation) || saveState.kind === 'saving'} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, list: { gap: space[3] }, row: { flexDirection: 'row', alignItems: 'center', gap: space[2] }, text: { flex: 1, gap: space[1] } });
