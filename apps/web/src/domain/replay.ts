import type { DomainProvider, DomainScenario, DomainViewState, HouseholdDomain, PlayerDomain } from "./types";

export const DOMAIN_SCENARIOS = new Set<DomainScenario>(["player", "household", "private", "not_found", "loading", "error", "offline"]);

const SAMPLE_PLAYER: PlayerDomain = {
  kind: "player", slug: "kieran", handle: "kieran", rank: "C", totalXp: 1840, xpToNextRank: 2160, echoesCount: 4,
  stats: { discipline: 68, focus: 54, order: 76, knowledge: 48, vitality: 41 },
  recentClears: [
    { id: "r_1", title: "Clear the desk", proofLabel: "Camera proof", effort: 1, clearedAt: "2026-12-20" },
    { id: "r_2", title: "Kitchen reset", proofLabel: "Housemate confirmed", effort: 2, clearedAt: "2026-12-19" },
    { id: "r_3", title: "System design drill", proofLabel: "Linked service", effort: 3, clearedAt: "2026-12-18" },
  ],
};

const SAMPLE_HOUSEHOLD: HouseholdDomain = {
  kind: "household", slug: "elm-street", name: "Elm Street House", memberCount: 5, fairnessPercent: 94, clearsThisWeek: 18,
  members: [
    { name: "Kieran", effortPercent: 22, clearsThisWeek: 4 }, { name: "Sam", effortPercent: 21, clearsThisWeek: 4 },
    { name: "Priya", effortPercent: 19, clearsThisWeek: 4 }, { name: "Tom", effortPercent: 19, clearsThisWeek: 3 },
    { name: "Maya", effortPercent: 19, clearsThisWeek: 3 },
  ],
  recentClears: [
    { id: "h_1", title: "Bins and recycling", proofLabel: "Housemate confirmed", effort: 2, clearedAt: "2026-12-20", by: "Sam" },
    { id: "h_2", title: "Bathroom deep clean", proofLabel: "Camera proof", effort: 3, clearedAt: "2026-12-19", by: "Priya" },
  ],
};

export function createReplayDomainProvider(scenario?: DomainScenario): DomainProvider {
  if (scenario && !DOMAIN_SCENARIOS.has(scenario)) throw new Error(`Unknown domain scenario: ${scenario}`);
  return {
    async load(slug: string): Promise<DomainViewState> {
      const resolved = scenario ?? (slug === "elm-street" ? "household" : slug === "private" ? "private" : slug === "kieran" ? "player" : "not_found");
      if (resolved === "loading") return { kind: "loading" };
      if (resolved === "private") return { kind: "private", slug };
      if (resolved === "not_found") return { kind: "not_found", slug };
      if (resolved === "error") return { kind: "error", retryable: true, message: "We couldn't load this Domain right now." };
      if (resolved === "offline") return { kind: "offline" };
      if (resolved === "household") return { kind: "ready", domain: { ...SAMPLE_HOUSEHOLD, slug: slug || SAMPLE_HOUSEHOLD.slug } };
      return { kind: "ready", domain: { ...SAMPLE_PLAYER, slug: slug || SAMPLE_PLAYER.slug } };
    },
  };
}

export function selectDomainProvider(env: Record<string, string | undefined> = {}, scenario?: DomainScenario): DomainProvider {
  const mode = env.RIFT_PROVIDERS ?? "replay";
  if (mode !== "replay") throw new Error(`Unsupported RIFT_PROVIDERS mode: ${mode}`);
  return createReplayDomainProvider(scenario);
}
