import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { resultProofId } from '../result/verdict.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { triggersFor } from './commands.ts';
import { applyOutcome, fromPermission, initialHandsBusy, sayCaption, type HandsBusyPhase } from './handsBusy.ts';
import { createReplayVoice, type VoicePort } from './ports.ts';
import { canSubmitRecall, defaultRecallPrompt, recordRecallAnswer, startRecall, submitRecallProof, verdictSpeech } from './recall.ts';

type Props = { routeName: RouteName; onPrimary?: () => void; voice?: VoicePort };
const newKey = createKeyFactory(randomUUID);
const LABELS: Record<HandsBusyPhase, string> = {
  idle: 'Voice: Off', priming: 'Voice: Permission', listening: 'Voice: Listening', confirming: 'Voice: Confirm',
  paused: 'Voice: Paused', denied: 'Voice: Off (denied)', restricted: 'Voice: Restricted', offline: 'Voice: Offline', error: 'Voice: Error',
};
const isAlert = (p: HandsBusyPhase) => p === 'denied' || p === 'offline' || p === 'error';

// Hands-busy voice control bar (E7.R2, E16.R2, E16.R3). Uses secondary actions only so each
// screen keeps one primary button, with visible captions and touch/typed fallbacks throughout.
export function VoiceBar({ routeName, onPrimary, voice }: Props) {
  const { color } = useTheme();
  const port = useRef(voice ?? createReplayVoice({
    outcomes: [{ kind: 'heard', transcript: triggersFor(routeName)[0] ?? 'continue', confidence: 0.94 }, { kind: 'heard', transcript: 'yes', confidence: 0.96 }],
  })).current;
  const [state, setState] = useState(() => initialHandsBusy());
  const [recall, setRecall] = useState(() => startRecall());
  const recallKey = useRef<IdempotencyKey | null>(null);
  const prompt = defaultRecallPrompt();
  const active = state.phase === 'listening' || state.phase === 'confirming';
  const nextSlot: 0 | 1 | null = recall.kind === 'submitted' || recall.kind === 'submitting' ? null
    : recall.kind === 'asking' ? recall.index
    : !recall.answers[0].trim() ? 0 : !recall.answers[1].trim() ? 1 : null;

  const toggle = async () => {
    if (active) { port.stop(); return setState((s) => ({ ...s, phase: 'paused', pending: undefined, caption: 'Voice paused. Tap any button or resume voice.' })); }
    const next = fromPermission(await port.permission(), state.muted);
    setState(await sayCaption(port, next, next.caption));
  };
  const listenOnce = async () => {
    const res = applyOutcome(state, routeName, await port.listen());
    setState(await sayCaption(port, res.state, res.state.caption));
    if (res.execute === 'primary') {
      if (routeName === 'ProofCapture' && canSubmitRecall(recall) && !(await sendRecall())) return;
      onPrimary?.();
    }
    if (res.execute === 'read_result') await readVerdict();
  };
  const speakAnswer = async () => {
    const out = await port.listen();
    if (out.kind === 'heard') {
      const next = recordRecallAnswer(recall, out.transcript, recall.kind === 'asking' ? undefined : (nextSlot ?? undefined));
      setRecall(next);
      const line = canSubmitRecall(next) ? 'Both answers heard. Say "Seal proof" to submit.' : `Answer saved. ${prompt.questions[1]}`;
      return setState(await sayCaption(port, state, line));
    }
    const res = applyOutcome(state, routeName, out);
    setState(await sayCaption(port, res.state, res.state.caption));
  };
  const readVerdict = async () => {
    const v = await provider.getVerdict(resultProofId);
    const line = v.ok ? verdictSpeech(v.value) : "The verdict didn't load. Your proof is safe.";
    setState(await sayCaption(port, state, line));
  };
  const sendRecall = async (): Promise<boolean> => {
    recallKey.current ??= newKey();
    setRecall((r) => (r.kind === 'review' || r.kind === 'failed' ? { kind: 'submitting', answers: r.answers } : r));
    const done = await submitRecallProof(provider, prompt.riftId, recall, recallKey.current);
    setRecall(done);
    const line = done.kind === 'submitted' ? 'Recall proof sealed. Pending server verification.' : "Recall didn't send. Answers are kept.";
    setState(await sayCaption(port, state, line));
    return done.kind === 'submitted';
  };
  const primaryLabel = route(routeName).primary?.label;

  return (
    <View style={[styles.box, { backgroundColor: color.surface, borderColor: color.border }]}>
      <View style={styles.row}>
        <View accessible accessibilityRole={isAlert(state.phase) ? 'alert' : 'text'} accessibilityLabel={LABELS[state.phase]}
          style={[styles.badge, { borderColor: isAlert(state.phase) ? color.danger : color.border }]}>
          <Text variant="caption">{LABELS[state.phase]}</Text>
        </View>
        {primaryLabel ? <Text variant="caption" muted>{`Say "${primaryLabel}"`}</Text> : null}
      </View>
      <Text variant="caption" accessibilityLiveRegion="polite">{state.caption}</Text>
      <View style={styles.row}>
        <Button variant="secondary" label={active ? 'Stop listening' : 'Hands-busy voice'} onPress={toggle} />
        {active ? <Button variant="secondary" label={state.phase === 'confirming' ? 'Confirm by voice' : 'Speak command'} onPress={listenOnce} /> : null}
        {routeName === 'Result' ? <Button variant="secondary" label="Hear result" onPress={readVerdict} /> : null}
      </View>
      {routeName === 'ProofCapture' && active ? (
        <View style={styles.recall}>
          <Text variant="label">Spoken Recall check (2 questions)</Text>
          {prompt.questions.map((q, i) => (
            <View key={q} style={styles.field}>
              <Text variant="caption" muted>{`${i + 1}. ${q}`}</Text>
              <TextInput accessibilityLabel={`Recall answer ${i + 1}`}
                value={recall.kind === 'submitted' ? 'Submitted' : recall.answers[i]}
                editable={recall.kind !== 'submitted' && recall.kind !== 'submitting'}
                onChangeText={(t) => setRecall((r) => recordRecallAnswer(r, t, i as 0 | 1))}
                placeholder="Speak or type answer" placeholderTextColor={color.textMuted}
                style={[styles.input, { borderColor: color.border, color: color.text, backgroundColor: color.ground }]} />
            </View>
          ))}
          <View style={styles.row}>
            {nextSlot !== null ? <Button variant="secondary" label={`Speak answer ${nextSlot + 1}`} onPress={speakAnswer} /> : null}
            <Button variant="secondary" label={recall.kind === 'submitted' ? 'Recall sealed' : 'Seal Recall proof'}
              disabled={!canSubmitRecall(recall)} onPress={sendRecall} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space[2], padding: space[3], borderWidth: border.thin, borderRadius: radius.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  badge: { borderWidth: border.thin, paddingHorizontal: space[2], paddingVertical: space[1] },
  recall: { gap: space[2], paddingTop: space[2] },
  field: { gap: space[1] },
  input: { minHeight: touchTarget, minWidth: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2] },
});
