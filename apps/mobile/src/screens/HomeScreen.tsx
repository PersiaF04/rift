import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Cadence, Energy, Rift } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, route } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { boardRifts, formatRiftLine } from '../quests/board.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const energies: readonly Energy[] = ['low', 'steady', 'high'];
const cadences: readonly Cadence[] = ['daily', 'weekly'];

// S10: energy-aware daily and weekly quest board; falls back to sample Rifts instead of an empty board.
export function HomeScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, 'Home'>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Home', nav.params?.state);
  const [rifts, setRifts] = useState<Rift[]>([]);
  const [energy, setEnergy] = useState<Energy>('steady');
  const [cadence, setCadence] = useState<Cadence>('daily');
  useEffect(() => { provider.getQuestBoard().then((r) => r.ok && setRifts(r.value.rifts)); }, [state.kind]);
  useEffect(() => navigation.addListener('focus', () => {
    retry();
    provider.getQuestBoard().then((r) => r.ok && setRifts(r.value.rifts));
  }), [navigation, retry]);

  const showBoard = state.kind === 'ready' || state.kind === 'empty';
  const { items, usingSamples } = boardRifts(state.kind === 'empty' ? [] : rifts, { cadence, energy });
  const top = items[0];
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="title">{route('Home').title}</Text>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('Home')} onAction={retry} /> : null}
      {showBoard ? (
        <>
          <View style={styles.row}>
            {cadences.map((c) => <Button key={c} variant="secondary" label={cadence === c ? `${c} (on)` : c} onPress={() => setCadence(c)} />)}
          </View>
          <View style={styles.row}>
            {energies.map((e) => <Button key={e} variant="secondary" label={energy === e ? `${e} energy (on)` : `${e} energy`} onPress={() => setEnergy(e)} />)}
          </View>
          {usingSamples ? <Text variant="caption" muted>Sample Rifts for this energy level</Text> : null}
          {items.map((r) => <Text key={r.id}>{formatRiftLine(r)}</Text>)}
          <Button variant="secondary" label="Quest library" onPress={() => navigation.push('QuestLibrary')} />
          <Button label="Open the top Rift" disabled={!top} onPress={() => top && navigation.push('RiftWindow', { riftId: top.id })} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });
