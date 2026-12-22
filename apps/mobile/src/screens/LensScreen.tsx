import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { t } from '../i18n/index.ts';
import { riftPlacement, type RiftPlacement } from '../lens/anchor.ts';
import { loadLensView, type LensViewData } from '../lens/lensView.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { arTracker, lens, provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { GhostButton, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';
import { previewState } from './load.ts';

type Props = NativeStackScreenProps<ParamList, 'Lens'>;

function AnchorStage({ placement, reducedMotion }: { placement: RiftPlacement; reducedMotion: boolean }) {
  const { color } = useTheme();
  const isAr = placement.mode === 'ar';
  const pct = (v: number) => `${Math.round(v * 100)}%` as `${number}%`;
  const trackingLine = placement.followTracking ? 'TRACKING: LIVE'
    : reducedMotion ? 'TRACKING: STATIC (REDUCED MOTION)' : 'TRACKING: 2D OVERLAY';
  return (
    <View accessible accessibilityLabel={`${placement.modeLabel}. ${trackingLine}`}
      style={[styles.stage, { backgroundColor: color.surface, borderColor: isAr ? color.action : color.border }]}>
      <View style={styles.stageBar}>
        <Text variant="caption" style={{ color: isAr ? color.action : color.textMuted }}>{isAr ? '[ AR ANCHOR ]' : '[ 2D OVERLAY ]'}</Text>
        <Text variant="caption" muted>{trackingLine}</Text>
      </View>
      <View style={[styles.reticle, { left: pct(placement.screen.x), top: pct(placement.screen.y),
        borderColor: isAr ? color.action : color.border, borderWidth: isAr ? border.thick : border.thin }]}>
        <Text variant="caption" style={{ color: isAr ? color.action : color.text }}>{t('lens.riftSeam')}</Text>
      </View>
    </View>
  );
}

// S3: The Lens — renders AR-anchored or 2D-overlay Rift opening via openRiftAnchor + riftPlacement + SystemWindow.
export function LensScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<ScreenState<LensViewData>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setPhase({ kind: 'loading' });
    loadLensView({ lens, provider, tracker: arTracker }).then((next) => alive && setPhase(next));
    return () => { alive = false; };
  }, [attempt]);

  const view = (previewState(nav.params?.state) as ScreenState<LensViewData> | undefined) ?? phase;
  const placement = view.kind === 'ready' ? riftPlacement(view.data.anchor, reducedMotion) : null;
  const openRift = () => placement && navigation.push(placement.next);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {view.kind !== 'ready' || !placement ? (
        <SystemPanel kicker={t('lens.kicker')}>
          <StateView state={view.kind === 'ready' ? { kind: 'empty' } : view} copy={copyFor('Lens')} onAction={() => setAttempt((n) => n + 1)} />
        </SystemPanel>
      ) : (
        <View style={styles.stack}>
          <AnchorStage placement={placement} reducedMotion={reducedMotion} />
          <SystemWindow visible modal={false} kicker={placement.mode === 'ar' ? 'RIFT ANCHORED' : '2D RIFT OVERLAY'} title={view.data.riftTitle}>
            <Text variant="label">{placement.modeLabel}</Text>
            <Text variant="caption" muted>{view.data.redactionLine}</Text>
            <PrimaryButton label={placement.primaryAction} onPress={openRift} />
            {view.data.cameraDenied ? <GhostButton label={t('lens.browseCatalogue')} onPress={() => navigation.push('Home')} /> : null}
          </SystemWindow>
          <VoiceBar route="Lens" onPrimary={openRift} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], padding: space[4], paddingBottom: space[6] },
  stack: { gap: space[4] },
  stage: { height: 180, borderWidth: border.thin, borderRadius: radius.md, padding: space[3], overflow: 'hidden' },
  stageBar: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space[2] },
  reticle: { position: 'absolute', borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1], transform: [{ translateX: -52 }, { translateY: -14 }] },
});
