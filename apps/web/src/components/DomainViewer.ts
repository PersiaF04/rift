"use client";
import { createElement as h, useState } from "react";
import type { ClearedRift, DomainViewModel } from "../domain/types";

export type DomainViewerProps = {
  model: DomainViewModel;
  onRetry?: () => void;
};

function renderMeter(label: string, value: number) {
  return h("div", {
    role: "progressbar",
    "aria-label": label,
    "aria-valuenow": value,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    style: { height: "var(--space-2)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden" },
  }, h("div", { style: { width: `${value}%`, height: "100%", background: "var(--action)" } }));
}

function renderClears(clears: readonly ClearedRift[]) {
  if (clears.length === 0) return h("p", { className: "muted" }, "No public Rifts cleared yet.");
  return h("ul", { role: "list", className: "stack", style: { listStyle: "none", padding: 0, margin: 0 } },
    ...clears.map((c) => h("li", { key: c.id, className: "stack", style: { gap: "var(--space-1)" } },
      h("strong", null, c.title),
      h("span", { className: "muted" }, `${c.by ? `${c.by} · ` : ""}${c.proofLabel} · Effort ${c.effort} · ${c.clearedAt}`),
    )),
  );
}

export function DomainViewer({ model, onRetry }: DomainViewerProps) {
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  if (model.kind === "banner") {
    const { banner } = model;
    const retry = () => (onRetry ? onRetry() : globalThis.location?.reload());
    return h("main", { className: "stack", "aria-busy": banner.isLoading ? "true" : undefined },
      h("h1", null, model.heading),
      h("section", { className: "panel stack", role: banner.role, "aria-live": banner.role === "alert" ? "assertive" : "polite" },
        h("h2", null, banner.title),
        h("p", { className: "muted" }, banner.body),
        banner.isLoading
          ? h("div", { className: "stack", "aria-hidden": "true" }, h("div", { className: "skeleton" }), h("div", { className: "skeleton" }))
          : null,
        banner.primaryHref && banner.primaryLabel
          ? h("div", null, h("a", { className: "btn primary", href: banner.primaryHref }, banner.primaryLabel))
          : banner.retryable && banner.primaryLabel
            ? h("div", null, h("button", { type: "button", className: "primary", onClick: retry }, banner.primaryLabel))
            : null,
      ),
    );
  }

  const handleShare = async () => {
    const origin = globalThis.location?.origin;
    const url = origin && origin !== "null" ? `${origin}${new URL(model.shareUrl).pathname}` : model.shareUrl;
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard?.writeText) { setShareStatus(`Share link: ${url}`); return; }
    try {
      await clipboard.writeText(url);
      setShareStatus(`Link copied: ${url}`);
    } catch {
      setShareStatus(`Share link: ${url}`);
    }
  };

  return h("main", { className: "stack" },
    h("header", { className: "panel stack" },
      h("p", { className: "muted", style: { margin: 0 } }, model.subheading),
      h("h1", { style: { margin: 0 } }, model.heading),
      model.subject === "player"
        ? h("p", { style: { margin: 0 } }, h("strong", null, model.rankLabel), ` · ${model.xpSummary}`)
        : h("p", { style: { margin: 0 } }, model.fairnessSummary),
      model.subject === "player" ? h("p", { className: "muted", style: { margin: 0 } }, model.echoesSummary) : null,
      h("div", { className: "row" },
        h("button", { type: "button", className: "primary", onClick: handleShare }, model.primaryLabel),
      ),
      shareStatus ? h("p", { role: "status", className: "muted", style: { margin: 0 } }, shareStatus) : null,
    ),
    model.subject === "player"
      ? h("section", { className: "panel stack", "aria-labelledby": "stats-heading" },
          h("h2", { id: "stats-heading", style: { margin: 0 } }, "Stats"),
          ...model.stats.map((s) => h("div", { key: s.key, className: "stack", style: { gap: "var(--space-1)" } },
            h("div", { className: "row", style: { justifyContent: "space-between" } },
              h("span", null, s.label),
              h("span", { className: "muted" }, `${s.value} / 100`),
            ),
            renderMeter(s.label, s.value),
          )),
        )
      : h("section", { className: "panel stack", "aria-labelledby": "rota-heading" },
          h("h2", { id: "rota-heading", style: { margin: 0 } }, "Weekly effort share"),
          ...model.members.map((m) => h("div", { key: m.name, className: "stack", style: { gap: "var(--space-1)" } },
            h("div", { className: "row", style: { justifyContent: "space-between" } },
              h("span", null, m.name),
              h("span", { className: "muted" }, `${m.effortPercent}% · ${m.clearsThisWeek} clears`),
            ),
            renderMeter(`${m.name} effort share`, m.effortPercent),
          )),
        ),
    h("section", { className: "panel stack", "aria-labelledby": "clears-heading" },
      h("h2", { id: "clears-heading", style: { margin: 0 } }, "Recent cleared Rifts"),
      renderClears(model.recentClears),
    ),
  );
}
