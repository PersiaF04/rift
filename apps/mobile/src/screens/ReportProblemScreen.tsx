import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { canSend, captureScreenshot, reportView, submitProblemReport, type ReportState, type ScreenshotState } from '../feedback/report.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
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

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text muted>{t('route.ReportProblem.emptyBody')}</Text>
      {preview && preview.kind !== 'ready' ? <StateView state={preview} copy={copyFor('ReportProblem')} onAction={() => {}} /> : (
        <View style={styles.form}>
          <Text variant="label">{t('report.prompt')}</Text>
          <TextInput accessibilityLabel={t('report.inputLabel')} placeholder={t('report.inputPlaceholder')} placeholderTextColor={color.textMuted}
            value={description} onChangeText={setDescription} multiline editable={report.kind !== 'sending' && report.kind !== 'sent'}
            style={[styles.input, { backgroundColor: color.surface, borderColor: color.border, color: color.text }]} />
          <Text variant="caption" muted accessibilityLiveRegion="polite">{view.shotNote}</Text>
          {view.shotAction && report.kind !== 'sent' ? <Button label={view.shotAction} variant="secondary" disabled={report.kind === 'sending'} onPress={onShot} /> : null}
          {shot.kind === 'failed' && report.kind !== 'sent' ? <Button label={t('report.removeShot')} variant="secondary" onPress={() => setShot({ kind: 'idle' })} /> : null}
          {view.title ? <Text variant="label">{view.title}</Text> : null}
          {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
          {view.action ? <Button label={view.action} disabled={!canSend(description, shot, report) || view.busy} onPress={onSend} /> : null}
          {report.kind === 'sent' ? (
            <Button label={navigation.canGoBack() ? t('report.done') : t('report.backHome')} onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.replace('Home'))} />
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, form: { gap: space[3] },
  input: { minHeight: touchTarget * 2, borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], textAlignVertical: 'top' },
});
