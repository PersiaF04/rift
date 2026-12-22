import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { EnergyPattern, IdempotencyKey, Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { detectTimezone, energyPatterns, showsProfileForm, validateHandle, validateTimezone, type FieldCheck } from '../profile/profile.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget, typeStyle } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { RankAvatar } from '../ui/RankAvatar.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

const newKey = createKeyFactory(randomUUID);

export function ProfileSetupScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const [rank, setRank] = useState<Rank>('E');
  const [handle, setHandle] = useState('');
  const [timezone, setTimezone] = useState(detectTimezone);
  const [energy, setEnergy] = useState<EnergyPattern>('morning');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const key = useRef<IdempotencyKey | null>(null);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    provider.getProfile().then((r) => {
      if (!live || !r.ok || !r.value) return;
      setRank(r.value.rank); setHandle(r.value.handle); setTimezone(r.value.timezone); setEnergy(r.value.energyPattern);
    });
    return () => { live = false; };
  }, [state.kind]);

  const handleCheck = validateHandle(handle), tzCheck = validateTimezone(timezone);
  useAnnounce(note || undefined);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { key.current = null; set(v); };
  const save = async () => {
    if (!handleCheck.ok || !tzCheck.ok || saving) return;
    key.current ??= newKey();
    setSaving(true); setNote('');
    const r = await provider.saveProfile({ handle: handleCheck.value, timezone: tzCheck.value, energyPattern: energy }, key.current);
    setSaving(false);
    if (!r.ok) return setNote("That didn't save. Try again.");
    key.current = null; setNote('Profile saved.'); navigation.push('Status');
  };

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {!showsProfileForm(state) ? <StateView state={state} copy={copyFor(nav.name)} onAction={retry} /> : (
        <>
          {state.kind === 'empty' && copyFor(nav.name).empty?.body ? <Text muted>{copyFor(nav.name).empty?.body}</Text> : null}
          <View style={styles.row}>
            <RankAvatar rank={rank} />
            <Text variant="caption" muted style={styles.flex}>{t('profile.avatarNote')}</Text>
          </View>
          <Field label={t('profile.handle')} value={handle} placeholder={t('profile.handlePlaceholder')} check={handleCheck} onChange={edit(setHandle)} />
          <Field label={t('profile.timezone')} value={timezone} placeholder={t('profile.timezonePlaceholder')} check={tzCheck} onChange={edit(setTimezone)} />
          <View style={styles.field}>
            <Text variant="label">{t('profile.energy')}</Text>
            <Text variant="caption" muted>{t('profile.energyNote')}</Text>
            {energyPatterns.map((p) => {
              const picked = energy === p.id;
              return (
                <Pressable key={p.id} accessibilityRole="radio" accessibilityLabel={`${p.label}: ${p.hint}`}
                  accessibilityState={{ selected: picked }} onPress={() => edit(setEnergy)(p.id)}
                  style={[styles.chip, { backgroundColor: picked ? color.action : color.surface,
                    borderColor: picked ? color.action : color.border, borderWidth: picked ? border.thick : border.thin }]}>
                  <Text variant="label" style={{ color: picked ? color.onAction : color.text }}>{p.label}</Text>
                  <Text variant="caption" style={{ color: picked ? color.onAction : color.textMuted }}>{p.hint}</Text>
                </Pressable>
              );
            })}
          </View>
          {note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{note}</Text> : null}
          <Button label={saving ? 'Saving…' : 'Save profile'} disabled={!handleCheck.ok || !tzCheck.ok || saving} onPress={save} />
        </>
      )}
    </ScrollView>
  );
}

function Field({ label, value, placeholder, check, onChange }: { label: string; value: string; placeholder: string; check: FieldCheck; onChange: (v: string) => void }) {
  const { color, textScale } = useTheme();
  useAnnounce(!check.ok ? check.message : undefined);
  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <TextInput value={value} onChangeText={onChange} autoCapitalize="none" autoCorrect={false}
        accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={color.textMuted}
        style={[styles.input, typeStyle('body', textScale), { color: color.text, backgroundColor: color.surface, borderColor: check.ok ? color.border : color.danger }]} />
      {!check.ok ? <Text variant="caption" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{check.message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', alignItems: 'center', gap: space[4] }, flex: { flex: 1 },
  field: { gap: space[2] },
  input: { minHeight: touchTarget, borderWidth: border.thin, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2] },
  chip: { minHeight: touchTarget, minWidth: touchTarget, padding: space[3], borderRadius: radius.sm, gap: space[1] },
});
