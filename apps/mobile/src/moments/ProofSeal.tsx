import { useEffect, useMemo } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Verdict } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from '../ui/Text.tsx';
import type { MomentFeedback } from './playback.ts';
import { proofSealSpec } from './specs.ts';
import { useMomentTimeline } from './useMomentTimeline.ts';

type Props = { status: Verdict['status']; xpAwarded?: number; feedback?: MomentFeedback; announce?: boolean };

// Proof seal signature moment: only approved proofs stamp a seal; rejected/pending stay quiet.
export function ProofSeal({ status, xpAwarded = 0, feedback, announce = true }: Props) {
  const reducedMotion = useReducedMotion();
  const { color } = useTheme();
  const approved = status === 'approved';
  const spec = useMemo(() => proofSealSpec(xpAwarded, reducedMotion), [xpAwarded, reducedMotion]);
  const { frame, pose } = useMomentTimeline(spec, { active: approved, feedback });

  useEffect(() => {
    if (approved && announce) AccessibilityInfo.announceForAccessibility(spec.frames[0].caption);
  }, [approved, announce, spec]);

  if (!approved) return null;
  return (
    <Animated.View
      accessible accessibilityRole="alert" accessibilityLabel={frame.caption} accessibilityLiveRegion="polite"
      style={[styles.seal, { backgroundColor: color.surface, borderColor: color.action }, pose]}
    >
      <View style={styles.row}>
        <Text variant="caption" style={{ color: color.action }}>{t('moment.proofSealed')}</Text>
        <Text variant="label" style={{ color: color.text }}>{`+${xpAwarded} XP`}</Text>
      </View>
      <Text variant="display" style={{ color: color.action }}>{frame.impactText ?? 'SEALED'}</Text>
      <Text variant="caption" muted>{frame.caption}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  seal: { borderWidth: border.thick, borderRadius: radius.sm, paddingVertical: space[3], paddingHorizontal: space[4], gap: space[1] },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
});
