import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { filterLibrary, libraryFilterIds, libraryFilterLabel, questDetail, questLibrary, type LibraryFilter } from '../quests/library.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ActionFooter, ActionScroll } from '../ui/ActionScroll.tsx';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { ChoiceGroup } from '../ui/ChoiceGroup.tsx';
import { choiceSpec } from '../ui/primitives.ts';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);

// S26: Quest library across chores, coding and reading; one primary action adds the selected quest.
export function QuestLibraryScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, 'QuestLibrary'>) {
  const { scheme } = useTheme();
  const { state, retry } = useScreen('QuestLibrary', nav.params?.state);
  const [kind, setKind] = useState<LibraryFilter>('all');
  const [selectedId, setSelectedId] = useState(questLibrary[0].id);
  const [note, setNote] = useState<string | null>(null);
  useAnnounce(note ?? undefined);
  const [busy, setBusy] = useState(false);
  const key = useRef<IdempotencyKey | null>(null);
  const list = filterLibrary(kind);
  const selected = list.find((q) => q.id === selectedId) ?? list[0];
  const pick = (apply: () => void) => { apply(); key.current = null; setNote(null); };

  const add = async () => {
    key.current ??= newKey();
    setBusy(true);
    const { id: _id, room: _room, ...quest } = selected;
    const res = await provider.addQuest(quest, key.current);
    setBusy(false);
    if (res.ok) { key.current = null; navigation.popTo('Home'); }
    else setNote(t('questLibrary.addFailed'));
  };

  const ready = state.kind === 'ready';
  return (
    <ActionScroll>
      <SystemPanel kicker={t('questLibrary.kicker')} accent={ready}>
        {!ready ? <StateView state={state} copy={copyFor('QuestLibrary')} onAction={retry} /> : (
          <>
            <Text muted>{t('questLibrary.intro')}</Text>
            <ChoiceGroup label={t('questLibrary.filter')} options={libraryFilterIds} value={kind}
              labelFor={(id) => libraryFilterLabel[id]} onChange={(id) => pick(() => setKind(id))} />
            {list.map((q) => {
              const on = q.id === selected.id, spec = choiceSpec(on, scheme), detail = questDetail(q);
              return (
                <Pressable key={q.id} accessibilityRole="radio" accessibilityLabel={`${q.title}. ${detail}`}
                  accessibilityState={{ selected: on }} onPress={() => pick(() => setSelectedId(q.id))} style={[styles.quest, spec.box]}>
                  <View style={[styles.marker, spec.marker]} />
                  <View style={styles.copy}>
                    <Text variant="label">{q.title}</Text>
                    <Text variant="caption" muted>{detail}</Text>
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </SystemPanel>
      {ready ? (
        <ActionFooter>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <PrimaryButton label={t('route.QuestLibrary.primary')} hint={selected.title} disabled={busy} onPress={add} />
          <Button variant="link" label={t('questEditor.writeOwn')} onPress={() => navigation.push('QuestEditor')} />
        </ActionFooter>
      ) : null}
    </ActionScroll>
  );
}

const styles = StyleSheet.create({
  quest: { minHeight: touchTarget, minWidth: touchTarget, flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.sm },
  marker: { width: space[3], height: space[3], borderWidth: border.thin, borderRadius: radius.none },
  copy: { flex: 1, gap: space[1] },
});
