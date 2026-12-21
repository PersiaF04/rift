import type { DomainKind, DomainProfile, DomainProvider, DomainScenario, DomainViewState } from "./types.ts";

const RECORDED_DOMAINS: Record<string, DomainProfile> = {
  "player:persia": {
    kind: "player", slug: "persia", displayName: "Persia", rank: "D", totalXp: 780, xpToNextRank: 720,
    stats: { discipline: 6, focus: 5, order: 7, knowledge: 4, vitality: 5 },
    recentClears: [
      { id: "clr-1", title: "Clear the desk", clearedAt: "2026-12-05T09:15:00Z", xpAwarded: 40 },
      { id: "clr-2", title: "Empty the sink", clearedAt: "2026-12-05T12:30:00Z", xpAwarded: 60 },
      { id: "clr-3", title: "Two LeetCode mediums", clearedAt: "2026-12-05T18:10:00Z", xpAwarded: 80 },
    ],
    asOf: "2026-12-05T18:15:00Z",
  },
  "household:flat-3": {
    kind: "household", slug: "flat-3", name: "Flat 3", weekLabel: "Week of 1 Dec",
    fairnessNote: "Effort balanced within 1 point across four housemates.",
    members: [
      { id: "m-persia", name: "Persia", rank: "D", weekEffort: 5, clearsThisWeek: 3 },
      { id: "m-sam", name: "Sam", rank: "D", weekEffort: 5, clearsThisWeek: 3 },
      { id: "m-ali", name: "Ali", rank: "E", weekEffort: 4, clearsThisWeek: 2 },
      { id: "m-jo", name: "Jo", rank: "E", weekEffort: 4, clearsThisWeek: 2 },
    ],
    recentClears: [
      { id: "hclr-1", title: "Floors (Ali)", clearedAt: "2026-12-05T10:00:00Z", xpAwarded: 60 },
      { id: "hclr-2", title: "Dishes (Sam, confirmed by Jo)", clearedAt: "2026-12-05T14:20:00Z", xpAwarded: 40 },
    ],
    asOf: "2026-12-05T18:15:00Z",
  },
};

const PRIVATE_DOMAINS: Record<string, string> = { "player:alex-private": "Alex", "household:north-wing": "North Wing" };

export function createReplayDomainProvider(defaultScenario: DomainScenario = "ready"): DomainProvider {
  return {
    async load(kind: DomainKind, rawSlug: string, scenario: DomainScenario = defaultScenario): Promise<DomainViewState> {
      const slug = rawSlug.trim().toLowerCase();
      if (scenario === "loading") return { kind: "loading", targetKind: kind, slug };
      if (scenario === "offline") return { kind: "offline" };
      if (scenario === "error") {
        return { kind: "error", message: "The Keeper could not reach this Domain right now. Try again shortly.", retryable: true };
      }
      const key = `${kind}:${slug}`;
      const ownerLabel = Object.hasOwn(PRIVATE_DOMAINS, key) ? PRIVATE_DOMAINS[key] : undefined;
      if (ownerLabel !== undefined) return { kind: "private", targetKind: kind, slug, ownerLabel };
      const profile = Object.hasOwn(RECORDED_DOMAINS, key) ? RECORDED_DOMAINS[key] : undefined;
      if (profile) return { kind: "ready", profile };
      return { kind: "not_found", targetKind: kind, slug };
    },
  };
}

export function selectDomainProvider(env: Record<string, string | undefined> = process.env): DomainProvider {
  const mode = (env.RIFT_PROVIDERS ?? "replay").toLowerCase();
  if (mode === "replay") return createReplayDomainProvider();
  throw new Error(`Unsupported RIFT_PROVIDERS mode for Domain viewer: ${mode}`);
}
