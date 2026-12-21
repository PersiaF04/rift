import Link from "next/link";
import { describeDomainState, primaryActionFor } from "../domain/state.ts";
import type { DomainViewState } from "../domain/types.ts";

export function DomainStateView({ state, retryHref = "/" }: { state: Exclude<DomainViewState, { kind: "ready" }>; retryHref?: string }) {
  const copy = describeDomainState(state);
  const action = primaryActionFor(state);
  const isRetry = action === "Try again";

  if (state.kind === "loading") {
    return (
      <main className="stack" aria-busy="true">
        <section className="panel stack-sm" role="status" aria-live="polite">
          <h1>{copy.title}</h1>
          <p className="muted">{copy.body}</p>
          <div className="skeleton" style={{ width: "60%" }} aria-hidden="true" />
          <div className="skeleton" style={{ width: "100%" }} aria-hidden="true" />
          <div className="skeleton" style={{ width: "80%" }} aria-hidden="true" />
        </section>
      </main>
    );
  }

  return (
    <main className="stack">
      <section className="panel stack" role={copy.role}>
        <div className="stack-sm">
          <h1>{copy.title}</h1>
          <p className="muted">{copy.body}</p>
        </div>
        <Link className="btn primary" href={isRetry ? retryHref : "/"}>{action}</Link>
      </section>
    </main>
  );
}
