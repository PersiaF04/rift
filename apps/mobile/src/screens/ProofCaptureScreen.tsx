import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, ProofNonce } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { captureStep, captureSummary, flushQueue, sealAndSend, type CapturedFrame } from '../lens/capture.ts';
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

// S6: before/after capture wired to on-device redaction, sealProof/submitProof and the offline queue.
export function ProofCaptureScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const { play } = useSfx();
  const [before, setBefore] = useState<CapturedFrame | null>(null);
  const [after, setAfter] = useState<CapturedFrame | null>(null);
  const [nonce, setNonce] = useState<ProofNonce | undefined>();
  const [phase, setPhase] = useState<ScreenState<null>>({ kind: 'ready', data: null });
  const key = useRef<IdempotencyKey | null>(null);
  useEffect(() => { provider.getProofNonce(defaultRiftId).then((r) => r.ok && setNonce(r.value)); }, []);

  const shoot = async (slot: 'before' | 'after') => {
    const shot = await captureStep(lens);
    if (!shot) return setPhase({ kind: 'error', retryable: true });
    if (slot === 'before') { setBefore(shot); setAfter(null); key.current = null; } else setAfter(shot);
    setPhase({ kind: 'ready', data: null });
  };
  const seal = async () => {
    key.current ??= newKey();
    setPhase({ kind: 'loading', progress: 0.5 });
    const res = await sealAndSend({ riftId: defaultRiftId, before: before?.frame ?? null, after: after?.frame ?? null, provider, queue: proofQueue, key: key.current, nonce });
    if (res.ok && !res.queued) { play('proof-accepted'); key.current = null; navigation.push('Judging'); return; }
    if (!res.ok) play('proof-rejected');
    setPhase(res.ok ? { kind: 'offline' } : { kind: 'error', retryable: true });
  };
  const flush = async () => {
    setPhase({ kind: 'loading', progress: 0.5 });
    const out = await flushQueue(provider, proofQueue);
    if (out.sent.length > 0 && out.pending === 0) { key.current = null; navigation.push('Judging'); return; }
    setPhase(out.pending > 0 ? { kind: 'offline' } : { kind: 'error', retryable: true });
  };

  const view = previewState(nav.params?.state) ?? phase;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('proof.kicker')} title={t('route.ProofCapture.title')} accent={view.kind === 'ready'}>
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
