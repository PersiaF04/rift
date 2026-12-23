import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import type { Cadence, Energy } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { questBoard } from '../quests/board.ts';
import { savedBoardStatus } from '../quests/boardCache.ts';
import type { ScreenState } from '../states/screenState.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';
import { type Loaded } from './load.ts';
import { useScreen } from './useScreen.ts';

const cachedNote = (state: ScreenState<Loaded>) =>
  state.kind === 'ready' && state.data.cached && state.data.savedAt ? savedBoardStatus(state.data.savedAt) : undefined;
const announceText = (loaded: boolean, cached?: string, note?: string) => (loaded ? cached ?? note : undefined);

function CachedBanner({ status }: { status?: string }) {
  const { color } = useTheme();
  if (!status) return null;
  return (
    <View accessible accessibilityRole="text" accessibilityLiveRegion="polite"
      style={[styles.cachedBanner, { borderColor: color.border, backgroundColor: color.ground }]}>
      <Text variant="caption">{status}</Text>
    </View>
  );
}

const cadences: readonly Cadence[] = ['daily', 'weekly'];
const energies: readonly Energy[] = ['low', 'medium', 'high'];
const quickLinks: readonly { route: 'Status' | 'Household' | 'Ledger' | 'Settings'; key: 'home.navStatus' | 'home.navHouse' | 'home.navLedger' | 'home.navSettings' }[] = [
  { route: 'Status', key: 'home.navStatus' },
  { route: 'Household', key: 'home.navHouse' },
  { route: 'Ledger', key: 'home.navLedger' },
  { route: 'Settings', key: 'home.navSettings' },
];

// S10 (E5.R5): daily and weekly boards sized to today's energy, with sample Rifts instead of a blank board.
export function HomeScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Home', nav.params);
  const [cadence, setCadence] = useState<Cadence>('daily');
  const [energy, setEnergy] = useState<Energy>('medium');
  useEffect(() => navigation.addListener('focus', retry), [navigation, retry]);
  const loaded = state.kind === 'ready' || state.kind === 'empty';
  const cachedStatus = cachedNote(state);
  const { rifts, note } = questBoard((state.kind === 'ready' && state.data.rifts) || [], cadence, energy);
  useAnnounce(announceText(loaded, cachedStatus, note));
  const openRift = (id: string) => navigation.push('RiftWindow', { riftId: id, ...(nav.params?.noCamera ? { noCamera: true } : {}) });
  const openTop = () => openRift(rifts[0].id);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('home.kicker')} accent={loaded}>
        {loaded ? (
          <>
            <CachedBanner status={cachedStatus} />
            <Choice label={t('board.cadence')} options={cadences} value={cadence} onChange={setCadence} />
            <Choice label={t('board.energy')} options={energies} value={energy} onChange={setEnergy} />
            {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
            {rifts.map((r, i) => {
              const xp = t('board.xp', { xp: r.xpPreview });
              const effort = t('load.effort', { effort: r.effort, max: 3 });
              return (
                <ListRow
                  key={r.id}
                  title={r.title}
                  subtitle={r.sample ? `${effort} · ${t('board.sampleTag')}` : effort}
                  trailingLabel={i === 0 ? `${xp}, ${t('board.top')}` : xp}
                  hint={t('board.openHint')}
                  onPress={() => openRift(r.id)}
                  trailing={
                    <View style={styles.trail}>
                      <Text variant="label" style={[styles.xp, { color: color.action }]}>{xp}</Text>
                      {i === 0 ? <Text variant="caption" muted>{t('board.top')}</Text> : null}
                    </View>
                  }
                />
              );
            })}
          </>
        ) : <StateView state={state} copy={copyFor('Home')} onAction={retry} />}
      </SystemPanel>
      {loaded ? <Button variant="secondary" label={t('route.QuestLibrary.title')} onPress={() => navigation.push('QuestLibrary')} /> : null}
      {loaded ? <PrimaryButton label={t('route.Home.primary')} onPress={openTop} /> : null}
      <View accessibilityLabel={t('home.navLabel')} style={styles.navRow}>
        {quickLinks.map((item) => (
          <Pressable
            key={item.route}
            accessibilityRole="button"
            accessibilityLabel={t(item.key)}
            onPress={() => opener(navigation).push(item.route)}
            style={({ pressed }) => [styles.navBtn, { borderColor: color.border, backgroundColor: color.surface, opacity: pressed ? 0.8 : 1 }]}
          >
            <Text variant="label">{t(item.key)}</Text>
          </Pressable>
        ))}
      </View>
      {loaded ? <VoiceBar route="Home" onPrimary={openTop} /> : null}
    </ScrollView>
  );
}

type ChoiceProps<T> = { label: string; options: readonly T[]; value: T; onChange: (next: T) => void };
function Choice<T extends Cadence | Energy>({ label, options, value, onChange }: ChoiceProps<T>) {
  const { color } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choice}>
      <Text variant="caption" muted style={styles.choiceLabel}>{label}</Text>
      {options.map((o) => {
        const active = o === value;
        return (
          <Pressable key={o} accessibilityRole="radio" accessibilityLabel={t(`board.${o}`)} aria-checked={active} onPress={() => onChange(o)}
            style={[styles.option, { borderColor: active ? color.action : color.border, borderWidth: active ? border.thick : border.thin, backgroundColor: active ? color.ground : color.surface }]}>
            <Text variant="label" style={{ color: active ? color.action : color.text }}>{t(`board.${o}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  cachedBanner: { borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1], alignSelf: 'flex-start' },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  choiceLabel: { width: '100%' },
  option: { flex: 1, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  trail: { alignItems: 'flex-end', gap: 2 },
  xp: { fontVariant: ['tabular-nums'] },
  navRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  navBtn: { flex: 1, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[2] },
});
