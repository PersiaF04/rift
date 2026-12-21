export type Rank = "E" | "D" | "C" | "B" | "A" | "S";
export type Stat = "discipline" | "focus" | "order" | "knowledge" | "vitality";
export type DomainKind = "player" | "household";
export type DomainScenario = "ready" | "loading" | "error" | "offline";

export type RecentClear = { id: string; title: string; clearedAt: string; xpAwarded: number };

export type PlayerDomain = {
  kind: "player"; slug: string; displayName: string; rank: Rank;
  totalXp: number; xpToNextRank: number; stats: Record<Stat, number>;
  recentClears: RecentClear[]; asOf: string;
};

export type HouseholdMemberProgress = {
  id: string; name: string; rank: Rank; weekEffort: number; clearsThisWeek: number;
};

export type HouseholdDomain = {
  kind: "household"; slug: string; name: string; weekLabel: string; fairnessNote: string;
  members: HouseholdMemberProgress[]; recentClears: RecentClear[]; asOf: string;
};

export type DomainProfile = PlayerDomain | HouseholdDomain;

export type DomainViewState =
  | { kind: "loading"; targetKind: DomainKind; slug: string }
  | { kind: "ready"; profile: DomainProfile }
  | { kind: "private"; targetKind: DomainKind; slug: string; ownerLabel?: string }
  | { kind: "not_found"; targetKind: DomainKind; slug: string }
  | { kind: "error"; message: string; retryable: boolean }
  | { kind: "offline" };

export interface DomainProvider {
  load(kind: DomainKind, slug: string, scenario?: DomainScenario): Promise<DomainViewState>;
}
