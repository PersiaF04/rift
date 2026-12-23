import { normalizeEmail, validateEmail, type WaitlistProvider, type WaitlistReceipt } from "./state.ts";

export type WaitlistScenario = "ok" | "already_joined" | "error" | "offline";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCENARIOS = new Set<WaitlistScenario>(["ok", "already_joined", "error", "offline"]);

export class WaitlistError extends Error {
  readonly code: "offline" | "unavailable" | "invalid_input";
  constructor(code: "offline" | "unavailable" | "invalid_input", message: string) {
    super(message);
    this.code = code;
  }
}

export function createReplayWaitlistProvider(scenario: WaitlistScenario = "ok"): WaitlistProvider {
  if (!SCENARIOS.has(scenario)) throw new Error(`Unknown waitlist scenario: ${scenario}`);
  const byKey = new Map<string, WaitlistReceipt>();
  const byEmail = new Map<string, WaitlistReceipt>();
  let nextPosition = 42;

  return {
    async submit(req) {
      if (!UUID_V4.test(req.idempotencyKey)) throw new WaitlistError("invalid_input", "Idempotency key must be a v4 UUID.");
      const emailErr = validateEmail(req.email);
      if (emailErr) throw new WaitlistError("invalid_input", emailErr);
      if (scenario === "offline") throw new WaitlistError("offline", "Reconnect to submit your waitlist entry.");
      if (scenario === "error") throw new WaitlistError("unavailable", "We couldn't reach the waitlist right now.");

      const email = normalizeEmail(req.email);
      const cached = byKey.get(req.idempotencyKey);
      if (cached && cached.email !== email) throw new WaitlistError("invalid_input", "This request was already used for another email.");
      if (cached) return cached;
      const existing = byEmail.get(email);
      if (existing) {
        const dup: WaitlistReceipt = { ...existing, alreadyJoined: true };
        byKey.set(req.idempotencyKey, dup);
        return dup;
      }

      const position = nextPosition++;
      const receipt: WaitlistReceipt = { id: `wl_${position}`, email, position, alreadyJoined: scenario === "already_joined", joinedAt: "2026-12-21T22:00:00Z" };
      byKey.set(req.idempotencyKey, receipt);
      byEmail.set(email, receipt);
      return receipt;
    },
  };
}

export function selectWaitlistProvider(env: Record<string, string | undefined> = {}, scenario: WaitlistScenario = "ok"): WaitlistProvider {
  const mode = env.RIFT_PROVIDERS ?? "replay";
  if (mode !== "replay") throw new Error(`Unsupported RIFT_PROVIDERS mode: ${mode}`);
  return createReplayWaitlistProvider(scenario);
}
