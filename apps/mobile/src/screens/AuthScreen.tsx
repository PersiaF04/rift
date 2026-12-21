import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { AuthErrorKind, AuthMode, AuthProvider, IdempotencyKey } from '../api/types.ts';
import { afterAuth, authView, signInMethods, type AuthPlatform, type AuthState } from '../auth/flow.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const newKey = createKeyFactory(randomUUID);
const authErrors: readonly AuthErrorKind[] = ['cancelled', 'network', 'account_exists', 'unavailable'];
const platform: AuthPlatform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';

const initialAuthState = (state: string | undefined): AuthState =>
  state && authErrors.includes(state as AuthErrorKind)
    ? { kind: 'error', error: { kind: state as AuthErrorKind, provider: 'passkey' } }
    : { kind: 'ready' };

// S29/S30: passkey-first sign-in and post-clear account claim (E1.R4).
export function AuthScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const mode: AuthMode = nav.name === 'AccountClaim' ? 'claim' : 'sign_in';
  const [auth, setAuth] = useState<AuthState>(() => initialAuthState(nav.params?.state));
  const [anonId, setAnonId] = useState<string | undefined>();
  const last = useRef<{ provider: AuthProvider; key: IdempotencyKey } | null>(null);
  const [preview, setPreview] = useState(() => previewState(nav.params?.state));

  useEffect(() => {
    setPreview(previewState(nav.params?.state));
    setAuth(initialAuthState(nav.params?.state));
  }, [nav.params?.state]);

  useEffect(() => {
    provider.getAccount().then((r) => { if (r.ok && r.value.anonymous) setAnonId(r.value.playerId); });
  }, []);

  const start = async (chosen: AuthProvider, retryKey?: IdempotencyKey) => {
    const key = retryKey ?? newKey();
    last.current = { provider: chosen, key };
    setAuth({ kind: 'busy', provider: chosen });
    setAuth(afterAuth(await provider.authenticate({ mode, provider: chosen, anonymousPlayerId: mode === 'claim' ? anonId : undefined }, key)));
  };

  if (preview && preview.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <StateView state={preview} copy={copyFor(nav.name)} onAction={() => setPreview(undefined)} />
      </ScrollView>
    );
  }

  const view = authView(auth, mode);
  const methods = signInMethods(platform, mode);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <Text variant="display">{mode === 'claim' ? 'Keep your progress' : 'Sign in'}</Text>
      <Text muted>
        {mode === 'claim'
          ? 'You cleared your first Rift. Save your account so your XP and rank stay with you on any phone.'
          : 'Use a passkey first, or sign in with Apple or Google.'}
      </Text>
      {view.title ? (
        <View style={[styles.notice, { backgroundColor: color.surface, borderColor: auth.kind === 'error' ? color.danger : color.border }]}>
          <View accessible accessibilityRole={auth.kind === 'error' ? 'alert' : 'text'} accessibilityLiveRegion="polite">
            <Text variant="label">{view.title}</Text>
            {view.note ? <Text variant="caption" muted>{view.note}</Text> : null}
          </View>
          {view.retry && last.current ? <Button label={view.retry} variant="secondary" onPress={() => start(last.current!.provider, last.current!.key)} /> : null}
          {view.switchToSignIn ? <Button label={view.switchToSignIn} variant="secondary" onPress={() => navigation.push('SignIn')} /> : null}
        </View>
      ) : null}
      {auth.kind === 'done' ? (
        <Button label="Continue" onPress={() => navigation.push('Home')} />
      ) : (
        <View style={styles.methods}>
          {methods.map((m) => <Button key={m.provider} label={m.label} variant={m.variant} disabled={view.busy} onPress={() => start(m.provider)} />)}
          {mode === 'claim' ? <Button label="Not now" variant="secondary" disabled={view.busy} onPress={() => navigation.push('Home')} /> : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  methods: { gap: space[3] },
  notice: { gap: space[2], padding: space[3], borderWidth: border.thin, borderRadius: radius.sm },
});
