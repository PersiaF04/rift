import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { opener, type ParamList, parseScale } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { useSfx } from '../sound/useSfx.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { ThemeOverride, useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { heroRankReveal } from '../ui/primitives.ts';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { welcomeContent } from './content.ts';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;
const ranks: readonly Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];

function StepHeader({ step, n, m }: { step?: string; n?: number; m?: number }) {
  const { color } = useTheme();
  if (!step || !n || !m) return null;
  return (
    <View style={styles.stepGroup}>
      <View style={styles.stepRow}>
        <Text variant="caption" style={{ color: color.action }}>{t('welcome.system')}</Text>
        <Text variant="caption" muted accessibilityLabel={step}>{step}</Text>
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={step}
        accessibilityValue={{ min: 1, max: m, now: n }} style={styles.track}>
        {Array.from({ length: m }, (_, i) => (
          <View key={i} style={[styles.segment, {
            backgroundColor: i < n ? color.action : 'transparent',
            borderColor: i < n ? color.action : color.border,
          }]} />
        ))}
      </View>
    </View>
  );
}

function WelcomeRankHero({ rank }: { rank: Rank }) {
  const { color } = useTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const reveal = heroRankReveal(reducedMotion);
    opacity.setValue(reveal.from.opacity);
    scale.setValue(reveal.from.scale);
    translateY.setValue(reveal.from.translateY);
    if (reducedMotion) return;
    const easing = Easing.bezier(...reveal.easing);
    const useNativeDriver = Platform.OS !== 'web';
    const anim = Animated.parallel([
      Animated.timing(opacity, { toValue: reveal.to.opacity, duration: reveal.durationMs, easing, useNativeDriver }),
      Animated.timing(scale, { toValue: reveal.to.scale, duration: reveal.durationMs, easing, useNativeDriver }),
      Animated.timing(translateY, { toValue: reveal.to.translateY, duration: reveal.durationMs, easing, useNativeDriver }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [reducedMotion, opacity, scale, translateY]);

  return (
    <Animated.View style={[styles.heroBand, { opacity, transform: [{ translateY }, { scale }] }]}>
      <RankMark rank={rank} size="hero" glowing />
      <View style={styles.heroMeta}>
        <Text variant="caption" style={{ color: color.action }}>{t('welcome.startingRank')}</Text>
        <Text variant="label" muted>{t('welcome.rankHint')}</Text>
      </View>
    </Animated.View>
  );
}

function WelcomePanel({ kicker, n, title, body }: { kicker: string; n?: number; title: string; body?: string }) {
  return (
    <SystemPanel kicker={kicker} title={t('tutorial.1.kicker')} accent>
      {n === 1 ? (
        <Text variant="display">{title}</Text>
      ) : (
        <View style={styles.heroRow}>
          <RankMark rank={n === 2 ? 'S' : 'E'} size="md" />
          <View style={styles.heroText}><Text variant="display">{title}</Text></View>
        </View>
      )}
      {body ? <Text muted>{body}</Text> : null}
      {n === 1 ? (
        <View style={styles.stats}>
          <StatRow name={t('stat.order')} value={4} max={10} />
          <StatRow name={t('stat.focus')} value={2} max={10} />
        </View>
      ) : n === 2 ? (
        <View style={styles.rankRow}>{ranks.map((r) => <RankMark key={r} rank={r} size="sm" />)}</View>
      ) : null}
    </SystemPanel>
  );
}

const kickerFor = (name: RouteName, n?: number) =>
  n === 2 ? 'PROGRESSION // E–S' : name === 'CameraPriming' ? 'LENS // PRIVACY' : 'KEEPER // ASSIGNMENT';

// S1/S2: Manhwa System onboarding — glowing RankMark hero on S1, thumb-reachable actions.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color, textScale } = useTheme();
  const insets = useSafeAreaInsets();
  const scale = parseScale(nav.params?.scale);
  const { step, n, m, title, body, primary, next, secondary, skip: target } = welcomeContent(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const { play } = useSfx();
  useEffect(() => { if (state.kind === 'ready') play('system-open'); }, [state.kind, n, play]);
  const skip = () => opener(navigation).push(target.name, target.params);
  const padding = { paddingBottom: space[6] + insets.bottom, paddingLeft: space[4] + insets.left, paddingRight: space[4] + insets.right };
  return (
    <ThemeOverride value={{ textScale: scale ?? textScale }}>
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={[styles.content, padding]}>
        <View style={styles.top}>
          <StepHeader step={step} n={n} m={m} />
          {state.kind === 'ready' ? (
            <WelcomePanel kicker={kickerFor(nav.name, n)} n={n} title={title} body={body} />
          ) : (
            <SystemPanel kicker={t('moment.systemStatus')}>
              <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
            </SystemPanel>
          )}
        </View>
        {state.kind === 'ready' && n === 1 ? <WelcomeRankHero rank="E" /> : null}
        <View style={styles.actions}>
          {state.kind === 'ready' ? (
            <>
              <PrimaryButton label={primary} disabled={!next}
                onPress={() => next && opener(navigation).push(next.name, scale ? { ...next.params, scale } : next.params)} />
              <Button variant="link" label={secondary} onPress={skip} />
            </>
          ) : state.kind === 'offline' ? (
            <PrimaryButton label={t('welcome.offlinePlay')} onPress={skip} />
          ) : null}
        </View>
      </ScrollView>
    </ThemeOverride>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], paddingTop: space[4] },
  top: { gap: space[4] },
  stepGroup: { gap: space[2] },
  stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { flexDirection: 'row', gap: space[2] },
  segment: { flex: 1, height: space[1], borderWidth: border.thin, borderRadius: radius.sm },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  heroText: { flex: 1 },
  heroBand: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3], paddingVertical: space[4] },
  heroMeta: { alignItems: 'center', gap: space[1] },
  stats: { gap: space[2], paddingTop: space[1] },
  rankRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  actions: { gap: space[3] },
});
