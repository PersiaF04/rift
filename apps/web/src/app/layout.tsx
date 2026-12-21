import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CookieBanner } from "../components/CookieBanner.tsx";
import { LEGAL_DOCS } from "../legal/pages.ts";
import "./globals.css";

export const metadata: Metadata = {
  title: "RIFT",
  description: "View a RIFT Domain and manage your account, subscription, and data rights.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="topbar">
            <Link href="/legal/privacy" className="brand">RIFT</Link>
            <nav className="nav" aria-label="Legal pages">
              {LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}
            </nav>
          </header>
          <main>{children}</main>
          <footer className="topbar foot">
            <span className="muted">RIFT — Optional cookies are declined by default.</span>
            <Link href="/legal/cookies" className="muted nav-link">Cookie choices</Link>
          </footer>
        </div>
        <CookieBanner />
      </body>
    </html>
  );
}
