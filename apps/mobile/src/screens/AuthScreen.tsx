import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { AuthErrorKind, AuthMode, AuthProvider, IdempotencyKey } from '../api/types.ts';
import { afterAuth, authPanelKeys, authView, signInMethods, type AuthPlatform, type AuthState, type AuthView } from '../auth/flow.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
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

  const view = authView(auth, mode);
  useAnnounce(view.title);

  if (preview && preview.kind !== 'ready') {
    return (
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        <StateView state={preview} copy={copyFor(nav.name)} onAction={() => setPreview(undefined)} />
      </ScrollView>
    );
  }

  const methods = signInMethods(platform, mode);
  const keys = authPanelKeys(mode);
  const retry = last.current ? () => start(last.current!.provider, last.current!.key) : undefined;
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t(keys.kicker)} title={t(keys.title)} accent={auth.kind === 'done'}>
        <Text muted>{t(keys.intro)}</Text>
        {view.title ? <AuthNotice view={view} error={auth.kind === 'error'} onRetry={retry} onSwitch={() => navigation.push('SignIn')} /> : null}
        {auth.kind === 'done' ? (
          <PrimaryButton label={t('auth.continue')} onPress={() => navigation.push('Home')} />
        ) : (
          <View style={styles.methods}>
            {methods.map((m) => <Button key={m.provider} label={m.label} variant={m.variant} disabled={view.busy} onPress={() => start(m.provider)} />)}
            {mode === 'claim' ? <Button label={t('auth.notNow')} variant="secondary" disabled={view.busy} onPress={() => navigation.push('Home')} /> : null}
          </View>
        )}
      </SystemPanel>
    </ScrollView>
  );
}

type NoticeProps = { view: AuthView; error: boolean; onRetry?: () => void; onSwitch: () => void };

// Progress and failures read as a strip inside the panel: danger edge and alert role for errors, action edge otherwise.
function AuthNotice({ view, error, onRetry, onSwitch }: NoticeProps) {
  const { color } = useTheme();
  return (
    <View style={[styles.notice, { borderLeftColor: error ? color.danger : color.action }]}>
      <View accessible accessibilityRole={error ? 'alert' : 'text'} accessibilityLiveRegion="polite">
        <Text variant="label">{view.title}</Text>
        {view.note ? <Text variant="caption" muted>{view.note}</Text> : null}
      </View>
      {view.retry && onRetry ? <Button label={view.retry} variant="secondary" onPress={onRetry} /> : null}
      {view.switchToSignIn ? <Button label={view.switchToSignIn} variant="secondary" onPress={onSwitch} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4] },
  methods: { gap: space[3] },
  notice: { gap: space[2], borderLeftWidth: border.thick, paddingLeft: space[3], paddingVertical: space[1] },
});
