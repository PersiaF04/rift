import { normalizeEmail, validateEmail, type WaitlistProvider, type WaitlistReceipt, type WaitlistRequest } from "./state.ts";

export type WaitlistScenario = "ok" | "already_joined" | "error" | "offline";
export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCENARIOS = new Set<WaitlistScenario>(["ok", "already_joined", "error", "offline"]);

export type WaitlistErrorCode = "offline" | "unavailable" | "invalid_input" | "key_reused";
export type WaitlistResult = { receipt: WaitlistReceipt; replayed: boolean }; // replayed: key seen before, original receipt
export interface DetailedWaitlistProvider extends WaitlistProvider { submitDetailed(req: WaitlistRequest): Promise<WaitlistResult>; }

export class WaitlistError extends Error {
  readonly code: WaitlistErrorCode;
  constructor(code: WaitlistErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function createReplayWaitlistProvider(scenario: WaitlistScenario = "ok"): DetailedWaitlistProvider {
  if (!SCENARIOS.has(scenario)) throw new Error(`Unknown waitlist scenario: ${scenario}`);
  const byKey = new Map<string, { email: string; receipt: WaitlistReceipt }>();
  const byEmail = new Map<string, WaitlistReceipt>();
  let nextPosition = 42;

  const provider: DetailedWaitlistProvider = {
    submit: async (req) => (await provider.submitDetailed(req)).receipt,
    async submitDetailed(req) {
      if (!UUID_V4.test(req.idempotencyKey)) throw new WaitlistError("invalid_input", "Idempotency key must be a v4 UUID.");
      const emailErr = validateEmail(req.email);
      if (emailErr) throw new WaitlistError("invalid_input", emailErr);
      if (scenario === "offline") throw new WaitlistError("offline", "Reconnect to submit your waitlist entry.");
      if (scenario === "error") throw new WaitlistError("unavailable", "We couldn't reach the waitlist right now.");

      const email = normalizeEmail(req.email);
      const cached = byKey.get(req.idempotencyKey);
      if (cached) {
        if (cached.email !== email) throw new WaitlistError("key_reused", "This idempotency key was already used for a different email.");
        return { receipt: cached.receipt, replayed: true };
      }
      const existing = byEmail.get(email);
      if (existing) {
        const dup: WaitlistReceipt = { ...existing, alreadyJoined: true };
        byKey.set(req.idempotencyKey, { email, receipt: dup });
        return { receipt: dup, replayed: false };
      }

      const position = nextPosition++;
      const receipt: WaitlistReceipt = { id: `wl_${position}`, email, position, alreadyJoined: scenario === "already_joined", joinedAt: "2026-12-21T22:00:00Z" };
      byKey.set(req.idempotencyKey, { email, receipt });
      byEmail.set(email, receipt);
      return { receipt, replayed: false };
    },
  };
  return provider;
}

export function selectWaitlistProvider(env: Record<string, string | undefined> = {}, scenario: WaitlistScenario = "ok"): DetailedWaitlistProvider {
  const mode = env.RIFT_PROVIDERS ?? "replay";
  if (mode !== "replay") throw new Error(`Unsupported RIFT_PROVIDERS mode: ${mode}`);
  return createReplayWaitlistProvider(scenario);
}
