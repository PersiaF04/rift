import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { Household, IdempotencyKey } from '../api/types.ts';
import { inviteView, joinOutcome, rotateOutcome, type InviteQr } from '../house/inviteView.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { colors, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const CELL = 6;

function QrCard({ qr, busy, onRotate, card }: { qr: InviteQr; busy: boolean; onRotate: () => void; card: object[] }) {
  if (qr.expired) return (
    <View style={card}>
      <Text variant="body">{t('invite.expired')}</Text>
      <Button label={t('invite.createNew')} variant="secondary" disabled={busy} onPress={onRotate} />
    </View>
  );
  return (
    <View style={card}>
      {qr.matrix ? (
        <View accessible accessibilityRole="image" accessibilityLabel={`Invite QR code for ${qr.link}`}
          style={[styles.qrFrame, { backgroundColor: colors.light.surface }]}>
          {qr.matrix.map((row, r) => (
            <View key={r} style={styles.qrRow}>
              {row.map((on, c) => <View key={c} style={[styles.cell, { backgroundColor: on ? colors.light.text : colors.light.surface }]} />)}
            </View>
          ))}
        </View>
      ) : null}
      <Text variant="body">{`Invite code ${qr.code}`}</Text>
      <Text variant="caption" muted>{`${qr.link} · Expires ${qr.expiresAt.slice(0, 10)}`}</Text>
    </View>
  );
}

// S15: scannable QR invite + cross-device deep-link or code join.
export function InviteScreen({ navigation, route }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Household>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [input, setInput] = useState(route.params?.code ?? '');
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  const joinKey = useRef<IdempotencyKey | null>(null);
  const rotateKey = useRef<IdempotencyKey | null>(null);
  useAnnounce(status);

  useEffect(() => {
    if (route.params?.code !== undefined) { setInput(route.params.code); joinKey.current = null; }
  }, [route.params?.code]);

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

  const view = inviteView(state, input);
  if (view.kind === 'state') {
    return <StateView state={view.state} copy={copyFor('Invite')} onAction={() => setAttempt((n) => n + 1)} />;
  }

  const run = async (fn: () => unknown) => {
    if (busy) return;
    setBusy(true); setStatus(undefined);
    try { await fn(); } finally { setBusy(false); }
  };
  const join = () => run(async () => {
    const out = joinOutcome(await provider.joinHousehold(view.code, (joinKey.current ??= newKey())));
    if (out.clearKey) joinKey.current = null;
    if (out.state) setState(out.state);
    setStatus(out.status);
    if (out.navigate) navigation.navigate('Household');
  });
  const rotate = () => run(async () => {
    const out = rotateOutcome(await provider.rotateInvite((rotateKey.current ??= newKey())));
    if (out.clearKey) rotateKey.current = null;
    if (out.state) setState(out.state);
    setStatus(out.status);
  });

  const card = [styles.qrCard, { backgroundColor: color.surface, borderColor: color.border }];
  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: color.ground }]}>
      <Text variant="title" accessibilityRole="header">{t('invite.heading')}</Text>
      {view.qr ? <QrCard qr={view.qr} busy={busy} onRotate={rotate} card={card} /> : <Text variant="body" muted>{t('invite.enterHint')}</Text>}
      <TextInput value={input} onChangeText={(v) => { setInput(v); joinKey.current = null; }} placeholder={view.qr?.code ?? 'FLAT3-7Q2K'}
        placeholderTextColor={color.textMuted} autoCapitalize="characters" accessibilityLabel={t('invite.inputLabel')}
        style={[styles.input, { color: color.text, backgroundColor: color.surface, borderColor: color.border }]} />
      {status ? <Text variant="body" accessibilityLiveRegion="polite">{status}</Text> : null}
      <Button label={t('invite.join')} disabled={busy} onPress={join} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, padding: space[6], gap: space[4] },
  qrCard: { padding: space[4], borderRadius: radius.sm, borderWidth: 1, gap: space[2], alignItems: 'center' },
  qrFrame: { padding: CELL * 4, borderRadius: radius.sm },
  qrRow: { flexDirection: 'row' },
  cell: { width: CELL, height: CELL },
  input: { minHeight: touchTarget, paddingHorizontal: space[4], borderWidth: 1, borderRadius: radius.sm },
});
