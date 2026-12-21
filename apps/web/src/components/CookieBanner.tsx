'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import {
  DEFAULT_CONSENT, acceptAll, analyticsAllowed, declineAll, loadConsent,
  persistConsent, saveChoice, shouldShowBanner, type CookieConsent,
} from '../legal/cookies.ts';

const EVENT = 'rift:consent-changed';
const storage = () => (typeof window === 'undefined' ? null : window.localStorage);

function useConsent() {
  const [mounted, setMounted] = useState(false);
  const [consent, setConsent] = useState<CookieConsent>(DEFAULT_CONSENT);
  useEffect(() => {
    const sync = () => setConsent(loadConsent(storage()));
    sync(); setMounted(true);
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const apply = (next: CookieConsent) => {
    persistConsent(storage(), next);
    setConsent(next);
    window.dispatchEvent(new Event(EVENT));
  };
  return { mounted, consent, apply };
}

export function CookieBanner() {
  const { mounted, consent, apply } = useConsent();
  if (!mounted || !shouldShowBanner(consent)) return null;
  return (
    <aside className="banner" role="region" aria-label="Cookie choices">
      <p style={{ margin: 0 }}>
        <strong>Cookies on RIFT.</strong> Optional analytics cookies are off by default. Necessary cookies keep sign-in and this choice working.
      </p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => apply(declineAll())}>Decline optional</button>
        <button type="button" className="btn" onClick={() => apply(acceptAll())}>Accept analytics</button>
        <Link href="/legal/cookies" className="nav-link">Manage choices</Link>
      </div>
    </aside>
  );
}

export function CookieChoices() {
  const { consent, apply } = useConsent();
  const [analytics, setAnalytics] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => { setAnalytics(analyticsAllowed(consent)); }, [consent]);
  const onSave = () => {
    const next = saveChoice(analytics);
    apply(next);
    setSaved(next.analytics ? 'Saved: optional analytics enabled.' : 'Saved: optional analytics declined.');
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
        <button type="button" className="btn btn-primary" onClick={onSave}>Save choice</button>
        <button type="button" className="btn" onClick={() => { apply(declineAll()); setSaved('Saved: optional analytics declined.'); }}>Decline optional</button>
      </div>
      <p className="muted" role="status" aria-live="polite" style={{ marginTop: 8 }}>{saved}</p>
    </section>
  );
}
