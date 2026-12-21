'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DEFAULT_CONSENT, acceptAll, analyticsAllowed, declineAll, loadConsent,
  persistConsent, saveChoice, shouldShowBanner, type CookieConsent,
} from '../legal/cookies.ts';

const EVENT = 'rift:consent-changed';
const storage = () => { try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; } };

function useConsent() {
  const [mounted, setMounted] = useState(false);
  const [consent, setConsent] = useState<CookieConsent>(DEFAULT_CONSENT);
  useEffect(() => {
    const sync = () => setConsent(loadConsent(storage()));
    sync(); setMounted(true);
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const apply = (next: CookieConsent): boolean => {
    if (!persistConsent(storage(), next)) return false;
    setConsent(next); window.dispatchEvent(new Event(EVENT)); return true;
  };
  return { mounted, consent, apply };
}

const SAVE_ERR = 'Could not save cookie choice; browser storage is unavailable.';

export function CookieBanner() {
  const pathname = usePathname();
  const { mounted, consent, apply } = useConsent();
  const [error, setError] = useState('');
  if (!mounted || pathname === '/legal/cookies' || !shouldShowBanner(consent)) return null;
  const pick = (next: CookieConsent) => { if (!apply(next)) setError(SAVE_ERR); };
  return (
    <aside className="banner" role="region" aria-label="Cookie choices">
      <p className="banner-copy"><strong>Cookies on RIFT.</strong> Optional analytics cookies are off by default. Necessary cookies keep sign-in and this choice working.</p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => pick(declineAll())}>Decline optional</button>
        <button type="button" className="btn" onClick={() => pick(acceptAll())}>Accept analytics</button>
        <Link href="/legal/cookies" className="nav-link">Manage choices</Link>
      </div>
      <div className={error ? 'muted status' : undefined} role="status" aria-live="polite">{error}</div>
    </aside>
  );
}

export function CookieChoices() {
  const { consent, apply } = useConsent();
  const [analytics, setAnalytics] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => { setAnalytics(analyticsAllowed(consent)); }, [consent]);
  const commit = (next: CookieConsent) => {
    const ok = apply(next);
    setStatus(ok ? (next.analytics ? 'Saved: optional analytics enabled.' : 'Saved: optional analytics declined.') : SAVE_ERR);
  };
  return (
    <section className="card" aria-label="Update cookie choices">
      <h2>Your current choice</h2>
      <p className="muted">Necessary cookies: Always on. Optional analytics: {analyticsAllowed(consent) ? 'On' : 'Off (declined by default)'}.</p>
      <label className="toggle">
        <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
        <span>Allow optional privacy-preserving analytics cookies</span>
      </label>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => commit(saveChoice(analytics))}>Save choice</button>
        <button type="button" className="btn" onClick={() => commit(declineAll())}>Decline optional</button>
      </div>
      <p className="muted status" role="status" aria-live="polite">{status}</p>
    </section>
  );
}
