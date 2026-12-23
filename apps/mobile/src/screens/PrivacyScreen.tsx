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
  DELETE_CONFIRM_PHRASE, afterDelete, afterExport, canConfirmDelete, canPressDelete, dataSummaryRows, typedPhrase,
  deleteView, exportView, type DeleteState, type ExportState, type PrivacyActions, type PrivacySummary,
} from '../privacy/data.ts';
import { t } from '../i18n/index.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget, typeStyle } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const defaultNewKey = createKeyFactory(randomUUID);
type Props = { summary: PrivacySummary; actions: PrivacyActions; newKey?: () => IdempotencyKey };

type PanelProps = { actions: PrivacyActions; newKey: () => IdempotencyKey };

// S24: see what RIFT holds, export everything (one primary action), and delete with typed confirmation.
export function PrivacyScreen({ summary, actions, newKey = defaultNewKey }: Props) {
  const { color } = useTheme();
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('privacy.kicker')} title={t('privacy.heldTitle')}>
        {dataSummaryRows(summary).map((row, i) => (
          <View key={row.label} style={[styles.row, i > 0 ? { borderTopWidth: border.thin, borderTopColor: color.border, paddingTop: space[2] } : null]}>
            <View style={styles.rowHead}>
              <Text variant="caption" muted>{row.label}</Text>
              <Text variant="label">{row.value}</Text>
            </View>
            {row.note ? <Text variant="caption" muted>{row.note}</Text> : null}
          </View>
        ))}
      </SystemPanel>
      <ExportPanel actions={actions} newKey={newKey} />
      <DeletePanel actions={actions} newKey={newKey} />
    </ScrollView>
  );
}

function ExportPanel({ actions, newKey }: PanelProps) {
  const [exp, setExp] = useState<ExportState>({ kind: 'idle' });
  const exportKey = useRef<IdempotencyKey | null>(null);
  const runExport = async () => {
    exportKey.current ??= newKey();
    setExp({ kind: 'exporting', progress: 15 });
    setExp(afterExport(await actions.exportData(exportKey.current)));
  };
  const ev = exportView(exp);
  useAnnounce(ev.note);
  return (
    <SystemPanel kicker={t('privacy.exportKicker')} title={ev.title ?? t('privacy.exportTitle')}>
      {ev.note ? <Text muted accessibilityLiveRegion="polite">{ev.note}</Text> : null}
      {ev.action ? <PrimaryButton label={ev.action} disabled={ev.busy} onPress={runExport} /> : null}
    </SystemPanel>
  );
}

function DeletePanel({ actions, newKey }: PanelProps) {
  const { color, textScale } = useTheme();
  const [del, setDel] = useState<DeleteState>({ kind: 'closed' });
  const deleteKey = useRef<IdempotencyKey | null>(null);
  const phrase = typedPhrase(del);
  const typed = phrase ?? '';
  const runDelete = async () => {
    if (!canConfirmDelete(typed)) return;
    deleteKey.current ??= newKey();
    setDel({ kind: 'deleting' });
    setDel(afterDelete(await actions.deleteAccount(deleteKey.current), typed));
  };
  const dv = deleteView(del);
  useAnnounce(dv.note);
  const showInput = phrase !== null;
  const onDelete = del.kind === 'closed' ? () => setDel({ kind: 'confirming', typed: '' }) : runDelete;
  return (
    <SystemPanel title={dv.title ?? t('privacy.deleteTitle')} accent={del.kind !== 'closed'}>
      {dv.note ? <Text muted accessibilityLiveRegion="polite">{dv.note}</Text> : null}
      {showInput ? (
        <TextInput value={typed} onChangeText={(t) => setDel({ kind: 'confirming', typed: t })}
          placeholder={DELETE_CONFIRM_PHRASE} placeholderTextColor={color.textMuted} autoCapitalize="characters"
          accessibilityLabel={`Type ${DELETE_CONFIRM_PHRASE} to confirm account deletion`}
          style={[styles.input, typeStyle('body', textScale), { color: color.text, borderColor: color.border, backgroundColor: color.ground }]} />
      ) : null}
      {dv.action ? <Button label={dv.action} variant="secondary" disabled={!canPressDelete(del)} onPress={onDelete} /> : null}
      {showInput ? <Button label={t('common.cancel')} variant="secondary" onPress={() => { deleteKey.current = null; setDel({ kind: 'closed' }); }} /> : null}
    </SystemPanel>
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
  content: { flexGrow: 1, gap: space[4], padding: space[4] },
  row: { gap: space[1] },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: space[2] },
  input: { minHeight: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3] },
});
