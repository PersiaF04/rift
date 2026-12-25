import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState, type ComponentProps } from 'react';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, ProofNonce, Rift } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { proofLabel, selectRift } from '../lens/cameraPermission.ts';
import { captureStep, captureSummary, flushQueue, flushedJudgingParams, judgingParams, sealAndSend, type CapturedFrame } from '../lens/capture.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { lens, proofQueue, provider } from '../providers/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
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
    <ActionScroll>
      <Text variant="title">{t('proof.noCameraTitle')}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('ProofCapture')} onAction={load} /> : (
        <>
          <Text>{state.data.title}</Text>
          <Text muted>{`${proofLabel(state.data.proofKind)}. The server records this as pending verification until confirmed.`}</Text>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <ActionFooter>
            <PrimaryButton label={t('route.ProofCapture.primary')} disabled={busy} onPress={() => void submit(state.data)} />
          </ActionFooter>
        </>
      )}
    </ActionScroll>
  );
}

type Shot = CapturedFrame | null;

// Before, then after: each slot shows what was hidden on this phone and offers a capture or a retake.
function CaptureSlots({ before, after, onShoot }: { before: Shot; after: Shot; onShoot: (slot: 'before' | 'after') => void }) {
  return (
    <>
      <Text muted>{captureSummary(before, t('realityDiff.before'))}</Text>
      <GhostButton label={t(before ? 'proof.retakeBefore' : 'proof.captureBefore')} onPress={() => onShoot('before')} />
      <Text muted>{captureSummary(after, t('realityDiff.after'))}</Text>
      <GhostButton label={t(after ? 'proof.retakeAfter' : 'proof.captureAfter')} onPress={() => onShoot('after')} />
    </>
  );
}

// Offline offers to send the queued proofs; every other state returns to capture.
function CaptureState({ view, onBack, onFlush }: { view: ComponentProps<typeof StateView>['state']; onBack: () => void; onFlush: () => void }) {
  return (
    <>
      <StateView state={view} copy={copyFor('ProofCapture')} onAction={onBack} />
      {view.kind === 'offline' && proofQueue.list().length > 0 ? <GhostButton label={t('proof.sendQueued')} onPress={onFlush} /> : null}
    </>
  );
}

function CameraProof({ navigation, route: nav }: Props) {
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
    const target = flushedJudgingParams(out.sent, riftId);
    if (target && out.pending === 0) { key.current = null; navigation.push('Judging', target); return; }
    setPhase(out.pending > 0 ? { kind: 'offline' } : { kind: 'error', retryable: true });
  };

  const view = previewState(nav.params?.state) ?? phase;
  return (
    <ActionScroll>
      <SystemPanel kicker={t('proof.kicker')} accent={view.kind === 'ready'}>
        {view.kind !== 'ready'
          ? <CaptureState view={view} onBack={() => setPhase({ kind: 'ready', data: null })} onFlush={flush} />
          : <CaptureSlots before={before} after={after} onShoot={shoot} />}
      </SystemPanel>
      {view.kind === 'ready' ? (
        <ActionFooter><PrimaryButton label={t('route.ProofCapture.primary')} disabled={!before || !after} onPress={seal} /></ActionFooter>
      ) : null}
    </ActionScroll>
  );
}
