import type { DomainBanner, DomainStatRow, DomainViewModel, DomainViewState, StatName } from "./types";

const STAT_ORDER: readonly StatName[] = ["discipline", "focus", "order", "knowledge", "vitality"];
export const STAT_LABELS: Record<StatName, string> = {
  discipline: "Discipline", focus: "Focus", order: "Order", knowledge: "Knowledge", vitality: "Vitality",
};

export function buildShareUrl(slug: string, baseUrl = "https://rift.example"): string {
  return `${baseUrl.replace(/\/$/, "")}/domain/${encodeURIComponent(slug.trim() || "domain")}`;
}

export function primaryActionFor(state: DomainViewState): string {
  if (state.kind === "ready") return "Share";
  if (state.kind === "private" || state.kind === "not_found") return "Back to RIFT";
  if (state.kind === "error") return state.retryable ? "Try again" : "Back to RIFT";
  return state.kind === "offline" ? "Try again" : "Loading";
}

export function describeDomainState(state: Exclude<DomainViewState, { kind: "ready" }>): DomainBanner {
  switch (state.kind) {
    case "loading":
      return { role: "status", title: "Loading Domain", body: "Fetching public progress and recent Rifts.", isLoading: true };
    case "private":
      return { role: "status", title: "This Domain is private", body: "This player or household keeps their progress private. Ask them for a direct invite if you share a house.", primaryLabel: "Back to RIFT", primaryHref: "/" };
    case "not_found":
      return { role: "alert", title: "Domain not found", body: "No player or household Domain exists at this link. Check the handle or ask for a fresh link.", primaryLabel: "Back to RIFT", primaryHref: "/" };
    case "error":
      return { role: "alert", title: "Domain unavailable", body: state.message, primaryLabel: state.retryable ? "Try again" : "Back to RIFT", primaryHref: state.retryable ? undefined : "/", retryable: state.retryable };
    case "offline":
      return { role: "alert", title: "You're offline", body: "Reconnect to view this Domain.", primaryLabel: "Try again", retryable: true };
  }
}

export function buildDomainViewModel(state: DomainViewState, baseUrl?: string): DomainViewModel {
  if (state.kind !== "ready") return { kind: "banner", heading: "Domain", banner: describeDomainState(state) };
  const { domain } = state;
  const shareUrl = buildShareUrl(domain.slug, baseUrl);
  if (domain.kind === "player") {
    const stats: DomainStatRow[] = STAT_ORDER.map((key) => ({
      key, label: STAT_LABELS[key], value: Math.max(0, Math.min(100, Math.round(domain.stats[key] ?? 0))),
    }));
    const xpSummary = domain.xpToNextRank === 0
      ? `${domain.totalXp.toLocaleString("en-GB")} XP · Rank S cap reached`
      : `${domain.totalXp.toLocaleString("en-GB")} XP · ${domain.xpToNextRank.toLocaleString("en-GB")} XP to next rank`;
    return {
      kind: "ready", subject: "player", heading: `@${domain.handle}`, subheading: "Player Domain",
      rankLabel: `Rank ${domain.rank}`, xpSummary, shareUrl, primaryLabel: "Share", stats,
      recentClears: domain.recentClears, echoesSummary: `${domain.echoesCount} ${domain.echoesCount === 1 ? "Echo" : "Echoes"} earned`,
    };
  }
  return {
    kind: "ready", subject: "household", heading: domain.name,
    subheading: `Household Domain · ${domain.memberCount} housemates`,
    fairnessSummary: `${domain.clearsThisWeek} Rifts cleared this week · ${domain.fairnessPercent}% fair by effort`,
    shareUrl, primaryLabel: "Share", members: domain.members, recentClears: domain.recentClears,
  };
}
