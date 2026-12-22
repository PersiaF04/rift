import type { Rank, SharedLedgerViewState } from "./types.ts";

export type LedgerStateCopy = { role: "status" | "alert"; title: string; body: string; action?: string };

export const W4_SECURITY_HEADERS = {
  "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer",
} as const;
export const RANK_COLORS: Record<Rank, string> = {
  E: "#9ba8b4", D: "#5ce1a6", C: "#38e8ff", B: "#9ba6ff", A: "#ffa347", S: "#ffd452",
};
export const buildLedgerOgUrl = (token: string): string => `/ledger/${encodeURIComponent(token)}/og`;

export function httpStatusFor(state: SharedLedgerViewState): 200 | 410 | 503 {
  return state.kind === "expired" ? 410 : state.kind === "error" || state.kind === "offline" ? 503 : 200;
}

export function primaryActionFor(state: SharedLedgerViewState): string {
  switch (state.kind) {
    case "ready": case "expired": return "Get RIFT";
    case "loading": return "Loading";
    case "error": return state.retryable ? "Try again" : "Get RIFT";
    case "offline": return "Try again";
  }
}

export function describeLedgerState(state: Exclude<SharedLedgerViewState, { kind: "ready" }>): LedgerStateCopy {
  switch (state.kind) {
    case "loading":
      return { role: "status", title: "Loading weekly Ledger", body: "Fetching the Keeper's record for this share link." };
    case "expired":
      return {
        role: "alert", title: "This Ledger link has expired", action: "Get RIFT",
        body: "Shared Ledger links expire automatically or can be revoked at any time. Ask the sender for a fresh link.",
      };
    case "error":
      return { role: "alert", title: "Ledger unavailable", body: state.message, action: state.retryable ? "Try again" : "Get RIFT" };
    case "offline":
      return { role: "alert", title: "You are offline", body: "Reconnect to open this shared weekly Ledger.", action: "Try again" };
  }
}

export function buildLedgerMetadata(state: SharedLedgerViewState) {
  const robots = { index: false, follow: false };
  if (state.kind !== "ready") {
    return { title: "Shared Ledger unavailable | RIFT", description: "This shared RIFT Ledger link is no longer active.", robots };
  }
  const { ledger, token } = state;
  return {
    title: `${ledger.title} | RIFT Ledger`,
    description: `${ledger.weekRange} — ${ledger.keeperHeadline}`,
    robots,
    openGraph: {
      title: ledger.title,
      description: `${ledger.weekRange} — ${ledger.keeperHeadline}`,
      images: [{ url: buildLedgerOgUrl(token), width: 1200, height: 630, alt: `${ledger.title} (${ledger.weekRange}, Rank ${ledger.rank})` }],
    },
  };
}
