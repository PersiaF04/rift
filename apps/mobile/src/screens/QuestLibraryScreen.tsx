import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, QuestKind } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { filterLibrary, questLibrary } from '../quests/library.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);
const kinds: readonly (QuestKind | 'all')[] = ['all', 'chore', 'coding', 'reading'];

// S26: Quest library across chores, coding and reading; one primary action adds the selected quest.
export function QuestLibraryScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, 'QuestLibrary'>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('QuestLibrary', nav.params?.state);
  const [kind, setKind] = useState<QuestKind | 'all'>('all');
  const [selectedId, setSelectedId] = useState(questLibrary[0].id);
  const [note, setNote] = useState<string | null>(null);
  useAnnounce(note ?? undefined);
  const [busy, setBusy] = useState(false);
  const key = useRef<IdempotencyKey | null>(null);
  const list = filterLibrary(kind);
  const selected = list.find((q) => q.id === selectedId) ?? list[0];

  const add = async () => {
    key.current ??= newKey();
    setBusy(true);
    const { id: _id, room: _room, ...quest } = selected;
    const res = await provider.addQuest(quest, key.current);
    setBusy(false);
    if (res.ok) { key.current = null; navigation.popTo('Home'); }
    else setNote(t('questLibrary.addFailed'));
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('QuestLibrary')} onAction={retry} /> : (
        <>
          <View style={styles.row}>
            {kinds.map((k) => <Button key={k} variant="secondary" label={kind === k ? `${k} (on)` : k} onPress={() => { setKind(k); key.current = null; setNote(null); }} />)}
          </View>
          {list.map((q) => (
            <Button key={q.id} variant="secondary"
              label={`${q.id === selected.id ? 'Selected: ' : ''}${q.title} (effort ${q.effort}, ${q.cadence})`}
              onPress={() => { setSelectedId(q.id); key.current = null; setNote(null); }} />
          ))}
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <Button variant="secondary" label={t('questLibrary.createCustom')} onPress={() => navigation.push('CustomQuest')} />
          <Button label={t('route.QuestLibrary.primary')} disabled={busy} onPress={add} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });
