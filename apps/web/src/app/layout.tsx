import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { CookieBanner } from '../components/CookieBanner.tsx';
import { LEGAL_DOCS } from '../legal/pages.ts';
import './globals.css';

export const metadata: Metadata = {
  title: 'RIFT — Legal and Privacy',
  description: 'Terms, privacy notice, cookie choices and data inventory for RIFT.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="bar">
            <Link href="/legal/privacy" className="brand">RIFT</Link>
            <nav className="nav" aria-label="Legal pages">
              {LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}
            </nav>
          </header>
          <main>{children}</main>
          <footer className="bar" style={{ marginTop: 32, borderBottom: 0, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <span className="muted">RIFT — Optional cookies are declined by default.</span>
            <Link href="/legal/cookies" className="muted">Cookie choices</Link>
          </footer>
        </div>
        <CookieBanner />
      </body>
    </html>
  );
}
