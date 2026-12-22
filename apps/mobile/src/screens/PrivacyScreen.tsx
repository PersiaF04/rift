import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import {
  DELETE_CONFIRM_PHRASE, afterDelete, afterExport, canConfirmDelete, dataSummaryLines,
  deleteView, exportView, type DeleteState, type ExportState, type PrivacyActions, type PrivacySummary,
} from '../privacy/data.ts';
import { t } from '../i18n/index.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget, typeStyle } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const defaultNewKey = createKeyFactory(randomUUID);
type Props = { summary: PrivacySummary; actions: PrivacyActions; newKey?: () => IdempotencyKey };

// S24: see what RIFT holds, export everything (one primary action), and delete with typed confirmation.
export function PrivacyScreen({ summary, actions, newKey = defaultNewKey }: Props) {
  const { color, textScale } = useTheme();
  const [exp, setExp] = useState<ExportState>({ kind: 'idle' });
  const [del, setDel] = useState<DeleteState>({ kind: 'closed' });
  const exportKey = useRef<IdempotencyKey | null>(null);
  const deleteKey = useRef<IdempotencyKey | null>(null);

  const runExport = async () => {
    exportKey.current ??= newKey();
    setExp({ kind: 'exporting', progress: 15 });
    setExp(afterExport(await actions.exportData(exportKey.current)));
  };
  const typed = del.kind === 'confirming' || del.kind === 'failed' ? del.typed : '';
  const runDelete = async () => {
    if (!canConfirmDelete(typed)) return;
    deleteKey.current ??= newKey();
    setDel({ kind: 'deleting' });
    setDel(afterDelete(await actions.deleteAccount(deleteKey.current), typed));
  };

  const ev = exportView(exp);
  const dv = deleteView(del);
  useAnnounce(ev.note);
  useAnnounce(dv.note);
  const showInput = del.kind === 'confirming' || del.kind === 'failed';
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <View style={styles.section}>{dataSummaryLines(summary).map((line) => <Text key={line}>{line}</Text>)}</View>
      <View style={styles.section}>
        {ev.title ? <Text variant="label">{ev.title}</Text> : null}
        {ev.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{ev.note}</Text> : null}
        {ev.action ? <Button label={ev.action} disabled={ev.busy} onPress={runExport} /> : null}
      </View>
      <View style={styles.section}>
        {dv.title ? <Text variant="label">{dv.title}</Text> : null}
        {dv.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{dv.note}</Text> : null}
        {showInput ? (
          <TextInput value={typed} onChangeText={(t) => setDel({ kind: 'confirming', typed: t })}
            placeholder={DELETE_CONFIRM_PHRASE} placeholderTextColor={color.textMuted} autoCapitalize="characters"
            accessibilityLabel={`Type ${DELETE_CONFIRM_PHRASE} to confirm account deletion`}
            style={[styles.input, typeStyle('body', textScale), { color: color.text, borderColor: color.border, backgroundColor: color.surface }]} />
        ) : null}
        {del.kind === 'closed' && dv.action ? <Button label={dv.action} variant="secondary" onPress={() => setDel({ kind: 'confirming', typed: '' })} /> : null}
        {showInput && dv.action ? <Button label={dv.action} variant="secondary" disabled={!canConfirmDelete(typed)} onPress={runDelete} /> : null}
        {del.kind === 'deleting' && dv.action ? <Button label={dv.action} variant="secondary" disabled onPress={() => {}} /> : null}
        {showInput ? <Button label={t('common.cancel')} variant="secondary" onPress={() => { deleteKey.current = null; setDel({ kind: 'closed' }); }} /> : null}
      </View>
    </ScrollView>
  );
}

// Navigator entry: loads the summary from the provider, which also carries the idempotent export and delete actions.
export function PrivacyRoute({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<PrivacySummary>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as ScreenState<PrivacySummary>);
    setState({ kind: 'loading' });
    provider.getPrivacySummary().then((r) => {
      if (!live) return;
      setState(r.ok ? { kind: 'ready', data: r.value } : r.error.kind === 'offline' ? { kind: 'offline' }
        : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' });
    });
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);
  if (state.kind === 'ready') return <PrivacyScreen summary={state.data} actions={provider} />;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <StateView state={state} copy={copyFor('Privacy')} onAction={load} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, section: { gap: space[2] },
  input: { minHeight: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3] },
});
