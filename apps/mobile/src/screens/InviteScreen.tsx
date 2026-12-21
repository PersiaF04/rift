import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household } from '../api/types.ts';
import { encodeQr, inviteLink, parseInviteCode } from '../house/qr.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const CELL = 6;

// S15: scannable QR invite + cross-device deep-link or code join.
export function InviteScreen({ navigation, route }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Household>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [input, setInput] = useState(route.params?.code ?? '');
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  useAnnounce(status);

  const preview = previewState(route.params?.state) as ScreenState<Household> | undefined;
  useEffect(() => {
    if (preview) return setState(preview);
    let alive = true;
    setState({ kind: 'loading' });
    provider.getHousehold().then((r) => {
      if (!alive) return;
      if (r.ok) setState(r.value ? { kind: 'ready', data: r.value } : { kind: 'empty' });
      else setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: true });
    });
    return () => { alive = false; };
  }, [attempt, preview]);

  if (state.kind !== 'ready') {
    return <StateView state={state} copy={copyFor('Invite')} onAction={() => setAttempt((n) => n + 1)} />;
  }

  const { invite } = state.data;
  const link = inviteLink(invite.code);
  const matrix = invite.expired ? null : encodeQr(link);

  const join = async () => {
    if (busy) return;
    setBusy(true);
    const code = parseInviteCode(input || invite.code);
    const r = await provider.joinHousehold(code, newKey());
    setBusy(false);
    if (r.ok) {
      setState({ kind: 'ready', data: r.value });
      setStatus(`Joined ${r.value.name}.`);
      navigation.navigate('Household');
    } else {
      setStatus(r.error.kind === 'invalid' ? r.error.message : "That didn't save. Try again.");
    }
  };

  const rotate = async () => {
    if (busy) return;
    setBusy(true);
    const r = await provider.rotateInvite(newKey());
    setBusy(false);
    if (r.ok) { setState({ kind: 'ready', data: r.value }); setStatus(`New invite ${r.value.invite.code}.`); }
    else setStatus("That didn't save. Try again.");
  };

  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: color.ground }]}>
      <Text variant="title" accessibilityRole="header">Join the house</Text>
      {matrix ? (
        <View style={[styles.qrCard, { backgroundColor: color.surface, borderColor: color.border }]}>
          <View accessible accessibilityRole="image" accessibilityLabel={`Invite QR code for ${link}`}
            style={[styles.qrFrame, { backgroundColor: color.ground }]}>
            {matrix.map((row, r) => (
              <View key={r} style={styles.qrRow}>
                {row.map((on, c) => <View key={c} style={[styles.cell, { backgroundColor: on ? color.text : color.ground }]} />)}
              </View>
            ))}
          </View>
          <Text variant="body">{`Invite code ${invite.code}`}</Text>
          <Text variant="caption" muted>{`${link} · Expires ${invite.expiresAt.slice(0, 10)}`}</Text>
        </View>
      ) : (
        <View style={[styles.qrCard, { backgroundColor: color.surface, borderColor: color.border }]}>
          <Text variant="body">This invite has expired.</Text>
          <Button label="Create new invite" variant="secondary" disabled={busy} onPress={rotate} />
        </View>
      )}
      <TextInput value={input} onChangeText={setInput} placeholder={invite.code} placeholderTextColor={color.textMuted}
        autoCapitalize="characters" accessibilityLabel="Invite code or link"
        style={[styles.input, { color: color.text, backgroundColor: color.surface, borderColor: color.border }]} />
      {status ? <Text variant="body" accessibilityLiveRegion="polite">{status}</Text> : null}
      <Button label="Join house" disabled={busy} onPress={join} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] },
  qrCard: { padding: space[4], borderRadius: radius.sm, borderWidth: 1, gap: space[2], alignItems: 'center' },
  qrFrame: { padding: CELL * 2, borderRadius: radius.sm },
  qrRow: { flexDirection: 'row' },
  cell: { width: CELL, height: CELL },
  input: { minHeight: touchTarget, paddingHorizontal: space[4], borderWidth: 1, borderRadius: radius.sm },
});
