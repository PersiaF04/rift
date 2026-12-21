import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Rank } from '../api/types.ts';
import { parseScale, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { ThemeOverride, useTheme } from '../theme/useTheme.ts';
import { GhostButton, PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { welcomeContent } from './content.ts';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;
const ranks: readonly Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];

// S1/S2: Manhwa System onboarding — looks like a game in the first second, thumb-reachable actions.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color, textScale } = useTheme();
  const scale = parseScale(nav.params?.scale);
  const { step, n, m, title, body, primary, next, secondary, skip: target } = welcomeContent(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const skip = () => navigation.push(target.name, target.params);
  const kicker = n === 2 ? 'PROGRESSION // E–S' : nav.name === 'CameraPriming' ? 'LENS // PRIVACY' : 'KEEPER // ASSIGNMENT';
  return (
    <ThemeOverride value={{ textScale: scale ?? textScale }}>
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <View style={styles.top}>
          {step && n && m ? (
            <View style={styles.stepGroup}>
              <View style={styles.stepRow}>
                <Text variant="caption" style={{ color: color.action }}>RIFT SYSTEM</Text>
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
          ) : null}
          {state.kind === 'ready' ? (
            <SystemPanel kicker={kicker} title="You have been assigned" accent>
              <View style={styles.heroRow}>
                <RankMark rank={n === 2 ? 'S' : 'E'} size="md" />
                <View style={styles.heroText}>
                  <Text variant="display">{title}</Text>
                </View>
              </View>
              {body ? <Text muted>{body}</Text> : null}
              {n === 1 ? (
                <View style={styles.stats}>
                  <StatRow name="Order" value={4} max={10} />
                  <StatRow name="Focus" value={2} max={10} />
                </View>
              ) : n === 2 ? (
                <View style={styles.rankRow}>{ranks.map((r) => <RankMark key={r} rank={r} size="sm" />)}</View>
              ) : null}
            </SystemPanel>
          ) : (
            <SystemPanel kicker="SYSTEM // STATUS">
              <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
            </SystemPanel>
          )}
        </View>
        <View style={styles.actions}>
          {state.kind === 'ready' ? (
            <>
              <PrimaryButton label={primary} disabled={!next}
                onPress={() => next && navigation.push(next.name, scale ? { ...next.params, scale } : next.params)} />
              <GhostButton label={secondary} onPress={skip} />
            </>
          ) : state.kind === 'offline' ? (
            <PrimaryButton label="Play the tutorial Rift" onPress={skip} />
          ) : null}
        </View>
      </ScrollView>
    </ThemeOverride>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[6], padding: space[4], paddingBottom: space[6] },
  top: { gap: space[4] },
  stepGroup: { gap: space[2] },
  stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { flexDirection: 'row', gap: space[2] },
  segment: { flex: 1, height: space[1], borderWidth: border.thin, borderRadius: radius.sm },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  heroText: { flex: 1 },
  stats: { gap: space[2], paddingTop: space[1] },
  rankRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  actions: { gap: space[3] },
});
