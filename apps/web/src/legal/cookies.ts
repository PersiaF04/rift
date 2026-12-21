export const CONSENT_KEY = 'rift.cookie-consent.v1';

export type CookieConsent = {
  readonly decided: boolean;
  readonly necessary: true;
  readonly analytics: boolean;
  readonly updatedAt: string | null;
};
export type CookieStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
export type Clock = () => string;

const isoNow: Clock = () => new Date().toISOString();

// Optional cookies are declined by default until the player explicitly opts in.
export const DEFAULT_CONSENT: CookieConsent = Object.freeze({
  decided: false, necessary: true, analytics: false, updatedAt: null,
});

export const analyticsAllowed = (c: CookieConsent): boolean => c.analytics === true;
export const shouldShowBanner = (c: CookieConsent): boolean => !c.decided;
export const saveChoice = (analytics: boolean, now: Clock = isoNow): CookieConsent => ({
  decided: true, necessary: true, analytics: Boolean(analytics), updatedAt: now(),
});
export const declineAll = (now: Clock = isoNow): CookieConsent => saveChoice(false, now);
export const acceptAll = (now: Clock = isoNow): CookieConsent => saveChoice(true, now);
export const dismissBanner = (now: Clock = isoNow): CookieConsent => declineAll(now);

export function parseConsent(raw: string | null): CookieConsent {
  if (!raw) return DEFAULT_CONSENT;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!v || typeof v !== 'object' || typeof v.decided !== 'boolean' || typeof v.analytics !== 'boolean') return DEFAULT_CONSENT;
    return { decided: v.decided, necessary: true, analytics: v.analytics, updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null };
  } catch { return DEFAULT_CONSENT; }
}

export function loadConsent(storage: CookieStorage | null | undefined): CookieConsent {
  if (!storage) return DEFAULT_CONSENT;
  try { return parseConsent(storage.getItem(CONSENT_KEY)); } catch { return DEFAULT_CONSENT; }
}

export function persistConsent(storage: CookieStorage | null | undefined, consent: CookieConsent): boolean {
  if (!storage) return false;
  try { storage.setItem(CONSENT_KEY, JSON.stringify(consent)); return true; } catch { return false; }
}
