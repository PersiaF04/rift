import type { AccountSession, AuthError, AuthMode, AuthProvider, AuthResult, Verdict } from '../api/types.ts';

export type AuthPlatform = 'ios' | 'android' | 'web';
export type AuthMethod = { provider: AuthProvider; label: string; variant: 'primary' | 'secondary'; prominence: 'primary' | 'equal' };

// Passkey is the single primary action; Apple and Google follow App Store 4.8 / HIG and Google Branding
// with official wording and equal secondary prominence.
export function signInMethods(platform: AuthPlatform, mode: AuthMode): readonly AuthMethod[] {
  const claim = mode === 'claim';
  const passkey: AuthMethod = { provider: 'passkey', label: claim ? 'Save with a passkey' : 'Continue with a passkey', variant: 'primary', prominence: 'primary' };
  const apple: AuthMethod = { provider: 'apple', label: claim ? 'Continue with Apple' : 'Sign in with Apple', variant: 'secondary', prominence: 'equal' };
  const google: AuthMethod = { provider: 'google', label: claim ? 'Continue with Google' : 'Sign in with Google', variant: 'secondary', prominence: 'equal' };
  return platform === 'android' ? [passkey, google] : [passkey, apple, google];
}

// E1.R4: anonymous play first; the claim prompt appears only after an approved clear while anonymous.
export const shouldPromptClaim = (verdict: Verdict, account: AccountSession): boolean =>
  verdict.status === 'approved' && account.anonymous;

export type AuthState =
  | { kind: 'ready' }
  | { kind: 'busy'; provider: AuthProvider }
  | { kind: 'error'; error: AuthError }
  | { kind: 'done'; session: AccountSession };

export const afterAuth = (r: AuthResult): AuthState =>
  r.ok ? { kind: 'done', session: r.value } : { kind: 'error', error: r.error };

export type AuthView = { title?: string; note?: string; busy?: boolean; retry?: string; switchToSignIn?: string };

const waiting: Record<AuthProvider, string> = { passkey: 'Waiting for passkey', apple: 'Waiting for Apple', google: 'Waiting for Google' };

export function authView(state: AuthState, mode: AuthMode): AuthView {
  if (state.kind === 'ready') return {};
  if (state.kind === 'busy') return { title: waiting[state.provider], note: 'Finish the prompt on your device.', busy: true };
  if (state.kind === 'done') return mode === 'claim'
    ? { title: 'Account saved', note: 'Your progress is linked and backed up.' }
    : { title: 'Signed in', note: 'Your Rifts and rank are ready.' };
  switch (state.error.kind) {
    case 'cancelled': return { title: 'Sign-in cancelled', note: "Nothing was lost. Pick a method when you're ready." };
    case 'network': return { title: 'Connection problem', note: "Couldn't reach RIFT. Your progress is still on this phone.", retry: 'Try again' };
    case 'account_exists': return mode === 'claim'
      ? { title: 'Account already exists', note: "That login already has a RIFT account. Sign in to switch to it, or pick another method to keep this phone's progress.", switchToSignIn: 'Sign in instead' }
      : { title: 'Account already exists', note: 'Sign in with that method instead.' };
    case 'unavailable': return { title: "That didn't work", note: 'Nothing was lost. Try again in a moment.', retry: 'Try again' };
  }
}

// i18n keys for the auth panel chrome: claim asks to save what was earned, sign-in welcomes a returning player.
export function authPanelKeys(mode: AuthMode) {
  return mode === 'claim'
    ? { kicker: 'auth.claimKicker', title: 'auth.claimTitle', intro: 'auth.claimIntro' } as const
    : { kicker: 'auth.signInKicker', title: 'auth.signInTitle', intro: 'auth.signInIntro' } as const;
}
