export type Rank = "E" | "D" | "C" | "B" | "A" | "S";
export type StatName = "discipline" | "focus" | "order" | "knowledge" | "vitality";
export type ProofKindLabel = "Camera proof" | "Housemate confirmed" | "Linked service" | "Recall check";

export type ClearedRift = { id: string; title: string; proofLabel: ProofKindLabel; effort: 1 | 2 | 3; clearedAt: string; by?: string };
export type HouseholdMemberShare = { name: string; effortPercent: number; clearsThisWeek: number };

export type PlayerDomain = {
  kind: "player"; slug: string; handle: string; rank: Rank; totalXp: number; xpToNextRank: number;
  echoesCount: number; stats: Record<StatName, number>; recentClears: readonly ClearedRift[];
};

export type HouseholdDomain = {
  kind: "household"; slug: string; name: string; memberCount: number; fairnessPercent: number;
  clearsThisWeek: number; members: readonly HouseholdMemberShare[]; recentClears: readonly ClearedRift[];
};

export type DomainSubject = PlayerDomain | HouseholdDomain;
export type DomainScenario = "player" | "household" | "private" | "not_found" | "loading" | "error" | "offline";

export type DomainViewState =
  | { kind: "ready"; domain: DomainSubject }
  | { kind: "private"; slug: string }
  | { kind: "not_found"; slug: string }
  | { kind: "loading" }
  | { kind: "error"; retryable: boolean; message: string }
  | { kind: "offline" };

export type DomainProvider = { load(slug: string): Promise<DomainViewState> };
export type DomainStatRow = { key: StatName; label: string; value: number };
export type DomainBanner = { role: "status" | "alert"; title: string; body: string; primaryLabel?: string; primaryHref?: string; retryable?: boolean; isLoading?: boolean };

export type DomainViewModel =
  | { kind: "ready"; subject: "player"; heading: string; subheading: string; rankLabel: string; xpSummary: string; shareUrl: string; primaryLabel: string; stats: readonly DomainStatRow[]; recentClears: readonly ClearedRift[]; echoesSummary: string }
  | { kind: "ready"; subject: "household"; heading: string; subheading: string; fairnessSummary: string; shareUrl: string; primaryLabel: string; members: readonly HouseholdMemberShare[]; recentClears: readonly ClearedRift[] }
  | { kind: "banner"; heading: string; banner: DomainBanner };
