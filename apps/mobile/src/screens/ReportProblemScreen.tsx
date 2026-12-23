import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { canSend, captureScreenshot, reportView, submitProblemReport, type ReportState, type ScreenshotState } from '../feedback/report.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget, typeStyle } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);

// E18.R4: in-app problem report with an on-device redacted screenshot.
export function ReportProblemScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [description, setDescription] = useState('');
  const [shot, setShot] = useState<ScreenshotState>({ kind: 'idle' });
  const [report, setReport] = useState<ReportState>({ kind: 'draft' });
  const key = useRef<IdempotencyKey | null>(null);
  const preview = previewState(nav.params?.state);

  const onShot = async () => {
    if (shot.kind === 'ready') return setShot({ kind: 'idle' });
    setShot({ kind: 'capturing' });
    setShot(await captureScreenshot(() => lens.capture(), lens.detect));
  };
  const onSend = async () => {
    key.current ??= newKey(); // made on first tap; retries of this report reuse it
    setReport({ kind: 'sending' });
    const res = await submitProblemReport(provider, { description, screen: nav.name, screenshot: shot.kind === 'ready' ? shot.frame : null }, key.current);
    setReport(res.ok ? { kind: 'sent', receipt: res.value } : { kind: 'failed', error: res.error });
  };
  const view = reportView(shot, report);
  useAnnounce(view.note ?? view.shotNote);
  const doneLabel = navigation.canGoBack() ? t('report.done') : t('report.backHome');
  const onDone = () => (navigation.canGoBack() ? navigation.goBack() : navigation.replace('Home'));

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {preview && preview.kind !== 'ready' ? <StateView state={preview} copy={copyFor('ReportProblem')} onAction={() => {}} /> : (
        <ReportForm description={description} onDescription={setDescription} shot={shot} report={report} view={view}
          onShot={onShot} onRemoveShot={() => setShot({ kind: 'idle' })} onSend={onSend} doneLabel={doneLabel} onDone={onDone} />
      )}
    </ScrollView>
  );
}

type FormProps = {
  description: string; onDescription: (text: string) => void; shot: ScreenshotState; report: ReportState; view: ReturnType<typeof reportView>;
  onShot: () => void; onRemoveShot: () => void; onSend: () => void; doneLabel: string; onDone: () => void;
};

// The report panel, the optional screenshot panel, then one primary: Send, or Done once the report is in.
function ReportForm({ description, onDescription, shot, report, view, onShot, onRemoveShot, onSend, doneLabel, onDone }: FormProps) {
  const { color, textScale } = useTheme();
  const sent = report.kind === 'sent';
  const locked = sent || report.kind === 'sending';
  return (
    <>
      <SystemPanel kicker={t('report.kicker')} title={view.title ?? t('report.prompt')} accent={sent}>
        <Text muted>{t('route.ReportProblem.emptyBody')}</Text>
        <TextInput accessibilityLabel={t('report.inputLabel')} placeholder={t('report.inputPlaceholder')} placeholderTextColor={color.textMuted}
          value={description} onChangeText={onDescription} multiline editable={!locked}
          style={[styles.input, typeStyle('body', textScale), { backgroundColor: color.ground, borderColor: color.border, color: color.text }]} />
        {view.note ? <Text muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
      </SystemPanel>
      {sent ? null : <ShotPanel shot={shot} note={view.shotNote} action={view.shotAction} busy={locked} onShot={onShot} onRemove={onRemoveShot} />}
      {sent ? <PrimaryButton label={doneLabel} onPress={onDone} /> : null}
      {!sent && view.action ? <PrimaryButton label={view.action} disabled={!canSend(description, shot, report) || view.busy} onPress={onSend} /> : null}
    </>
  );
}

type ShotProps = { shot: ScreenshotState; note: string; action?: string; busy: boolean; onShot: () => void; onRemove: () => void };

// The optional redacted screenshot: its own panel, lit while a redaction failure needs a decision.
function ShotPanel({ shot, note, action, busy, onShot, onRemove }: ShotProps) {
  return (
    <SystemPanel kicker={t('report.shotKicker')} title={t('report.shotTitle')} accent={shot.kind === 'failed'}>
      <Text muted accessibilityLiveRegion="polite">{note}</Text>
      {action ? <Button label={action} variant="secondary" disabled={busy} onPress={onShot} /> : null}
      {shot.kind === 'failed' ? <Button label={t('report.removeShot')} variant="secondary" onPress={onRemove} /> : null}
    </SystemPanel>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4] },
  input: { minHeight: touchTarget * 2, borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], textAlignVertical: 'top' },
});
