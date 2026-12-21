export type Rank = "E" | "D" | "C" | "B" | "A" | "S";
export type LedgerPanelKind = "rift.cleared" | "rank.changed" | "house.won";
export type SharedLedgerScenario = "ready" | "expired" | "loading" | "error" | "offline";

export type SharedLedgerPanel = {
  eventId: string; kind: LedgerPanelKind; headline: string; narration: string;
  impact: boolean; impactLabel: string | null; imageRef: string | null; imageAlt: string | null;
};

export type SharedLedger = {
  id: string; title: string; weekRange: string; ownerHandle: string; rank: Rank;
  keeperHeadline: string; expiresAt: string; panels: SharedLedgerPanel[];
};

export type SharedLedgerViewState =
  | { kind: "loading" }
  | { kind: "ready"; token: string; ledger: SharedLedger }
  | { kind: "expired" }
  | { kind: "error"; message: string; retryable: boolean }
  | { kind: "offline" };

export type ReportReceipt = { ok: true; reportId: string };

export interface SharedLedgerProvider {
  load(token: string, scenario?: SharedLedgerScenario): Promise<SharedLedgerViewState>;
  report(token: string, idempotencyKey: string): Promise<ReportReceipt>;
}
