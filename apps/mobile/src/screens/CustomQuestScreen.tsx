import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Cadence, IdempotencyKey, ProofKind, QuestKind } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { allowedProofKindsFor, validateCustomQuest, type FieldErrors } from '../quests/customQuest.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);
const efforts: readonly (1 | 2 | 3)[] = [1, 2, 3];
const cadences: readonly Cadence[] = ['daily', 'weekly'];
const kinds: readonly QuestKind[] = ['chore', 'coding', 'reading'];

// S27: Custom quest editor with inline validation and gate-allowed proof kinds (E5.R4).
export function CustomQuestScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, 'CustomQuest'>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('CustomQuest', nav.params?.state);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<QuestKind>('chore');
  const [effort, setEffort] = useState<1 | 2 | 3>(1);
  const [cadence, setCadence] = useState<Cadence>('daily');
  const [proofKind, setProofKind] = useState<ProofKind>(allowedProofKindsFor('chore')[0]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [note, setNote] = useState<string | null>(null);
  useAnnounce(errors.title ?? errors.proofKind ?? note ?? undefined);
  const [busy, setBusy] = useState(false);
  const key = useRef<IdempotencyKey | null>(null);
  const allowed = allowedProofKindsFor(kind);

  const pickKind = (next: QuestKind) => {
    setKind(next);
    const nextAllowed = allowedProofKindsFor(next);
    if (!nextAllowed.includes(proofKind)) setProofKind(nextAllowed[0]);
    key.current = null;
  };

  const save = async () => {
    const check = validateCustomQuest({ title, kind, effort, cadence, proofKind }, allowed);
    if (!check.ok) { setErrors(check.errors); return; }
    setErrors({});
    key.current ??= newKey();
    setBusy(true);
    const res = await provider.addQuest(check.value, key.current);
    setBusy(false);
    if (res.ok) { key.current = null; navigation.popTo('Home'); }
    else setNote(t('customQuest.saveFailed'));
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('CustomQuest')} onAction={retry} /> : (
        <>
          <Text variant="label">{t('customQuest.titleLabel')}</Text>
          <TextInput value={title} onChangeText={(v) => { setTitle(v); key.current = null; }}
            accessibilityLabel={t('customQuest.titleLabel')} placeholder={t('customQuest.titlePlaceholder')} placeholderTextColor={color.textMuted}
            style={[styles.input, { backgroundColor: color.surface, borderColor: color.border, color: color.text }]} />
          {errors.title ? <Text variant="caption" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{errors.title}</Text> : null}
          <View style={styles.row}>{kinds.map((k) => <Button key={k} variant="secondary" label={kind === k ? `${k} (on)` : k} onPress={() => pickKind(k)} />)}</View>
          <View style={styles.row}>{efforts.map((e) => <Button key={e} variant="secondary" label={effort === e ? `Effort ${e} (on)` : `Effort ${e}`} onPress={() => { setEffort(e); key.current = null; }} />)}</View>
          <View style={styles.row}>{cadences.map((c) => <Button key={c} variant="secondary" label={cadence === c ? `${c} (on)` : c} onPress={() => { setCadence(c); key.current = null; }} />)}</View>
          <View style={styles.row}>{allowed.map((p) => <Button key={p} variant="secondary" label={proofKind === p ? `${p} (on)` : p} onPress={() => { setProofKind(p); key.current = null; }} />)}</View>
          {errors.proofKind ? <Text variant="caption" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{errors.proofKind}</Text> : null}
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <Button label={t('route.CustomQuest.primary')} disabled={busy} onPress={save} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  input: { minHeight: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3] },
});
