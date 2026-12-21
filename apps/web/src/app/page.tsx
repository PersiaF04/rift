import Link from "next/link";

export default function HomePage() {
  return (
    <main className="stack">
      <h1>RIFT</h1>
      <p className="muted">Manage your RIFT account, subscription, and data.</p>
      <div>
        <Link href="/account" className="btn primary">
          Open account
        </Link>
      </div>
    </main>
  );
}
