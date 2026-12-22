import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import type { ApiResult, PaywallOffer } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { paywallView } from '../paywall/paywall.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;
type OfferResult = ApiResult<PaywallOffer>;
const toOfferState = (r: OfferResult): ScreenState<PaywallOffer> => r.ok ? { kind: 'ready', data: r.value }
  : r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' };

// S25: honest paywall (E12.R4) — clear price, explicit trial terms, store-unavailable state, no dark patterns.
export function PaywallScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<PaywallOffer>>({ kind: 'loading' });
  const [note, setNote] = useState<string>();
  useAnnounce(note);
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as ScreenState<PaywallOffer>);
    setState({ kind: 'loading' });
    provider.getPaywallOffer().then((r) => live && setState(toOfferState(r)));
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);
  const stayFree = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'));
  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <StateView state={state} copy={copyFor('Paywall')} onAction={load} />
        <Button variant="secondary" label={t('paywall.stayFree')} onPress={stayFree} />
      </ScrollView>
    );
  }
  const view = paywallView(state.data);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{view.headline}</Text>
      <View style={[styles.box, { backgroundColor: color.surface, borderColor: color.border }]}>
        <Text variant="label">{view.priceLine}</Text>
        <Text variant="caption" muted>{view.trialTerms}</Text>
      </View>
      <View style={styles.list}><Text variant="label">{view.paidHeading}</Text>{view.paidItems.map((i) => <Text key={i}>{i}</Text>)}</View>
      <View style={styles.list}><Text variant="label">{view.freeHeading}</Text>{view.freeItems.map((i) => <Text key={i} muted>{i}</Text>)}</View>
      {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
      <Button label={view.primaryAction} onPress={() => setNote('Store checkout connects in billing. Nothing was charged.')} />
      <Button variant="secondary" label={view.secondaryAction} onPress={stayFree} />
      <Button variant="secondary" label={view.restoreAction} onPress={() => setNote('No previous purchases found on this device.')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  box: { borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], gap: space[2] },
  list: { gap: space[1] },
});
