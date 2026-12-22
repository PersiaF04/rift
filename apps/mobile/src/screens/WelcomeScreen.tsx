import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Animated, Easing, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { parseScale, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { entrance } from '../onboarding/entrance.ts';
import { LensScene } from '../onboarding/LensScene.tsx';
import { OnboardingWindow } from '../onboarding/OnboardingWindow.tsx';
import { RankLadder } from '../onboarding/RankLadder.tsx';
import { TypedHeading } from '../onboarding/TypedHeading.tsx';
import { useEntrance } from '../onboarding/useEntrance.ts';
import { useSfx } from '../sound/useSfx.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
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
    const anim = Animated.sequence([Animated.delay(entrance(reducedMotion).visual.delay), Animated.parallel([
      Animated.timing(opacity, { toValue: reveal.to.opacity, duration: reveal.durationMs, easing, useNativeDriver }),
      Animated.timing(scale, { toValue: reveal.to.scale, duration: reveal.durationMs, easing, useNativeDriver }),
      Animated.timing(translateY, { toValue: reveal.to.translateY, duration: reveal.durationMs, easing, useNativeDriver }),
    ])]);
    anim.start();
    return () => anim.stop();
  }, [reducedMotion, opacity, scale, translateY]);

  return (
    <Animated.View style={[styles.heroBand, { opacity, transform: [{ translateY }, { scale }] }]}>
      <RankMark rank={rank} size="hero" glowing />
      <View style={styles.heroMeta}>
        <Text variant="label" style={{ color: color.action }}>{t('welcome.startingRank')}</Text>
        <Text muted>{t('welcome.rankHint')}</Text>
      </View>
    </Animated.View>
  );
}

function StepVisual({ n, progress }: { n?: number; progress: Animated.Value }) {
  if (n === 1) return (
    <>
      <WelcomeRankHero rank="E" />
      <View style={styles.stats}>
        <StatRow name={t('stat.order')} value={4} max={10} />
        <StatRow name={t('stat.focus')} value={2} max={10} />
      </View>
    </>
  );
  if (n === 2) return <RankLadder current="E" progress={progress} />;
  return <LensScene />;
}

// S1/S2: onboarding as one full-height System window per step, actions in thumb reach.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color, textScale } = useTheme();
  const insets = useSafeAreaInsets();
  const scale = parseScale(nav.params?.scale);
  const { step, n, m, title, body, primary, next, secondary, skip: target } = welcomeContent(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const progress = useEntrance(state.kind === 'ready');
  const { play, preload, unlock } = useSfx();
  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);
  // Only browsers need a tap before sound; on a phone the first window opens with its cue and haptic.
  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    void preload().then(() => {
      if (!live) return;
      if (Platform.OS !== 'web') unlock();
      play('system-open');
    });
    return () => { live = false; };
  }, [state.kind, n, play, preload, unlock]);
  const skip = () => navigation.push(target.name, target.params);
  const back = n && n > 1 && navigation.canGoBack() ? () => navigation.goBack() : undefined;
  const padding = { paddingTop: space[3] + insets.top, paddingBottom: space[3] + insets.bottom, paddingLeft: space[3] + insets.left, paddingRight: space[3] + insets.right };
  return (
    <ThemeOverride value={{ textScale: scale ?? textScale }}>
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={[styles.content, padding]}>
        <OnboardingWindow progress={progress} step={step && n && m ? { n, m, label: step } : undefined} onBack={back}>
          {state.kind === 'ready' ? (
            <>
              <TypedHeading text={title} progress={progress.heading} />
              {body ? <Animated.View style={{ opacity: progress.body }}><Text muted>{body}</Text></Animated.View> : null}
              <Animated.View style={[styles.visual, { opacity: progress.visual }]}><StepVisual n={n} progress={progress.visual} /></Animated.View>
              <Animated.View style={[styles.actions, { opacity: progress.actions }]}>
                <PrimaryButton label={primary} disabled={!next}
                  onPress={() => next && navigation.push(next.name, scale ? { ...next.params, scale } : next.params)} />
                <Button variant="link" label={secondary} onPress={skip} />
              </Animated.View>
            </>
          ) : (
            <>
              <View style={styles.visual}>
                <SystemPanel kicker={t('moment.systemStatus')}>
                  <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
                </SystemPanel>
              </View>
              {state.kind === 'offline' ? <PrimaryButton label={t('welcome.offlinePlay')} onPress={skip} /> : null}
            </>
          )}
        </OnboardingWindow>
      </ScrollView>
    </ThemeOverride>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  visual: { flexGrow: 1, justifyContent: 'center', gap: space[4] },
  heroBand: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space[3], paddingVertical: space[4] },
  heroMeta: { alignItems: 'center', gap: space[1] },
  stats: { gap: space[3] },
  actions: { gap: space[2] },
});
