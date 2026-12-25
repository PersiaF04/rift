import { test } from "node:test";
import assert from "node:assert/strict";
import { handleWaitlistPost, WAITLIST_MAX_BODY } from "../../apps/web/src/waitlist/handler.ts";
import { createReplayWaitlistProvider } from "../../apps/web/src/waitlist/replay.ts";
import { POST } from "../../apps/web/src/app/api/waitlist/route.ts";

const [K1, K2] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const EMAIL = "Secret.Hunter@rift.example";
const post = (body, key = K1) => new Request("https://rift.game/api/waitlist", {
  method: "POST", headers: key ? { "Idempotency-Key": key } : {}, body: typeof body === "string" ? body : JSON.stringify(body),
});
const assertNoEmailLogged = (lines) => {
  assert.doesNotMatch(lines.join("\n"), /hunter|rift\.example|other/i);
  for (const line of lines) {
    const entry = JSON.parse(line);
    const expectedKeys = entry.outcome === "internal" ? ["event", "outcome", "status", "errorClass"] : ["event", "outcome", "status"];
    assert.deepEqual(Object.keys(entry), expectedKeys);
  }
};

function harness({ scenario = "ok", env = {}, provider = createReplayWaitlistProvider(scenario), selectFails = false } = {}) {
  const h = { lines: [], calls: 0 };
  const deps = { env, log: (line) => h.lines.push(line), provider: () => { h.calls++; if (selectFails) throw new Error("Unsupported RIFT_PROVIDERS mode: live"); return provider; } };
  h.send = async (req) => {
    const res = await handleWaitlistPost(req, deps);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assertNoEmailLogged(h.lines);
    return { status: res.status, json: await res.json(), replayed: res.headers.get("idempotent-replayed"), retryAfter: res.headers.get("retry-after") };
  };
  return h;
}

test("waitlist route: join 201, retries replay the exact reply, duplicate 200, key reuse 422", async () => {
  const h = harness();
  const steps = [[EMAIL, K1, 201, null], [EMAIL, K1, 201, "true"], [EMAIL.toUpperCase(), K2, 200, null], [EMAIL, K2, 200, "true"]];
  const replies = [];
  for (const [email, key] of steps) replies.push(await h.send(post({ email }, key)));
  assert.deepEqual(replies.map((r) => [r.status, r.replayed]), steps.map((step) => step.slice(2)));
  const [first, retry, dup, dupRetry] = replies.map((r) => r.json);
  assert.deepEqual([retry, dupRetry, first.receipt.email, dup.receipt.alreadyJoined], [first, dup, "secret.hunter@rift.example", true]);
  assert.deepEqual(await h.send(post({ email: "other@rift.example" })), { status: 422, json: { error: "idempotency_key_reused", problems: ["This idempotency key was already used for a different email."] }, replayed: null, retryAfter: null });
});

test("waitlist route: 400 lists every problem, 413 for big bodies, provider never called", async () => {
  const h = harness();
  const keyProblem = "Idempotency-Key header must be a v4 UUID.";
  for (const [req, problems] of [
    [post("{not json"), ["Body must be JSON."]],
    [post({ email: "nope" }, null), [keyProblem, "Enter a valid email address."]],
    [post({ email: EMAIL }, "not-a-uuid"), [keyProblem]],
    [post({ email: EMAIL, name: "x" }), ["Unknown field: name."]],
    [post([EMAIL]), ["Body must be a JSON object."]],
    [post({}), ["Enter an email address to join the waitlist."]],
  ]) assert.deepEqual(await h.send(req), { status: 400, json: { error: "invalid_input", problems }, replayed: null, retryAfter: null });
  assert.equal((await h.send(post({ email: EMAIL, pad: "x".repeat(WAITLIST_MAX_BODY) }))).status, 413);
  assert.equal(h.calls, 0);
  const declared = post({ email: EMAIL });
  declared.headers.set("Content-Length", String(WAITLIST_MAX_BODY + 1));
  assert.equal((await h.send(declared)).status, 413);
  assert.equal(declared.bodyUsed, false);
  assert.equal(h.calls, 0);
});

test("waitlist route: 503 + Retry-After for offline, error, no provider and production replay; bare 500 otherwise", async () => {
  const prod = [{ VERCEL_ENV: "production" }, { VERCEL_ENV: "production", RIFT_PROVIDERS: "replay" }].map((env) => harness({ env }));
  for (const h of [harness({ scenario: "offline" }), harness({ scenario: "error" }), harness({ selectFails: true }), ...prod]) {
    const r = await h.send(post({ email: EMAIL }));
    assert.deepEqual([r.status, r.json.error, r.retryAfter], [503, "unavailable", "30"]);
  }
  assert.deepEqual(prod.map((h) => h.calls), [0, 0]);
  const h = harness({ provider: { submitDetailed: async () => { throw new Error(`db failed for ${EMAIL}`); } } });
  const crash = await h.send(post({ email: EMAIL }));
  assert.deepEqual([crash.status, crash.json], [500, { error: "internal" }]);
  assert.equal(JSON.parse(h.lines[0]).errorClass, "Error");
  const odd = harness({ provider: { submitDetailed: async () => { throw "boom"; } } });
  await odd.send(post({ email: EMAIL }));
  assert.equal(JSON.parse(odd.lines[0]).errorClass, "string");
});

test("real POST export works offline in replay mode and answers 503 under RIFT_PROVIDERS=live", async (t) => {
  const info = t.mock.method(console, "info", () => {});
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  process.env = { ...saved, RIFT_PROVIDERS: "live", VERCEL_ENV: "preview" };
  assert.equal((await POST(post({ email: EMAIL }))).status, 503);
  process.env.RIFT_PROVIDERS = "replay";
  assert.equal((await POST(post({ email: EMAIL }))).status, 201);
  assertNoEmailLogged(info.mock.calls.map((c) => c.arguments.join(" ")));
});
