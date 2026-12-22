import type { ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { destination, opener, type ParamList } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, type ColorRole } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { RankMark } from '../ui/RankMark.tsx';
import { StatRow } from '../ui/StatRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';
import type { Loaded } from './load.ts';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName> & { children?: ReactNode };
type ColorMap = Record<ColorRole, string>;

function HomeContent({ items, color }: { items: NonNullable<Loaded['home']>; color: ColorMap }) {
  return (
    <View style={styles.stack}>
      {items.map((item) => item.isTop ? (
        <View key={item.id} accessible accessibilityLabel={`${item.title}, ${item.xpLabel}, top Rift`} style={[styles.accentBlock, { borderLeftColor: color.action }]}>
          <Text variant="caption" style={{ color: color.action }}>{item.sample ? 'TOP RIFT · SAMPLE' : 'TOP RIFT'}</Text>
          <View style={styles.row}><Text variant="title" style={styles.flex}>{item.title}</Text><Text variant="label" style={[styles.num, { color: color.action }]}>{item.xpLabel}</Text></View>
        </View>
      ) : (
        <View key={item.id} accessible accessibilityLabel={`${item.title}, ${item.xpLabel}`} style={[styles.row, styles.divider, { borderTopColor: color.border }]}>
          <Text variant="body" style={styles.flex}>{item.title}</Text><Text variant="caption" muted style={styles.num}>{item.xpLabel}</Text>
        </View>
      ))}
    </View>
  );
}

function HouseholdContent({ h, color }: { h: NonNullable<Loaded['household']>; color: ColorMap }) {
  return (
    <View style={styles.stack}>
      <View style={styles.section}>
        <Text variant="caption" muted>{t('stub.household')}</Text>
        <View style={styles.row}><Text variant="title" style={styles.flex}>{h.name}</Text><Text variant="caption" muted style={styles.num}>{`${h.memberCount} members`}</Text></View>
      </View>
      <View style={[styles.section, styles.divider, { borderTopColor: color.border }]}><Text variant="caption" muted>{t('stub.roster')}</Text><Text variant="body">{h.roster}</Text></View>
      {h.conflict ? (
        <View accessible accessibilityRole="alert" style={[styles.accentBlock, { borderLeftColor: color.danger }]}>
          <Text variant="caption" style={{ color: color.danger }}>{t('stub.rotaConflict')}</Text><Text variant="label">{h.conflict}</Text>
        </View>
      ) : null}
    </View>
  );
}

function renderContent(name: RouteName, data: Loaded, color: ColorMap) {
  if (name === 'Home' && data.home?.length) return <HomeContent items={data.home} color={color} />;
  if (name === 'Household' && data.household) return <HouseholdContent h={data.household} color={color} />;
  const { lines } = data;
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
        <View key={line} style={[styles.item, { borderColor: color.border }]}>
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
  const { state, retry } = useScreen(nav.name, nav.params?.state, nav.params);
  const nextParams = state.kind === 'ready' && state.data.riftId
    ? { ...next?.params, riftId: state.data.riftId } : next?.params;
  const pushNext = next ? () => opener(navigation).push(next.name, nextParams) : undefined;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <View style={styles.stack}>
        {step ? <Text variant="caption" muted accessibilityLabel={step.label}>{step.label}</Text> : null}
        <SystemPanel kicker={`${screen.id} // SYSTEM`} title={step?.heading} accent={state.kind === 'ready'}>
          {step ? <Text muted>{step.body}</Text> : null}
          {state.kind === 'ready'
            ? <>{renderContent(nav.name, state.data, color)}{children}</>
            : <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />}
        </SystemPanel>
      </View>
      {state.kind === 'ready' ? (
        <>
          {screen.primary ? <PrimaryButton label={screen.primary.label} disabled={!pushNext} onPress={() => pushNext?.()} /> : null}
          <VoiceBar route={nav.name} onPrimary={pushNext} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space[4], padding: space[4], paddingBottom: space[6] },
  stack: { gap: space[3] },
  section: { gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' },
  flex: { flexShrink: 1 },
  num: { fontVariant: ['tabular-nums'] },
  divider: { borderTopWidth: border.thin, paddingTop: space[3] },
  accentBlock: { borderLeftWidth: border.thick, paddingLeft: space[3], gap: space[1] },
  statusHead: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  statusMeta: { flex: 1, gap: space[1] },
  item: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2] },
});
