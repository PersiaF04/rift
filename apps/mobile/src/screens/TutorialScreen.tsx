import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { firstClearTimer } from '../flow/firstClearTimer.ts';
import { nextTutorialStep, tutorial, tutorialComplete } from '../flow/onboardingSteps.ts';
import { acceptTutorial, scanDesk, sealTutorial, type DeskScan } from '../flow/tutorial.ts';
import { parseTutorialReward, proofMethodKey } from '../flow/tutorialCard.ts';
import { t } from '../i18n/index.ts';
import type { Frame } from '../lens/redact.ts';
import { nativeMomentHaptics } from '../moments/nativeFeedback.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { StateView } from '../states/StateView.tsx';
import { border, haptics, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
import { PrimaryButton } from '../ui/Button.tsx';
import { RiftGlyph } from '../ui/RiftGlyph.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, 'Tutorial'>;
type ScanOk = Extract<DeskScan, { ok: true }>;
const newKey = createKeyFactory(randomUUID);

function ProgressBar({ index }: { index: number }) {
  const { color } = useTheme();
  const label = t('tutorial.stepCounter', { n: index + 1, m: tutorial.length });
  return (
    <View style={styles.progressWrap}>
      <Text variant="label" muted>{label}</Text>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
        accessibilityValue={{ min: 1, max: tutorial.length, now: index + 1 }} style={styles.track}>
        {tutorial.map((_, i) => (
          <View key={i} style={[styles.seg, {
            backgroundColor: i <= index ? color.action : 'transparent',
            borderColor: i <= index ? color.action : color.border,
          }]} />
        ))}
      </View>
    </View>
  );
}

function AssignmentCard({ index, xp, scan, note, offlineLine }: { index: number; xp: number; scan: ScanOk | null; note?: string; offlineLine?: string }) {
  const { color } = useTheme();
  const step = tutorial[index];
  // The step's kicker sits on the panel it labels; the live region announces each new step.
  return (
    <View accessibilityLiveRegion="polite">
      <SystemPanel kicker={step.kicker} accent>
        <RiftGlyph surface={scan?.surface ?? 'desk'} active={index > 0} />
        <View style={styles.copy}>
          <Text variant="display">{step.title}</Text>
          <Text variant="body">{step.body}</Text>
        </View>
        <View style={styles.metrics}>
          <View style={[styles.metricCell, { backgroundColor: color.ground, borderColor: color.action }]}>
            <Text variant="label" muted>{t('tutorial.rewardLabel')}</Text>
            <Text variant="title" style={[styles.num, { color: color.action }]}>{t('tutorial.rewardValue', { xp })}</Text>
          </View>
          <View style={[styles.metricCell, { backgroundColor: color.ground, borderColor: color.border }]}>
            <Text variant="label" muted>{t('tutorial.timeLabel')}</Text>
            <Text variant="title" style={styles.num}>{t('tutorial.timeValue')}</Text>
          </View>
        </View>
        {index < 3 ? (
          <View style={[styles.proofBox, { borderTopColor: color.border }]}>
            <Text variant="label" style={{ color: color.action }}>{t('tutorial.proofLabel')}</Text>
            <Text variant="body" muted>{t(proofMethodKey(scan))}</Text>
          </View>
        ) : null}
        {offlineLine ? <Text variant="label" muted>{offlineLine}</Text> : null}
        {note && note !== offlineLine ? <Text variant="label" muted accessibilityLiveRegion="polite">{note}</Text> : null}
      </SystemPanel>
    </View>
  );
}

// The tutorial Rift: assignment card with RiftGlyph, clear XP reward, plain proof sentence, and Lens transition.
export function TutorialScreen({ navigation, route: nav }: Props) {
  const { play } = useSfx();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<ScanOk | null>(null);
  const [note, setNote] = useState<string>();
  const before = useRef<Frame | null>(null);
  const keys = useRef<{ accept?: IdempotencyKey; seal?: IdempotencyKey }>({});
  const { state, retry } = useScreen('Tutorial', nav.params?.state);
  useAnnounce(note);
  useEffect(() => { firstClearTimer.start(); }, []);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    scanDesk(lens).then((s) => live && (s.ok ? (before.current = s.frame, setScan(s)) : setNote(s.note)));
    return () => { live = false; };
  }, [state.kind]);

  const step = tutorial[index], next = nextTutorialStep(index);
  // Each server step keeps its idempotency key until it succeeds, so a retry never double-sends.
  const accept = () => acceptTutorial(provider, lens, keys.current.accept ??= newKey(), before.current);
  const seal = () => sealTutorial(provider, lens, before.current, keys.current.seal ??= newKey());
  const advance = async () => {
    if (next === undefined) return opener(navigation).replace(tutorialComplete.name, tutorialComplete.params);
    if (index !== 0 && index !== 2) { setNote(undefined); return setIndex(next); }
    setBusy(true);
    const res = await (index === 0 ? accept() : seal());
    setBusy(false);
    setNote(res.note);
    if (!res.ok) return;
    if ('before' in res) before.current = res.before;
    if (index === 2) firstClearTimer.stop();
    if (index === 0) {
      play('quest-accepted', { userGesture: true, haptic: false });
      void nativeMomentHaptics.trigger(haptics.role.reveal);
    }
    setIndex(next);
  };

  const ready = state.kind === 'ready';
  return (
    <ActionScroll>
      {!ready ? <StateView state={state} copy={copyFor('Tutorial')} onAction={retry} /> : (
        <>
          <View style={styles.top}>
            <ProgressBar index={index} />
            <AssignmentCard index={index} xp={parseTutorialReward(state.data.lines[0])} scan={scan} note={note} offlineLine={state.data.lines[1]} />
          </View>
          <ActionFooter>
            <PrimaryButton label={step.action} sfx={index === 0 ? null : 'button-tap'} disabled={busy} onPress={advance} />
          </ActionFooter>
        </>
      )}
    </ActionScroll>
  );
}

const styles = StyleSheet.create({
  top: { gap: space[3] },
  progressWrap: { gap: space[2] },
  track: { flexDirection: 'row', gap: space[2] },
  seg: { flex: 1, height: space[1], borderWidth: border.thin, borderRadius: radius.sm },
  copy: { gap: space[2] },
  metrics: { flexDirection: 'row', gap: space[3] },
  metricCell: { flex: 1, borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], gap: space[1] },
  num: { fontVariant: ['tabular-nums'] },
  proofBox: { borderTopWidth: border.thin, paddingTop: space[3], gap: space[1] },
});
