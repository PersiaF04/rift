import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { ApiResult, PaywallOffer } from '../api/types.ts';
import type { CancelStep } from '../billing/cancelFlow.ts';
import { createReplayEntitlementClient, createStoreKitSandbox } from '../billing/sandboxes.ts';
import { createSubscriptionLayer, type SubscriptionLayer } from '../billing/subscriptionLayer.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { billingMode, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { previewState } from './load.ts';
import { ReadOnlyOffer, SubscriptionScreen } from './SubscriptionScreen.tsx';

type Props = NativeStackScreenProps<ParamList, RouteName>;
type OfferResult = ApiResult<PaywallOffer>;
const toOfferState = (r: OfferResult): ScreenState<PaywallOffer> => r.ok ? { kind: 'ready', data: r.value }
  : r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' };

function createPreviewLayer(active: boolean): SubscriptionLayer {
  const layer = createSubscriptionLayer({
    store: createStoreKitSandbox(),
    entitlements: createReplayEntitlementClient(),
    newKey: createKeyFactory(randomUUID),
  });
  if (!active) return layer;
  let seeded = false;
  return {
    ...layer,
    async load() {
      if (!seeded) { seeded = true; await layer.purchase('rift.pro.monthly'); }
      return layer.load();
    },
  };
}

// S25: honest paywall & subscription view (E12.R4) — SystemPanel layout, tier comparison, two-tap cancel.
export function PaywallScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<PaywallOffer>>({ kind: 'loading' });
  const preview = nav.params?.state;
  // The subscribed previews buy through the sandbox store, so they exist only in sandbox mode.
  const activePreview = billingMode === 'sandbox' && (preview === 'active' || preview === 'confirming-cancel');
  const layer = useMemo(() => createPreviewLayer(activePreview), [activePreview]);
  const initialCancelStep = useMemo<CancelStep | undefined>(
    () => (preview === 'confirming-cancel' ? { kind: 'confirming' } : undefined),
    [preview],
  );

  const load = useCallback(() => {
    let live = true;
    const forced = activePreview ? undefined : previewState(preview);
    if (forced) return setState(forced as ScreenState<PaywallOffer>);
    setState({ kind: 'loading' });
    provider.getPaywallOffer().then((r) => live && setState(toOfferState(r)));
    return () => { live = false; };
  }, [activePreview, preview]);

  useEffect(load, [load]);
  const stayFree = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'));

  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <SystemPanel kicker={t('subscription.kicker')} title={t('subscription.title')}>
          <StateView state={state} copy={copyFor('Paywall')} onAction={load} />
          <Button variant="secondary" label={t('paywall.stayFree')} onPress={stayFree} />
        </SystemPanel>
      </ScrollView>
    );
  }

  if (billingMode === 'read-only') return <ReadOnlyOffer offer={state.data} onStayFree={stayFree} />;
  return <SubscriptionScreen layer={layer} offer={state.data} initialCancelStep={initialCancelStep} />;
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
});
