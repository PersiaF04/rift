import type { ReportReceipt, SharedLedger, SharedLedgerProvider, SharedLedgerScenario, SharedLedgerViewState } from "./types.ts";

const RECORDED_LEDGERS: Record<string, SharedLedger> = {
  "week-2026-w49-solo": {
    id: "ldg-2026-w49-persia", title: "Persia's Weekly Ledger", weekRange: "1–7 Dec 2026",
    ownerHandle: "@persia", rank: "D", keeperHeadline: "Four Rifts sealed. Rank D secured without a missed day.",
    expiresAt: "2026-12-14T20:00:00Z",
    panels: [
      { eventId: "ev-1", kind: "rift.cleared", headline: "Clear the desk", narration: "Rift sealed: Clear the desk. +40 XP recorded.", impact: true, impactLabel: "RIFT SEALED!", imageRef: null, imageAlt: null },
      { eventId: "ev-2", kind: "rank.changed", headline: "Ascension to Rank D", narration: "Rank E to D. The Keeper logs your ascent.", impact: true, impactLabel: "RANK UP!", imageRef: null, imageAlt: null },
      { eventId: "ev-3", kind: "rift.cleared", headline: "Two LeetCode mediums", narration: "Rift sealed: Two LeetCode mediums. +80 XP recorded.", impact: false, impactLabel: null, imageRef: null, imageAlt: null },
    ],
  },
  "week-2026-w49-house": {
    id: "ldg-2026-w49-flat3", title: "Flat 3 Weekly Ledger", weekRange: "1–7 Dec 2026",
    ownerHandle: "Flat 3", rank: "C", keeperHeadline: "Rota balanced within 1 effort point across opted-in housemates.",
    expiresAt: "2026-12-14T20:00:00Z",
    panels: [
      { eventId: "hev-1", kind: "house.won", headline: "Fair rota week cleared", narration: "Flat 3: Effort balanced within 1 point.", impact: true, impactLabel: "HOUSE VICTORY!", imageRef: null, imageAlt: null },
    ],
  },
};

export function createReplayLedgerProvider(defaultScenario: SharedLedgerScenario = "ready"): SharedLedgerProvider {
  const reports = new Map<string, ReportReceipt>();
  return {
    async load(rawToken: string, scenario: SharedLedgerScenario = defaultScenario): Promise<SharedLedgerViewState> {
      const token = rawToken.trim();
      if (scenario === "loading") return { kind: "loading" };
      if (scenario === "offline") return { kind: "offline" };
      if (scenario === "error") return { kind: "error", message: "The Keeper could not load this Ledger right now. Try again shortly.", retryable: true };
      if (scenario === "expired") return { kind: "expired" };
      const ledger = Object.hasOwn(RECORDED_LEDGERS, token) ? RECORDED_LEDGERS[token] : undefined;
      return ledger ? { kind: "ready", token, ledger } : { kind: "expired" };
    },
    async report(token: string, idempotencyKey: string): Promise<ReportReceipt> {
      const key = `${token}:${idempotencyKey}`;
      const existing = reports.get(key);
      if (existing) return existing;
      const receipt: ReportReceipt = { ok: true, reportId: `rep-${reports.size + 1}` };
      reports.set(key, receipt);
      return receipt;
    },
  };
}

export function selectLedgerProvider(env: Record<string, string | undefined> = process.env): SharedLedgerProvider {
  const mode = (env.RIFT_PROVIDERS ?? "replay").toLowerCase();
  if (mode === "replay") return createReplayLedgerProvider();
  throw new Error(`Unsupported RIFT_PROVIDERS mode for shared Ledger: ${mode}`);
}
