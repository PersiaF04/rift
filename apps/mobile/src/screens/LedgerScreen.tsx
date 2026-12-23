import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, Ledger, LedgerPanel } from '../api/types.ts';
import { afterShare, biggestMomentIndex, formatWeekOf, initialRevealCount, ledgerScreenState, nextRevealCount, panelMotion, shareView, type ShareState } from '../ledger/reader.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, motion, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';

const newKey = createKeyFactory(randomUUID);
const sharePayload = (url: string) => (Platform.OS === 'android' ? { message: url } : { url });
const previews: Record<string, ScreenState<Ledger>> = {
  empty: { kind: 'empty' }, loading: { kind: 'loading' }, error: { kind: 'error', retryable: true }, offline: { kind: 'offline' },
};

// S18: vertical webtoon Ledger reader with panel-by-panel reveal, impact lettering and Share.
export function LedgerScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const reducedMotion = useReducedMotion();
  const preview = nav.params?.state && Object.hasOwn(previews, nav.params.state) ? previews[nav.params.state] : undefined;
  const [state, setState] = useState<ScreenState<Ledger>>(preview ?? { kind: 'loading' });
  const [revealed, setRevealed] = useState(0);
  const [share, setShare] = useState<ShareState>({ kind: 'idle' });
  const [shareHint, setShareHint] = useState<string>();
  const shareKey = useRef<IdempotencyKey | null>(null);

  const load = useCallback(async () => {
    if (preview) return setState(preview);
    setState({ kind: 'loading' });
    setState(ledgerScreenState(await provider.getLedger()));
  }, [preview]);
  useEffect(() => { load(); }, [load]);

  const panels = state.kind === 'ready' ? state.data.panels : [];
  useEffect(() => {
    setRevealed(initialRevealCount(panels.length, reducedMotion));
    if (reducedMotion || panels.length <= 1) return;
    const id = setInterval(() => setRevealed((c) => nextRevealCount(c, panels.length, false)), motion.duration.slow);
    return () => clearInterval(id);
  }, [panels.length, reducedMotion]);

  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <SystemPanel kicker={t('ledger.kicker')}>
          <StateView state={state} copy={copyFor('Ledger')} onAction={load} />
        </SystemPanel>
      </ScrollView>
    );
  }
  const biggest = biggestMomentIndex(panels);
  const view = shareView(share);
  const sendUrl = async (url: string) => {
    try { await Share.share(sharePayload(url)); setShareHint(undefined); } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const clip = (globalThis as { navigator?: { clipboard?: { writeText?(text: string): Promise<void> } } }).navigator?.clipboard;
      if (clip?.writeText) await clip.writeText(url).then(() => setShareHint(t('ledger.copied')), () => setShareHint(t('ledger.selectLink')));
      else setShareHint(t('ledger.selectLink'));
    }
  };
  const onShare = async () => {
    if (share.kind === 'shared') return void sendUrl(share.share.url);
    shareKey.current ??= newKey();
    setShare({ kind: 'sharing' });
    const res = await provider.shareLedger(state.data.id, shareKey.current);
    setShare(afterShare(res));
    if (res.ok) sendUrl(res.value.url);
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('ledger.kicker')} title={formatWeekOf(state.data.weekOf)} accent>
        {panels.map((panel, i) => (
          <PanelCard key={panel.id} panel={panel} index={i} total={panels.length} revealed={reducedMotion || i < revealed} isBiggest={i === biggest} reducedMotion={reducedMotion} />
        ))}
        <ShareBox view={view} hint={shareHint} onShare={onShare} />
      </SystemPanel>
    </ScrollView>
  );
}

function ShareBox({ view, hint, onShare }: { view: ReturnType<typeof shareView>; hint?: string; onShare: () => void }) {
  const note = view.note ? (hint ? `${view.note} · ${hint}` : view.note) : undefined;
  useAnnounce(note);
  return (
    <View style={styles.shareBox}>
      {view.title ? <Text variant="label">{view.title}</Text> : null}
      {note ? <Text variant="caption" muted selectable accessibilityLiveRegion="polite">{note}</Text> : null}
      {view.action ? <Button label={view.action} disabled={view.busy} onPress={onShare} /> : null}
    </View>
  );
}

function PanelCard({ panel, index, total, revealed, isBiggest, reducedMotion }: {
  panel: LedgerPanel; index: number; total: number; revealed: boolean; isBiggest: boolean; reducedMotion: boolean;
}) {
  const { color } = useTheme();
  const init = panelMotion(revealed, reducedMotion);
  const opacity = useRef(new Animated.Value(init.opacity)).current;
  const translateY = useRef(new Animated.Value(init.translateY)).current;
  useEffect(() => {
    const spec = panelMotion(revealed, reducedMotion);
    const opts = { duration: spec.duration, easing: Easing.bezier(...(spec.easing as [number, number, number, number])), useNativeDriver: Platform.OS !== 'web' };
    const anim = Animated.parallel([Animated.timing(opacity, { toValue: spec.opacity, ...opts }), Animated.timing(translateY, { toValue: spec.translateY, ...opts })]);
    anim.start();
    return () => anim.stop();
  }, [revealed, reducedMotion]);
  return (
    <Animated.View style={[styles.panel, { backgroundColor: color.ground, borderColor: isBiggest ? color.action : color.border, opacity, transform: [{ translateY }] }]}>
      <Text variant="caption" muted>{`Panel ${index + 1} of ${total}`}</Text>
      {isBiggest ? (
        <View style={[styles.impact, { borderColor: color.action }]}>
          <Text variant="display" style={{ color: color.action }}>{panel.impact ?? panel.title.toUpperCase()}</Text>
        </View>
      ) : null}
      <Text variant="title">{panel.title}</Text>
      <Text>{panel.narration}</Text>
      {panel.redactedRef ? (
        <View style={[styles.proofRow, { borderTopColor: color.border }]}>
          <View style={[styles.proofBadge, { borderColor: color.border }]}>
            <Text variant="caption" muted>{t('ledger.proofTag')}</Text>
          </View>
          <Text variant="caption" muted>{t('ledger.redacted')}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

// No fixed heights: panels expand freely with Dynamic Type.
const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  panel: { borderWidth: border.thin, borderRadius: radius.md, padding: space[4], gap: space[2] },
  impact: { borderWidth: border.thick, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2], alignSelf: 'flex-start' },
  proofRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2], paddingTop: space[2], marginTop: space[1], borderTopWidth: border.thin },
  proofBadge: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: 2 },
  shareBox: { gap: space[2] },
});
