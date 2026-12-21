import type { ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Rank } from '../api/types.ts';
import { destination, type ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName> & { children?: ReactNode };

function renderLines(name: RouteName, lines: string[], borderColor: string) {
  if (name === 'Status' && lines[0]?.startsWith('Rank ')) {
    const rank = lines[0].slice(5, 6) as Rank;
    const stats = lines.slice(2).map((l) => l.match(/^([A-Za-z]+)\s+(\d+)$/)).filter((m): m is RegExpMatchArray => !!m);
    return (
      <View style={styles.stack}>
        <View style={styles.statusHead}>
          <RankMark rank={rank} size="md" />
          <View style={styles.statusMeta}><Text variant="title">{lines[0]}</Text>{lines[1] ? <Text variant="caption" muted>{lines[1]}</Text> : null}</View>
        </View>
        {stats.map((m) => <StatRow key={m[1]} name={m[1]} value={Number(m[2])} max={20} />)}
      </View>
    );
  }
  return (
    <View style={styles.stack}>
      {lines.map((line, i) => (
        <View key={line} style={[styles.item, { borderColor }]}>
          <Text variant={i === 0 ? 'label' : 'body'}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

// Manhwa System layout for S3–S16: no duplicate title below nav header, crisp panel hierarchy, thumb-reachable action.
export function StubScreen({ navigation, route: nav, children }: Props) {
  const { color } = useTheme();
  const screen = route(nav.name);
  const step = onboardingStep(nav.name, nav.params?.page);
  const next = destination(nav.name, nav.params);
  const { state, retry } = useScreen(nav.name, nav.params);
  const nextParams = state.kind === 'ready' && state.data.riftId
    ? { ...next?.params, riftId: state.data.riftId } : next?.params;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <View style={styles.stack}>
        {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
        <SystemPanel kicker={`${screen.id} // SYSTEM`} title={step?.heading} accent={state.kind === 'ready'}>
          {step ? <Text muted>{step.body}</Text> : null}
          {state.kind === 'ready'
            ? renderLines(nav.name, state.data.lines, color.border)
            : <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />}
          {state.kind === 'ready' ? children : null}
        </SystemPanel>
      </View>
      {screen.primary && state.kind === 'ready' ? (
        <PrimaryButton label={screen.primary.label} disabled={!next}
          onPress={() => next && navigation.push(next.name, nextParams)} />
      ) : null}
      {state.kind === 'ready' ? (
        <VoiceBar route={nav.name} onPrimary={next ? () => navigation.push(next.name, nextParams) : undefined} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], padding: space[4], paddingBottom: space[6] },
  stack: { gap: space[3] },
  statusHead: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  statusMeta: { flex: 1, gap: space[1] },
  item: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2] },
});
