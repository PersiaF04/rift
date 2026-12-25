import { UUID_V4, WaitlistError, type DetailedWaitlistProvider } from "./replay.ts";
import { validateEmail } from "./state.ts";

export const WAITLIST_MAX_BODY = 2048;
/** `provider` may throw when the host config has none; `log` gets one JSON line of event, outcome and status, never the email. */
export type WaitlistDeps = { provider: () => DetailedWaitlistProvider; env: Record<string, string | undefined>; log: (line: string) => void };

const ERRORS: Record<WaitlistError["code"], [number, string]> = { invalid_input: [400, "invalid_input"], key_reused: [422, "idempotency_key_reused"], offline: [503, "unavailable"], unavailable: [503, "unavailable"] };

type Reply = { status: number; outcome: string; body: unknown; headers?: Record<string, string>; errorClass?: string };
const TOO_LARGE: Reply = { status: 413, outcome: "too_large", body: { error: "payload_too_large" } };
const invalid = (outcome: string, problems: string[]): Reply => ({ status: 400, outcome, body: { error: "invalid_input", problems } });
const UNAVAILABLE = (outcome: string): Reply => ({ status: 503, outcome, body: { error: "unavailable" } });
const NOT_JSON = Symbol("not-json");
const parseJson = (text: string): unknown => { try { return JSON.parse(text); } catch { return NOT_JSON; } };

/** Field table: the body is `{ email: string }` and nothing else; the key header is a v4 UUID. Lists every problem. */
function fieldProblems(body: unknown, key: string): { email: string; problems: string[] } {
  const problems = UUID_V4.test(key) ? [] : ["Idempotency-Key header must be a v4 UUID."];
  const isObject = body !== null && typeof body === "object" && !Array.isArray(body);
  if (!isObject) return { email: "", problems: [...problems, "Body must be a JSON object."] };
  const fields = body as Record<string, unknown>;
  for (const name of Object.keys(fields)) if (name !== "email") problems.push(`Unknown field: ${name}.`);
  const email = typeof fields.email === "string" ? fields.email : "";
  const emailError = validateEmail(email);
  return { email, problems: emailError ? [...problems, emailError] : problems };
}

function readInput(text: string, key: string): { email: string } | Reply {
  if (new TextEncoder().encode(text).length > WAITLIST_MAX_BODY) return TOO_LARGE;
  const body = parseJson(text);
  if (body === NOT_JSON) return invalid("bad_json", ["Body must be JSON."]);
  const { email, problems } = fieldProblems(body, key);
  return problems.length ? invalid("invalid_input", problems) : { email };
}

function pickProvider(pick: WaitlistDeps["provider"]): DetailedWaitlistProvider | null {
  try { return pick(); } catch { return null; }
}

function errorReply(e: unknown): Reply {
  if (e instanceof WaitlistError) {
    const [status, error] = ERRORS[e.code];
    return { status, outcome: e.code, body: { error, problems: [e.message] } };
  }
  // Class name only: the message could carry the email.
  const errorClass = typeof e === "object" && e !== null ? e.constructor?.name ?? "Object" : typeof e;
  return { status: 500, outcome: "internal", body: { error: "internal" }, errorClass };
}

async function submit(pick: WaitlistDeps["provider"], email: string, key: string): Promise<Reply> {
  const provider = pickProvider(pick);
  if (!provider) return UNAVAILABLE("no_provider");
  try {
    const { receipt, replayed } = await provider.submitDetailed({ email, idempotencyKey: key });
    const outcome = replayed ? "replayed" : receipt.alreadyJoined ? "already_joined" : "joined";
    // A retry gets the original status and body; only the header marks it as replayed.
    return { status: receipt.alreadyJoined ? 200 : 201, outcome, body: { receipt }, headers: replayed ? { "Idempotent-Replayed": "true" } : {} };
  } catch (e) {
    return errorReply(e);
  }
}

async function decide(req: Request, deps: WaitlistDeps): Promise<Reply> {
  // Replay keeps entries in memory only, so production must not accept real sign-ups with it.
  if (deps.env.VERCEL_ENV === "production" && (deps.env.RIFT_PROVIDERS ?? "replay") === "replay") return UNAVAILABLE("closed");
  const key = req.headers.get("Idempotency-Key") ?? "";
  // Cheap early reject; a missing or false header is not trusted, so readInput still checks the real bytes.
  const declared = Number(req.headers.get("Content-Length") ?? "");
  if (Number.isFinite(declared) && declared > WAITLIST_MAX_BODY) return TOO_LARGE;
  const input = readInput(await req.text(), key);
  return "email" in input ? submit(deps.provider, input.email, key) : input;
}

export async function handleWaitlistPost(req: Request, deps: WaitlistDeps): Promise<Response> {
  const { status, outcome, body, headers = {}, errorClass } = await decide(req, deps);
  deps.log(JSON.stringify({ event: "waitlist.submit", outcome, status, ...(errorClass ? { errorClass } : {}) }));
  const retry: Record<string, string> = status === 503 ? { "Retry-After": "30" } : {};
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...retry, ...headers } });
}
