import { selectWaitlistProvider, WaitlistError } from "./replay.ts";
import type { WaitlistProvider } from "./state.ts";

type Env = Record<string, string | undefined>;
export type WaitlistHandlerDeps = { env?: Env; provider?: WaitlistProvider; log?: (line: string) => void };

const MAX_BODY_CHARS = 2_048;
const UNAVAILABLE = "We couldn't reach the waitlist right now.";

// Replay storage is in-memory and not shared across serverless instances,
// so production sign-ups stay closed until a durable provider exists.
export const isWaitlistClosed = (env: Env): boolean => env.VERCEL_ENV === "production";

async function readEmail(request: Request): Promise<string> {
  const raw = await request.text();
  let body: unknown = null;
  if (raw.length <= MAX_BODY_CHARS) {
    try { body = JSON.parse(raw); } catch { /* rejected below */ }
  }
  const email = (body as { email?: unknown } | null)?.email;
  if (typeof email !== "string") throw new WaitlistError("invalid_input", "Send a JSON body with an email address.");
  return email;
}

export function createWaitlistHandler({ env = process.env, provider, log = console.log }: WaitlistHandlerDeps = {}) {
  let store = provider;
  // Log lines carry the outcome only: never the email, key or raw error.
  const reply = (status: number, outcome: string, body: unknown): Response => {
    log(JSON.stringify({ event: "waitlist.submit", outcome, status }));
    return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(status === 503 ? { "Retry-After": "60" } : {}) } });
  };
  const fail = (status: number, code: string, message: string) => reply(status, code, { error: { code, message } });

  return async function POST(request: Request): Promise<Response> {
    if (isWaitlistClosed(env)) return fail(503, "waitlist_closed", "Sign-ups open soon. Check back shortly.");
    try {
      const email = await readEmail(request);
      store ??= selectWaitlistProvider(env);
      const receipt = await store.submit({ email, idempotencyKey: request.headers.get("idempotency-key") ?? "" });
      return receipt.alreadyJoined ? reply(200, "already_joined", receipt) : reply(201, "joined", receipt);
    } catch (e) {
      if (!(e instanceof WaitlistError)) return fail(503, "unavailable", UNAVAILABLE);
      return fail(e.code === "invalid_input" ? 400 : 503, e.code, e.message);
    }
  };
}
