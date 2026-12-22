import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, ProofNonce, Rift } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { proofLabel, selectRift } from '../lens/cameraPermission.ts';
import { captureStep, captureSummary, flushQueue, judgingParams, sealAndSend, type CapturedFrame } from '../lens/capture.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { lens, proofQueue, provider } from '../providers/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { GhostButton, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

type Props = NativeStackScreenProps<ParamList, 'ProofCapture'>;
const newKey = createKeyFactory(randomUUID), defaultRiftId = 'rift-desk';

// S6: on the no-camera path, submit non-camera proof with a client idempotency key; otherwise run before/after capture.
export function ProofCaptureScreen(props: Props) {
  return props.route.params?.noCamera ? <NoCameraProof {...props} /> : <CameraProof {...props} />;
}

function NoCameraProof({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Rift>>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useAnnounce(note ?? undefined);
  const key = useRef<IdempotencyKey | null>(null);
  const load = () => {
    let live = true;
    setState({ kind: 'loading' });
    provider.getQuestBoard().then((r) => {
      if (!live) return;
      if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
      const rift = selectRift(r.value.rifts, nav.params);
      setState(rift ? { kind: 'ready', data: rift } : { kind: 'empty' });
    });
    return () => { live = false; };
  };
  useEffect(load, [nav.params?.riftId]);
  const submit = async (rift: Rift) => {
    key.current ??= newKey();
    setBusy(true);
    setNote(null);
    const res = await provider.submitProof({ riftId: rift.id, kind: rift.proofKind }, key.current);
    setBusy(false);
    if (res.ok) return navigation.push('Judging', { noCamera: true, riftId: rift.id, proofId: res.value.proofId });
    setNote(res.error.kind === 'offline' ? copyFor('ProofCapture').offline.body : copyFor('ProofCapture').error.body);
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{t('proof.noCameraTitle')}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('ProofCapture')} onAction={load} /> : (
        <>
          <Text>{state.data.title}</Text>
          <Text muted>{`${proofLabel(state.data.proofKind)}. The server records this as pending verification until confirmed.`}</Text>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <PrimaryButton label={t('route.ProofCapture.primary')} disabled={busy} onPress={() => void submit(state.data)} />
        </>
      )}
    </ScrollView>
  );
}

function CameraProof({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const { play } = useSfx();
  const riftId = nav.params?.riftId ?? defaultRiftId;
  const [before, setBefore] = useState<CapturedFrame | null>(null);
  const [after, setAfter] = useState<CapturedFrame | null>(null);
  const [nonce, setNonce] = useState<ProofNonce | undefined>();
  const [phase, setPhase] = useState<ScreenState<null>>({ kind: 'ready', data: null });
  const key = useRef<IdempotencyKey | null>(null);
  useEffect(() => { provider.getProofNonce(riftId).then((r) => r.ok && setNonce(r.value)); }, [riftId]);

  const shoot = async (slot: 'before' | 'after') => {
    const shot = await captureStep(lens);
    if (!shot) return setPhase({ kind: 'error', retryable: true });
    if (slot === 'before') { setBefore(shot); setAfter(null); key.current = null; } else setAfter(shot);
    setPhase({ kind: 'ready', data: null });
  };
  const seal = async () => {
    key.current ??= newKey();
    setPhase({ kind: 'loading', progress: 0.5 });
    const res = await sealAndSend({ riftId, before: before?.frame ?? null, after: after?.frame ?? null, provider, queue: proofQueue, key: key.current, nonce });
    if (res.ok && !res.queued) { play('proof-accepted'); key.current = null; navigation.push('Judging', judgingParams(riftId, res.receipt)); return; }
    if (!res.ok) play('proof-rejected');
    setPhase(res.ok ? { kind: 'offline' } : { kind: 'error', retryable: true });
  };
  const flush = async () => {
    setPhase({ kind: 'loading', progress: 0.5 });
    const out = await flushQueue(provider, proofQueue);
    if (out.sent.length > 0 && out.pending === 0) { key.current = null; navigation.push('Judging', judgingParams(riftId, out.sent.at(-1))); return; }
    setPhase(out.pending > 0 ? { kind: 'offline' } : { kind: 'error', retryable: true });
  };

  const view = previewState(nav.params?.state) ?? phase;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('proof.kicker')} accent={view.kind === 'ready'}>
        {view.kind !== 'ready' ? (
          <>
            <StateView state={view} copy={copyFor('ProofCapture')} onAction={() => setPhase({ kind: 'ready', data: null })} />
            {view.kind === 'offline' && proofQueue.list().length > 0 ? <GhostButton label={t('proof.sendQueued')} onPress={flush} /> : null}
          </>
        ) : (
          <>
            <Text muted>{captureSummary(before, t('realityDiff.before'))}</Text>
            <GhostButton label={t(before ? 'proof.retakeBefore' : 'proof.captureBefore')} onPress={() => shoot('before')} />
            <Text muted>{captureSummary(after, t('realityDiff.after'))}</Text>
            <GhostButton label={t(after ? 'proof.retakeAfter' : 'proof.captureAfter')} onPress={() => shoot('after')} />
            <PrimaryButton label={t('route.ProofCapture.primary')} disabled={!before || !after} onPress={seal} />
          </>
        )}
      </SystemPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
