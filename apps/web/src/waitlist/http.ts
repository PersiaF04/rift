import { WaitlistError } from "./replay.ts";
import type { WaitlistProvider, WaitlistReceipt } from "./state.ts";

const TIMEOUT_MS = 10_000;
const UNAVAILABLE = "We couldn't reach the waitlist right now.";
type Body = (Partial<WaitlistReceipt> & { error?: { message?: string } }) | null;

function networkError(e: unknown): WaitlistError {
  return e instanceof Error && e.name === "TimeoutError"
    ? new WaitlistError("unavailable", UNAVAILABLE)
    : new WaitlistError("offline", "Reconnect to submit your waitlist entry.");
}

/** Browser client for `POST /api/waitlist`. */
export function createHttpWaitlistProvider(fetchImpl: typeof fetch = (...args) => fetch(...args)): WaitlistProvider {
  return {
    async submit({ email, idempotencyKey }) {
      const res = await fetchImpl("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ email }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch((e: unknown) => { throw networkError(e); });
      const body = await res.json().catch(() => null) as Body;
      if (res.ok && typeof body?.position === "number") return body as WaitlistReceipt;
      throw new WaitlistError(res.status === 400 ? "invalid_input" : "unavailable", body?.error?.message ?? UNAVAILABLE);
    },
  };
}
