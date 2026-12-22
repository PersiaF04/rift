import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, QuestKind } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { provider } from '../providers/index.ts';
import { draftFor, proofKindsFor, validateQuest, withKind, type QuestDraft } from '../quests/editor.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { VoiceBar } from '../voice/VoiceBar.tsx';

const newKey = createKeyFactory(randomUUID);
const kinds: readonly QuestKind[] = ['chore', 'coding', 'reading'];

// S27: write your own quest. Errors show under the field; voice and the button share one save().
export function QuestEditorScreen({ navigation }: NativeStackScreenProps<ParamList, 'QuestEditor'>) {
  const { color } = useTheme();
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

  const choice = (label: string, on: boolean, next: () => void) =>
    <Button key={label} variant="secondary" label={on ? `${label} (on)` : label} onPress={next} />;

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="label">{t('questEditor.titleLabel')}</Text>
      <TextInput accessibilityLabel={t('questEditor.titleLabel')} value={draft.title} placeholderTextColor={color.textMuted}
        onChangeText={(title) => { setTouched(true); edit({ ...draft, title }); }}
        style={[styles.input, { backgroundColor: color.surface, borderColor: color.border, color: color.text }]} />
      {titleError ? <Text variant="caption" accessibilityLiveRegion="polite">{titleError}</Text> : null}
      <View style={styles.row}>{kinds.map((k) => choice(k, draft.kind === k, () => edit(withKind(draft, k))))}</View>
      <View style={styles.row}>{([1, 2, 3] as const).map((e) => choice(`effort ${e}`, draft.effort === e, () => edit({ ...draft, effort: e })))}</View>
      <View style={styles.row}>{(['daily', 'weekly'] as const).map((c) => choice(c, draft.cadence === c, () => edit({ ...draft, cadence: c })))}</View>
      <View style={styles.row}>{proofKindsFor(draft.kind).map((p) => choice(p, draft.proofKind === p, () => edit({ ...draft, proofKind: p })))}</View>
      {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
      <Button label={t('route.QuestEditor.primary')} disabled={busy || !result.ok} onPress={save} />
      <VoiceBar route="QuestEditor" onPrimary={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  input: { borderWidth: 1, borderRadius: 8, padding: space[3], minHeight: 44 },
});
