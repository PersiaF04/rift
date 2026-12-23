import type { SharedLedgerScenario } from "./types.ts";

const SCENARIOS = new Set<SharedLedgerScenario>(["ready", "expired", "loading", "error", "offline"]);

/** The ?state= preview hook only exists under the replay provider; real links never honour it. */
export const pickScenario = (raw?: string, env: Record<string, string | undefined> = process.env): SharedLedgerScenario =>
  (env.RIFT_PROVIDERS ?? "replay").toLowerCase() === "replay" && raw && SCENARIOS.has(raw as SharedLedgerScenario)
    ? (raw as SharedLedgerScenario)
    : "ready";

/** W4 returns a real 410 for expired, revoked and unknown links (ledger-privacy.md §4). */
export const isGone = (state: { kind: string }): boolean => state.kind === "expired";
