import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import type { Cadence, Energy } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { questBoard, riftLine } from '../quests/board.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';
import { useScreen } from './useScreen.ts';

const cadences: readonly Cadence[] = ['daily', 'weekly'];
const energies: readonly Energy[] = ['low', 'medium', 'high'];

// S10 (E5.R5): daily and weekly boards sized to today's energy, with sample Rifts instead of a blank board.
export function HomeScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Home', nav.params?.state);
  const [cadence, setCadence] = useState<Cadence>('daily');
  const [energy, setEnergy] = useState<Energy>('medium');
  useEffect(() => navigation.addListener('focus', retry), [navigation, retry]);
  const loaded = state.kind === 'ready' || state.kind === 'empty';
  const { rifts, note } = questBoard((state.kind === 'ready' && state.data.rifts) || [], cadence, energy);
  useAnnounce(loaded ? note : undefined);
  const openTop = () => navigation.push('RiftWindow', { riftId: rifts[0].id });
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('home.kicker')} accent={loaded}>
        {loaded ? (
          <>
            <Choice label={t('board.cadence')} options={cadences} value={cadence} onChange={setCadence} />
            <Choice label={t('board.energy')} options={energies} value={energy} onChange={setEnergy} />
            {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
            {rifts.map((r, i) => (
              <ListRow key={r.id} title={riftLine(r)} subtitle={t('load.effort', { effort: r.effort, max: 3 })}
                trailingLabel={i ? undefined : t('board.top')} trailing={i ? undefined : <Text variant="caption">{t('board.top')}</Text>} />
            ))}
          </>
        ) : <StateView state={state} copy={copyFor('Home')} onAction={retry} />}
      </SystemPanel>
      {loaded ? <Button variant="secondary" label={t('route.QuestLibrary.title')} onPress={() => navigation.push('QuestLibrary')} /> : null}
      {loaded ? <PrimaryButton label={t('route.Home.primary')} onPress={openTop} /> : null}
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
      {options.map((o) => (
        <Pressable key={o} accessibilityRole="radio" accessibilityLabel={t(`board.${o}`)} aria-checked={o === value} onPress={() => onChange(o)}
          style={[styles.option, { borderColor: color.border, backgroundColor: o === value ? color.action : color.surface }]}>
          <Text variant="label" style={{ color: o === value ? color.onAction : color.text }}>{t(`board.${o}`)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  choiceLabel: { width: '100%' },
  option: { flex: 1, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: border.thin, borderRadius: radius.sm },
});
