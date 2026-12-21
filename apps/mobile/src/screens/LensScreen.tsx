import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { createReplayTracker, lensPresentation, loadLensView, type LensReady } from '../lens/lensView.ts';
import type { LensDevice } from '../lens/redact.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { GhostButton, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';

type Props = NativeStackScreenProps<ParamList, 'Lens'>;
const tracker = createReplayTracker();
const previews: Record<string, ScreenState<LensReady>> = {
  empty: { kind: 'empty' }, loading: { kind: 'loading' }, error: { kind: 'error', retryable: true }, offline: { kind: 'offline' },
};

function lensForParam(param: string | undefined): LensDevice {
  if (param === 'camera-denied') return { ...lens, readDevice: async () => ({ ...(await lens.readDevice()), cameraGranted: false }) };
  if (param === 'overlay') return { ...lens, readDevice: async () => ({ ...(await lens.readDevice()), arSupported: false }) };
  return lens;
}

// S3: The Lens — AR-anchored or 2D-overlay Rift opening via openRiftAnchor + riftPlacement + SystemWindow.
export function LensScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const reducedMotion = useReducedMotion();
  const param = nav.params?.state;
  const preview = param && Object.hasOwn(previews, param) ? previews[param] : undefined;
  const [state, setState] = useState<ScreenState<LensReady>>(preview ?? { kind: 'loading' });

  const load = useCallback(() => {
    let live = true;
    if (preview) { setState(preview); return () => { live = false; }; }
    setState({ kind: 'loading' });
    loadLensView({ lens: lensForParam(param), provider, tracker }).then((next) => live && setState(next));
    return () => { live = false; };
  }, [param, preview]);
  useEffect(load, [load]);

  if (state.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <SystemPanel kicker="S3 // THE LENS"><StateView state={state} copy={copyFor('Lens')} onAction={load} /></SystemPanel>
      </ScrollView>
    );
  }
  const view = lensPresentation(state.data, reducedMotion);
  const badge = state.data.cameraDenied ? 'CATALOGUE' : view.placement.mode === 'ar' ? 'AR LOCK' : '2D OVERLAY';
  const pin = { left: `${Math.round(view.placement.screen.x * 100)}%`, top: `${Math.round(view.placement.screen.y * 100)}%` } as const;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <View accessible accessibilityLabel={`${view.kicker}. ${view.trackingNote}`} style={[styles.viewport, { backgroundColor: color.surface, borderColor: color.border }]}>
        <View style={[styles.badge, { borderColor: color.action, backgroundColor: color.ground }]}><Text variant="caption" style={{ color: color.action }}>{badge}</Text></View>
        <View style={[styles.reticle, pin, { borderColor: color.action }]}><View style={[styles.seam, { backgroundColor: color.action }]} /></View>
      </View>
      <SystemWindow visible kicker={view.kicker} title={view.title}>
        <Text variant="label">{view.trackingNote}</Text>
        <Text variant="caption" muted>{view.redactionNote}</Text>
        {state.data.catalogueRifts.map((r) => (
          <View key={r.id} style={[styles.row, { borderColor: color.border }]}><Text variant="body">{`${r.title} · about ${r.xpPreview} XP`}</Text></View>
        ))}
        <PrimaryButton label={view.placement.primaryAction} onPress={() => navigation.push(view.placement.next)} />
        {state.data.cameraDenied ? <GhostButton label="Browse quest board" onPress={() => navigation.push('Home')} /> : null}
      </SystemWindow>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], padding: space[4], paddingBottom: space[6] },
  viewport: { flex: 1, minHeight: 180, borderWidth: border.thin, borderRadius: radius.md, padding: space[3], position: 'relative', overflow: 'hidden' },
  badge: { alignSelf: 'flex-start', borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1] },
  reticle: { position: 'absolute', width: 44, height: 44, marginLeft: -22, marginTop: -22, borderWidth: border.thick, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  seam: { width: 2, height: 24 },
  row: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2] },
});
