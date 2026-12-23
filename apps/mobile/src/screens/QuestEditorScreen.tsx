import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey } from '../api/types.ts';
import { t, type StringKey } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { provider } from '../providers/index.ts';
import { choiceGroups, choose, draftFor, validateQuest, type ChoiceField, type QuestDraft } from '../quests/editor.ts';
import { border, radius, space, typeStyle } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { PrimaryButton } from '../ui/Button.tsx';
import { ChoiceGroup } from '../ui/ChoiceGroup.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';

const newKey = createKeyFactory(randomUUID);
// Every option of every group has an en.ts key (test/mobile/quest-editor-screen.test.mjs).
const optionLabel = (field: ChoiceField, option: string) => t(`questEditor.${field}.${option}` as StringKey);

// S27: write your own quest in one System window. Errors show under the field; voice and the button share one save().
export function QuestEditorScreen({ navigation }: NativeStackScreenProps<ParamList, 'QuestEditor'>) {
  const { color, textScale } = useTheme();
  const [draft, setDraft] = useState<QuestDraft>(draftFor('chore'));
  const [touched, setTouched] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef<IdempotencyKey | null>(null);
  const result = validateQuest(draft);
  const errors = result.ok ? {} : result.errors;
  const titleError = touched && errors.title ? t(`questEditor.${errors.title}`) : null;
  useAnnounce(titleError ?? note ?? undefined);

  const edit = (next: QuestDraft) => { setDraft(next); key.current = null; setNote(null); };

  const save = async () => {
    setTouched(true);
    const v = validateQuest(draft);
    if (!v.ok || busy) return;
    key.current ??= newKey();
    setBusy(true);
    const res = await provider.addQuest(v.value, key.current);
    setBusy(false);
    if (res.ok) { key.current = null; navigation.popTo('Home'); }
    else setNote(t('questEditor.saveFailed'));
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('questEditor.kicker')}>
        <Text variant="label">{t('questEditor.titleLabel')}</Text>
        <TextInput accessibilityLabel={t('questEditor.titleLabel')} value={draft.title} placeholder={t('questEditor.titleHint')} placeholderTextColor={color.textMuted}
          onChangeText={(title) => { setTouched(true); edit({ ...draft, title }); }}
          style={[styles.input, typeStyle('body', textScale), { backgroundColor: color.ground, borderColor: titleError ? color.danger : color.border, color: color.text }]} />
        {titleError ? <Text variant="caption" style={{ color: color.danger }} accessibilityLiveRegion="polite">{titleError}</Text> : null}
        {choiceGroups(draft).map((g) => (
          <View key={g.field} style={[styles.group, { borderTopColor: color.border }]}>
            <ChoiceGroup label={t(`questEditor.field.${g.field}`)} options={g.options} value={g.value}
              labelFor={(o) => optionLabel(g.field, o)} onChange={(o) => edit(choose(draft, g.field, o))} />
          </View>
        ))}
      </SystemPanel>
      {note ? <Text variant="caption" style={{ color: color.danger }} accessibilityLiveRegion="polite">{note}</Text> : null}
      <PrimaryButton label={t('route.QuestEditor.primary')} disabled={busy || !result.ok} onPress={save} />
      <VoiceBar route="QuestEditor" onPrimary={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  group: { paddingTop: space[3], borderTopWidth: border.thin },
  input: { borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], minHeight: 44 },
});
