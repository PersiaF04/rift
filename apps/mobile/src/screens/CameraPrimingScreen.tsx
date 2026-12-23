import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { t } from '../i18n/index.ts';
import { grantedTarget, noCameraTarget, parsePermission, primingView, requestCamera, type CameraPermissionResult, type PrimingAction, type PrimingView } from '../lens/cameraPermission.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { copyFor } from '../navigation/routes.ts';
import { cameraPermission } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, 'CameraPriming'>;

// S2: real reason before the OS prompt; denial or restriction opens the non-camera path.
export function CameraPrimingScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const preview = parsePermission(nav.params?.permission);
  const [perm, setPerm] = useState<CameraPermissionResult>(() => ({ status: preview ?? 'undetermined', canAskAgain: !preview }));
  const [busy, setBusy] = useState(false);
  const { state, retry } = useScreen('CameraPriming', nav.params?.state);
  const step = onboardingStep('CameraPriming');
  useEffect(() => {
    if (preview) return void setPerm({ status: preview, canAskAgain: false });
    let live = true;
    cameraPermission.check().then((r) => live && r.status !== 'granted' && setPerm(r)).catch(() => {});
    return () => { live = false; };
  }, [preview]);
  const goNoCamera = () => opener(navigation).push(noCameraTarget.name, noCameraTarget.params);
  const run = async (action: PrimingAction) => {
    if (action === 'noCamera') return goNoCamera();
    if (action === 'settings') return void cameraPermission.openSettings().catch(() => {});
    setBusy(true);
    const next = await requestCamera(cameraPermission);
    setBusy(false);
    if (next.status === 'granted') opener(navigation).push(grantedTarget.name, grantedTarget.params);
    else setPerm(next);
  };
  const view = primingView(perm);
  useAnnounce(view.statusBadge ? `${view.statusBadge}. ${view.title}` : undefined);
  const ready = state.kind === 'ready';
  return (
    <ActionScroll>
      {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
      <SystemPanel kicker={t('cameraPriming.kicker')} accent={ready && !view.statusBadge}>
        {!ready ? <StateView state={state} copy={copyFor('CameraPriming')} onAction={retry} /> : (
          <View style={styles.body} accessibilityLiveRegion="polite">
            {view.statusBadge ? (
              <View accessible accessibilityRole="alert" accessibilityLabel={view.statusBadge} style={[styles.alert, { borderLeftColor: color.danger }]}>
                <Text variant="label">{view.statusBadge}</Text>
              </View>
            ) : null}
            <Text variant="display">{view.title}</Text>
            <Text>{view.body}</Text>
            <Text variant="caption" muted>{view.detail}</Text>
          </View>
        )}
      </SystemPanel>
      {ready ? <PrimingActions view={view} busy={busy} run={run} /> : null}
      {state.kind === 'offline' ? <ActionFooter><Button variant="secondary" label={t('cameraPriming.noCamera')} onPress={goNoCamera} /></ActionFooter> : null}
    </ActionScroll>
  );
}

// One primary per screen: the view's main action leads, the way out stays secondary.
type PrimingActionsProps = { view: PrimingView; busy: boolean; run: (action: PrimingAction) => void };
function PrimingActions({ view, busy, run }: PrimingActionsProps) {
  const { primary, secondary } = view;
  return (
    <ActionFooter>
      <PrimaryButton label={primary.label} disabled={busy} onPress={() => void run(primary.action)} />
      {secondary ? <Button variant="secondary" label={secondary.label} disabled={busy} onPress={() => void run(secondary.action)} /> : null}
    </ActionFooter>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  alert: { borderLeftWidth: border.thick, paddingHorizontal: space[3], paddingVertical: space[2] },
});
