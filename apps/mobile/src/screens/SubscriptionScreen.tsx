import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, PaywallOffer } from '../api/types.ts';
import { afterCancel, canCancel, cancelView, dismissCancel, entitlementSummary, tapCancel, type CancelStep } from '../billing/cancelFlow.ts';
import type { BillingSnapshot, SubscriptionLayer } from '../billing/subscriptionLayer.ts';
import { t } from '../i18n/index.ts';
import { paywallView, type PaywallView } from '../paywall/paywall.ts';
import type { ScreenState, StateCopy } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';

type Props = { layer: SubscriptionLayer; offer?: PaywallOffer; initialCancelStep?: CancelStep };
const newKey = createKeyFactory(randomUUID);
const stateCopy = (): StateCopy => ({
  loading: t('subscription.loading'),
  error: { title: t('subscription.errorTitle'), body: t('subscription.errorBody'), action: t('subscription.errorAction') },
  offline: { title: t('subscription.offlineTitle'), body: t('subscription.offlineBody') },
});

function TierPanel({ view }: { view: PaywallView | null }) {
  return (
    <SystemPanel kicker={t('subscription.tiersKicker')} title={t('subscription.tiersTitle')}>
      <View style={styles.list}>
        <Text variant="label">{view?.paidHeading ?? t('subscription.paidHeading')}</Text>
        {view ? view.paidItems.map((i) => <Text key={i}>{i}</Text>) : <Text>{t('subscription.paidItems')}</Text>}
      </View>
      <View style={styles.list}>
        <Text variant="label">{view?.freeHeading ?? t('subscription.freeHeading')}</Text>
        {view ? view.freeItems.map((i) => <Text key={i} muted>{i}</Text>) : <Text muted>{t('subscription.freeItems')}</Text>}
      </View>
    </SystemPanel>
  );
}

function CancelPanel({ step, onTap, onConfirm, onDismiss }: { step: CancelStep; onTap: () => void; onConfirm: () => void; onDismiss: () => void }) {
  const cv = cancelView(step);
  const confirming = step.kind === 'confirming';
  return (
    <SystemPanel kicker={t('subscription.manageKicker')} title={cv.title ?? t('subscription.manageTitle')}>
      {cv.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{cv.note}</Text> : null}
      {cv.primaryLabel ? <Button label={cv.primaryLabel} variant={confirming ? 'primary' : 'secondary'} disabled={cv.busy} onPress={confirming ? onConfirm : onTap} /> : null}
      {cv.secondaryLabel ? <Button label={cv.secondaryLabel} variant="secondary" onPress={onDismiss} /> : null}
    </SystemPanel>
  );
}

const summaryCopy = (view: PaywallView | null, priceLabel?: string) => ({
  title: view ? view.headline : t('subscription.title'),
  price: view ? view.priceLine : (priceLabel ?? ''),
  terms: view ? view.trialTerms : t('subscription.cancelTerms'),
});

function SummaryPanel({ snapshot, view, notice, onBuy, onRestore }: {
  snapshot: BillingSnapshot; view: PaywallView | null; notice: string | null; onBuy: () => void; onRestore: () => void;
}) {
  const plan = snapshot.products[0];
  const copy = summaryCopy(view, plan?.priceLabel);
  const canBuy = !canCancel(snapshot.entitlement) && Boolean(plan);
  return (
    <SystemPanel kicker={t('subscription.kicker')} title={copy.title} accent>
      <Text>{entitlementSummary(snapshot.entitlement)}</Text>
      <Text variant="label">{copy.price}</Text>
      <Text variant="caption" muted>{copy.terms}</Text>
      {notice ? <Text variant="caption" muted accessibilityLiveRegion="polite">{notice}</Text> : null}
      {canBuy ? <Button label={t('subscription.subscribe')} onPress={onBuy} /> : null}
      <Button label={t('subscription.restore')} variant="secondary" onPress={onRestore} />
    </SystemPanel>
  );
}

// Over HTTP there is no live store yet (billing/mode.ts): the server's offer and tiers are
// shown, with no Subscribe or Restore, so nothing can fake an entitlement.
export function ReadOnlyOffer({ offer, onStayFree }: { offer: PaywallOffer; onStayFree: () => void }) {
  const { color } = useTheme();
  const view = paywallView(offer);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('subscription.kicker')} title={view.headline} accent>
        <Text variant="label">{view.priceLine}</Text>
        <Text variant="caption" muted>{view.trialTerms}</Text>
        <Text accessibilityLiveRegion="polite">{t('paywall.readOnlyNote')}</Text>
        <Button variant="secondary" label={t('paywall.stayFree')} onPress={onStayFree} />
      </SystemPanel>
      <TierPanel view={view} />
    </ScrollView>
  );
}

export function SubscriptionScreen({ layer, offer, initialCancelStep }: Props) {
  const { color } = useTheme();
  const [screen, setScreen] = useState<ScreenState<BillingSnapshot>>({ kind: 'loading' });
  const [cancelStep, setCancelStep] = useState<CancelStep>(initialCancelStep ?? { kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const cancelKey = useRef<IdempotencyKey | null>(null);

  const load = useCallback(async () => {
    setScreen({ kind: 'loading' });
    const res = await layer.load();
    setScreen(res.ok ? { kind: 'ready', data: res.value } : res.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
  }, [layer]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (initialCancelStep) setCancelStep(initialCancelStep); }, [initialCancelStep]);
  useAnnounce(notice ?? undefined);
  useAnnounce(cancelView(cancelStep).note);

  if (screen.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <SystemPanel kicker={t('subscription.kicker')} title={t('subscription.title')}>
          <StateView state={screen} copy={stateCopy()} onAction={load} />
        </SystemPanel>
      </ScrollView>
    );
  }

  const { products, entitlement } = screen.data;
  const plan = products[0];
  const view = offer ? paywallView(offer) : null;
  const buy = async () => {
    if (!plan) return;
    const res = await layer.purchase(plan.id, newKey());
    if (res.ok) { setScreen({ kind: 'ready', data: { products, entitlement: res.value } }); setNotice(t('subscription.activeNotice')); }
    else setNotice(t(res.error.kind === 'cancelled_by_user' ? 'subscription.cancelledNotice' : 'subscription.unavailableNotice'));
  };
  const restore = async () => {
    const res = await layer.restore(newKey());
    if (!res.ok) return setNotice(t(res.error.kind === 'offline' ? 'subscription.offlineRestore' : 'subscription.unavailableNotice'));
    setScreen({ kind: 'ready', data: { products, entitlement: res.value.entitlement } });
    setNotice(t(res.value.restored ? 'subscription.restoredNotice' : 'subscription.noPurchasesNotice'));
  };
  const confirmCancel = async () => {
    cancelKey.current ??= newKey();
    setCancelStep({ kind: 'cancelling' });
    const res = await layer.cancel(cancelKey.current);
    setCancelStep(afterCancel(res));
    if (res.ok) setScreen({ kind: 'ready', data: { products, entitlement: res.value.entitlement } });
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SummaryPanel snapshot={screen.data} view={view} notice={notice} onBuy={buy} onRestore={restore} />
      {canCancel(entitlement) || cancelStep.kind !== 'idle' ? (
        <CancelPanel step={cancelStep} onTap={() => setCancelStep(tapCancel(cancelStep))} onConfirm={confirmCancel} onDismiss={() => setCancelStep(dismissCancel(cancelStep))} />
      ) : null}
      <TierPanel view={view} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  list: { gap: space[1] },
});
