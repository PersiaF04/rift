import Link from "next/link";

export default function NotFound() {
  return (
    <main className="stack">
      <section className="panel stack" role="alert">
        <div className="stack-sm">
          <h1>Domain not found</h1>
          <p className="muted">No Domain exists at this link. Check the address or ask the owner for a fresh one.</p>
        </div>
        <Link className="btn primary" href="/">Back to RIFT</Link>
      </section>
    </main>
  );
}
