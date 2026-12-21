import Link from "next/link";

export default function HomePage() {
  return (
    <main className="stack">
      <header className="stack-sm">
        <h1>RIFT</h1>
        <p className="muted">Manage your RIFT account or inspect a player or household Domain in replay mode.</p>
      </header>
      <div>
        <Link href="/account" className="btn primary">
          Open account
        </Link>
      </div>
      <section className="panel stack-sm" aria-label="Sample Domains">
        <h2>Sample Domains</h2>
        <div className="stack-sm">
          <Link className="btn" href="/domain/player/persia">View player Domain (Persia)</Link>
          <Link className="btn" href="/domain/household/flat-3">View household Domain (Flat 3)</Link>
          <Link className="btn" href="/domain/player/alex-private">Preview private Domain</Link>
          <Link className="btn" href="/domain/player/missing-player">Preview not-found Domain</Link>
        </div>
      </section>
    </main>
  );
}
