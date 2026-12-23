import type { SharedLedgerScenario } from "./types.ts";

const SCENARIOS = new Set<SharedLedgerScenario>(["ready", "expired", "loading", "error", "offline"]);

/** One source for the provider-mode default, shared with selectLedgerProvider. */
export const isReplayMode = (env: Record<string, string | undefined> = process.env): boolean =>
  (env.RIFT_PROVIDERS ?? "replay").toLowerCase() === "replay";

/**
 * The ?state= preview hook only exists under the replay provider; real links never honour it.
 * The proxy ignores it, so `/ledger/x?state=expired` is a 200 preview of the expired view (replay only).
 */
export const pickScenario = (raw?: string, env: Record<string, string | undefined> = process.env): SharedLedgerScenario =>
  isReplayMode(env) && raw && SCENARIOS.has(raw as SharedLedgerScenario)
    ? (raw as SharedLedgerScenario)
    : "ready";

