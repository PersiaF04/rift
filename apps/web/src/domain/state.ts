import type { DomainKind, DomainViewState, Stat } from "./types.ts";

export type StateCopy = { role: "status" | "alert"; title: string; body: string; action?: string };

export const STAT_ORDER: readonly Stat[] = ["discipline", "focus", "order", "knowledge", "vitality"];
export const isDomainKind = (value: string): value is DomainKind => value === "player" || value === "household";

export function progressPercent(totalXp: number, xpToNextRank: number): number {
  if (xpToNextRank <= 0) return 100;
  const span = Math.max(1, totalXp + xpToNextRank);
  return Math.max(0, Math.min(100, Math.round((totalXp / span) * 100)));
}

export function buildShareUrl(origin: string, kind: DomainKind, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/domain/${kind}/${encodeURIComponent(slug)}`;
}

export function primaryActionFor(state: DomainViewState): string {
  switch (state.kind) {
    case "ready": return "Share";
    case "private": case "not_found": return "Back to RIFT";
    case "loading": return "Loading";
    case "error": return state.retryable ? "Try again" : "Back to RIFT";
    case "offline": return "Try again";
  }
}

export function describeDomainState(state: Exclude<DomainViewState, { kind: "ready" }>): StateCopy {
  switch (state.kind) {
    case "loading":
      return { role: "status", title: "Loading Domain", body: `Fetching ${state.targetKind} progress for ${state.slug}.` };
    case "private":
      return {
        role: "status", title: "This Domain is private", action: "Back to RIFT",
        body: state.ownerLabel
          ? `${state.ownerLabel} has set this ${state.targetKind} Domain to private. Only people they share with can view it.`
          : `This ${state.targetKind} Domain is set to private. Only invited members can view its progress.`,
      };
    case "not_found":
      return {
        role: "alert", title: "Domain not found", action: "Back to RIFT",
        body: `No ${state.targetKind} Domain exists at "${state.slug}". Check the link or ask the owner for a fresh one.`,
      };
    case "error":
      return { role: "alert", title: "Domain unavailable", body: state.message, action: state.retryable ? "Try again" : "Back to RIFT" };
    case "offline":
      return { role: "alert", title: "You are offline", body: "Reconnect to load this Domain's latest rank, stats, and cleared Rifts.", action: "Try again" };
  }
}
