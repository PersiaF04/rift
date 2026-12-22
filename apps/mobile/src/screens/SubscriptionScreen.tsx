import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { StateCopy, ScreenState } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { afterCancel, canCancel, cancelView, dismissCancel, entitlementSummary, tapCancel, type CancelStep } from '../billing/cancelFlow.ts';
import type { BillingSnapshot, SubscriptionLayer } from '../billing/subscriptionLayer.ts';

const newKey = createKeyFactory(randomUUID);
const copy: StateCopy = {
  loading: 'Loading your subscription',
  error: { title: 'Store unavailable', body: 'Nothing was charged. Try again in a moment.', action: 'Try again' },
  offline: { title: "You're offline", body: 'Reconnect to manage or restore your subscription.' },
};

export function SubscriptionScreen({ layer }: { layer: SubscriptionLayer }) {
  const { color } = useTheme();
  const [screen, setScreen] = useState<ScreenState<BillingSnapshot>>({ kind: 'loading' });
  const [cancelStep, setCancelStep] = useState<CancelStep>({ kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const cancelKey = useRef<IdempotencyKey | null>(null);

  const load = useCallback(async () => {
    setScreen({ kind: 'loading' });
    const res = await layer.load();
    setScreen(res.ok ? { kind: 'ready', data: res.value }
      : res.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
  }, [layer]);

  useEffect(() => { void load(); }, [load]);
  const cv = cancelView(cancelStep);
  useAnnounce(notice ?? undefined);
  useAnnounce(cv.note);

  if (screen.kind !== 'ready') {
    return <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}><StateView state={screen} copy={copy} onAction={load} /></ScrollView>;
  }

  const { products, entitlement } = screen.data;
  const plan = products[0];

  const buy = async () => {
    if (!plan) return;
    const res = await layer.purchase(plan.id, newKey());
    if (res.ok) { setScreen({ kind: 'ready', data: { products, entitlement: res.value } }); setNotice('Subscription active.'); }
    else setNotice(res.error.kind === 'cancelled_by_user' ? 'Purchase cancelled. Nothing was charged.' : 'Store unavailable. Try again.');
  };

  const restore = async () => {
    const res = await layer.restore(newKey());
    if (!res.ok) return setNotice(res.error.kind === 'offline' ? "You're offline. Couldn't restore purchases." : 'Store unavailable. Try again.');
    setScreen({ kind: 'ready', data: { products, entitlement: res.value.entitlement } });
    setNotice(res.value.restored ? 'Purchases restored.' : 'No active purchases found on this store account.');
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
      <Text variant="title">{t('subscription.title')}</Text>
      <Text>{entitlementSummary(entitlement)}</Text>
      {notice ? <Text variant="caption" muted accessibilityLiveRegion="polite">{notice}</Text> : null}
      {!canCancel(entitlement) && plan ? <Button label={`Subscribe (${plan.priceLabel})`} onPress={buy} /> : null}
      <Button label={t('subscription.restore')} variant="secondary" onPress={restore} />
      {canCancel(entitlement) || cancelStep.kind !== 'idle' ? (
        <View style={styles.box}>
          {cv.title ? <Text variant="label">{cv.title}</Text> : null}
          {cv.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{cv.note}</Text> : null}
          {cv.primaryLabel ? <Button label={cv.primaryLabel} variant={cancelStep.kind === 'confirming' ? 'primary' : 'secondary'} disabled={cv.busy}
            onPress={cancelStep.kind === 'confirming' ? confirmCancel : () => setCancelStep(tapCancel(cancelStep))} /> : null}
          {cv.secondaryLabel ? <Button label={cv.secondaryLabel} variant="secondary" onPress={() => setCancelStep(dismissCancel(cancelStep))} /> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, box: { gap: space[2] } });
