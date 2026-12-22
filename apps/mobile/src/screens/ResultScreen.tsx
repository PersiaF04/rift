import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { AccountSession, IdempotencyKey, Verdict } from '../api/types.ts';
import { shouldPromptClaim } from '../auth/flow.ts';
import { t } from '../i18n/index.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { ProofSeal } from '../moments/ProofSeal.tsx';
import {
  afterSend, appealView, initialAppeal, nextAfterVerdict, resolveProofId, resultTitle, verdictView, type Appeal, type AppealView,
} from '../result/verdict.ts';
import type { ScreenState } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { border, space, type ColorRole } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { GhostButton, PrimaryButton } from '../ui/Button.tsx';
import { RankBadge } from '../ui/RankBadge.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const awardedXp = (v: Verdict) => (v.status === 'approved' ? v.xpAwarded : 0);
const claimFor = (v: Verdict, a: AccountSession | null, open: () => void) => (a && shouldPromptClaim(v, a) ? open : undefined);

function VerdictBody({ data, view, color, onAppeal, onClaim, onOpenInbox }: { data: Verdict; view: AppealView | null; color: Record<ColorRole, string>; onAppeal: () => void; onClaim?: () => void; onOpenInbox?: () => void }) {
  const verdict = verdictView(data);
  const toneColor = { action: color.action, danger: color.danger, muted: color.textMuted }[verdict.tone];
  return (
    <View style={styles.stack}>
      <ProofSeal status={data.status} xpAwarded={awardedXp(data)} />
      {data.status === 'approved' ? (
        verdict.rankUp ? (
          <View style={styles.rankRow}><RankBadge rank={verdict.rankUp} /><Text variant="label">{verdict.detail}</Text></View>
        ) : null
      ) : (
        <View style={[styles.verdict, verdict.tone === 'danger' && { borderLeftWidth: border.thick, borderLeftColor: color.danger, paddingLeft: space[3] }]}>
          <Text variant="caption" style={{ color: toneColor }}>{verdict.kicker}</Text>
          <Text variant="display" style={styles.num}>{verdict.headline}</Text>
          <Text variant="body" muted={verdict.tone !== 'danger'}>{verdict.detail}</Text>
        </View>
      )}
      {onClaim ? (
        <View style={[styles.box, { borderTopColor: color.border }]}>
          <Text variant="label">{t('route.AccountClaim.title')}</Text>
          <Text variant="caption" muted>{t('result.claimNote')}</Text>
          <GhostButton label={t('result.claimAction')} onPress={onClaim} />
        </View>
      ) : null}
      {view ? (
        <View style={[styles.box, { borderTopColor: color.border }]}>
          {view.action ? <Text variant="caption" style={{ color: color.action }}>{t('appeal.kicker')}</Text> : null}
          {view.title ? <Text variant="label">{view.title}</Text> : null}
          {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
          {view.action ? <PrimaryButton label={view.action} disabled={view.busy} onPress={onAppeal} /> : null}
          {onOpenInbox ? <GhostButton label={t('appeal.openInbox')} onPress={onOpenInbox} /> : null}
        </View>
      ) : null}
    </View>
  );
}

// S8: the verdict, Seal signature moment on approval, post-first-clear claim prompt (E1.R4), one-tap appeal on rejection.
export function ResultScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { play } = useSfx();
  const screen = route(nav.name);
  const proofId = resolveProofId(nav.params?.proofId);
  const [state, setState] = useState<ScreenState<Verdict>>({ kind: 'loading' });
  const [account, setAccount] = useState<AccountSession | null>(null);
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  const key = useRef<IdempotencyKey | null>(null);
  const load = useCallback(() => {
    let live = true;
    key.current = null;
    const forced = previewState(nav.params?.state);
    if (forced) { setState(forced as ScreenState<Verdict>); setAppeal(null); return; }
    setState({ kind: 'loading' });
    provider.getVerdict(proofId).then((r) => {
      if (!live) return;
      if (r.ok) { setState({ kind: 'ready', data: r.value }); setAppeal(initialAppeal(r.value)); return; }
      const retryable = r.error.kind === 'unavailable' || r.error.kind === 'rate_limited';
      setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable });
    });
    provider.getAccount().then((a) => { if (live && a.ok) setAccount(a.value); });
    return () => { live = false; };
  }, [proofId, nav.params?.state]);
  useEffect(load, [load]);
  useEffect(() => {
    if (state.kind !== 'ready') return;
    // The approved cue plays from the proof seal's impact frame, so only rejection plays here.
    if (state.data.status === 'rejected') play('proof-rejected');
  }, [state, play]);

  const title = state.kind === 'ready' ? resultTitle(state.data) : screen.title;
  useEffect(() => { navigation.setOptions({ title }); }, [navigation, title]);

  const sendAppeal = async () => {
    key.current ??= newKey(); // made on the first tap; every retry of this appeal reuses it
    setAppeal({ kind: 'sending' });
    setAppeal(afterSend(await provider.appeal(proofId, key.current)));
  };
  const view = appeal ? appealView(appeal) : null;
  useAnnounce(view?.note);

  const appealPrimary = Boolean(view?.action);
  const onContinue = () => state.kind === 'ready' && opener(navigation).push(nextAfterVerdict(state.data));
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('result.kicker')} title={state.kind === 'ready' ? title : undefined} accent={state.kind === 'ready'}>
        {state.kind === 'ready'
          ? <VerdictBody data={state.data} view={view} color={color} onAppeal={sendAppeal}
              onClaim={claimFor(state.data, account, () => navigation.push('AccountClaim'))}
              onOpenInbox={appeal?.kind === 'open' ? () => navigation.push('Inbox') : undefined} />
          : <StateView state={state} copy={copyFor(nav.name)} onAction={load} />}
      </SystemPanel>
      {state.kind === 'ready' && screen.primary ? (
        appealPrimary
          ? <GhostButton label={screen.primary.label} onPress={onContinue} />
          : <PrimaryButton label={screen.primary.label} onPress={onContinue} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], padding: space[4], paddingBottom: space[6] },
  stack: { gap: space[4] },
  verdict: { gap: space[2] },
  num: { fontVariant: ['tabular-nums'] },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  box: { gap: space[2], borderTopWidth: border.thin, paddingTop: space[3] },
});
