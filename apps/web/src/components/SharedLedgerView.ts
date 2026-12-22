"use client";
import { createElement as h, useState } from "react";
import { createReplayLedgerProvider } from "../ledger/replay.ts";
import { describeLedgerState, primaryActionFor, RANK_COLORS } from "../ledger/state.ts";
import type { SharedLedgerProvider, SharedLedgerViewState } from "../ledger/types.ts";

export type SharedLedgerViewProps = {
  token: string;
  initialState: SharedLedgerViewState;
  provider?: SharedLedgerProvider;
};

function renderNonReady(state: Exclude<SharedLedgerViewState, { kind: "ready" }>, busy: boolean, onRetry: () => void) {
  const copy = describeLedgerState(state);
  const primary = primaryActionFor(state);
  return h("article", { className: "ledger-shell stack", "aria-busy": state.kind === "loading" ? "true" : undefined },
    h("div", { className: "ledger-strip" }, "[ SYSTEM // WEEKLY LEDGER ]"),
    h("section", { className: "ledger-panel stack", role: copy.role, "aria-live": copy.role === "alert" ? "assertive" : "polite" },
      h("h1", null, copy.title),
      h("p", { className: "ledger-muted" }, copy.body),
      state.kind === "loading"
        ? h("div", { className: "stack-sm", "aria-hidden": "true" }, h("div", { className: "skeleton" }), h("div", { className: "skeleton" }))
        : null,
      state.kind === "expired"
        ? h("div", { className: "actions" }, h("a", { href: "/", className: "btn ledger-primary" }, primary))
        : copy.action
          ? h("div", { className: "actions" }, h("button", { type: "button", className: "btn ledger-primary", disabled: busy, onClick: onRetry }, primary))
          : null,
    ),
  );
}

export function SharedLedgerView({ token, initialState, provider }: SharedLedgerViewProps) {
  const [state, setState] = useState<SharedLedgerViewState>(initialState);
  const [busy, setBusy] = useState(false);
  const [reportNote, setReportNote] = useState<string | null>(null);
  const client = provider ?? createReplayLedgerProvider("ready");

  const handleRetry = async () => {
    setBusy(true);
    try { setState(await client.load(token)); } finally { setBusy(false); }
  };

  const handleReport = async () => {
    setBusy(true);
    try {
      const receipt = await client.report(token, `report-${token}`);
      setReportNote(`Report received (${receipt.reportId}). Our moderation team will review it.`);
    } finally { setBusy(false); }
  };

  if (state.kind !== "ready") return renderNonReady(state, busy, handleRetry);

  const { ledger } = state;
  const rankColor = RANK_COLORS[ledger.rank];
  return h("article", { className: "ledger-shell stack" },
    h("header", { className: "ledger-panel stack-sm" },
      h("div", { className: "row" },
        h("span", { className: "ledger-strip" }, "[ SYSTEM // WEEKLY LEDGER ]"),
        h("span", { className: "ledger-muted" }, ledger.weekRange),
      ),
      h("div", { className: "ledger-head" },
        h("span", { className: "ledger-rank", style: { borderColor: rankColor, color: rankColor }, "aria-label": `Rank ${ledger.rank}` }, ledger.rank),
        h("div", { className: "stack-sm" },
          h("h1", null, ledger.title),
          h("p", { className: "ledger-muted" }, `Rank ${ledger.rank} · ${ledger.ownerHandle}`),
        ),
      ),
      h("p", null, ledger.keeperHeadline),
    ),
    h("ol", { className: "list", "aria-label": "Weekly Ledger panels" },
      ...ledger.panels.map((p) => h("li", { key: p.eventId, className: "ledger-panel stack-sm" },
        p.impactLabel ? h("span", { className: "ledger-impact" }, p.impactLabel) : null,
        h("h2", null, p.headline),
        h("p", null, p.narration),
        p.imageRef ? h("img", { src: p.imageRef, alt: p.imageAlt ?? p.headline, className: "ledger-img" }) : null,
      )),
    ),
    h("footer", { className: "ledger-panel stack-sm" },
      h("div", { className: "actions" },
        h("a", { href: "/", className: "btn ledger-primary" }, primaryActionFor(state)),
        h("button", { type: "button", className: "btn ledger-secondary", disabled: busy || reportNote !== null, onClick: handleReport }, reportNote ? "Reported" : "Report"),
      ),
      reportNote ? h("p", { className: "ledger-muted", role: "status" }, reportNote) : null,
    ),
  );
}
