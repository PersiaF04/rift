import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHttpProvider, createMemoryTokenStore, parseApiBaseUrl } from "../../apps/mobile/src/providers/http/HttpProvider.ts";

/** A session that already exists, so a test sees only the call it makes. */
const signedIn = () => { const tokens = createMemoryTokenStore(); tokens.set("tok-1"); return tokens; };

test("parseApiBaseUrl normalizes trailing slashes and rejects missing or non-http URLs", () => {
  assert.equal(parseApiBaseUrl("https://api.staging.rift.example///"), "https://api.staging.rift.example");
  assert.equal(parseApiBaseUrl(" http://localhost:3000/ "), "http://localhost:3000");
  assert.throws(() => parseApiBaseUrl(undefined), /EXPO_PUBLIC_API_URL/);
  assert.throws(() => parseApiBaseUrl("not-a-url"), /Invalid EXPO_PUBLIC_API_URL/);
  assert.throws(() => parseApiBaseUrl("ftp://example.com"), /protocol/);
});

test("createHttpProvider sends JSON requests, Idempotency-Key and traceparent headers", async () => {
  const calls = [];
  const tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
  const http = createHttpProvider({ baseUrl: "https://api.staging.rift.example/", traceparent: () => tp, tokens: signedIn(), fetch: async (url, init) => (calls.push({ url, init }), new Response(JSON.stringify({ proofId: "p-1", status: "pending_verification" }), { status: 200 })) });
  const key = randomUUID();
  assert.deepEqual(await http.submitProof({ riftId: "rift-desk", kind: "camera" }, key), { ok: true, value: { proofId: "p-1", status: "pending_verification" } });
  assert.equal(calls[0].url, "https://api.staging.rift.example/v1/proofs");
  assert.equal(calls[0].init.headers["idempotency-key"], key);
  assert.equal(calls[0].init.headers.traceparent, tp);
  assert.equal(calls[0].init.headers.authorization, "Bearer tok-1");
});

test("createHttpProvider maps HTTP errors, bad JSON and network failures to ApiError", async () => {
  const respond = (status, body = {}, headers = {}) =>
    createHttpProvider({ baseUrl: "https://api.staging.rift.example", tokens: signedIn(), fetch: async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }) });
  assert.deepEqual(await respond(404).getRift("missing"), { ok: false, error: { kind: "not_found" } });
  assert.deepEqual(await respond(429, {}, { "retry-after": "15" }).getQuestBoard(), { ok: false, error: { kind: "rate_limited", retryAfterSeconds: 15 } });
  assert.deepEqual(await respond(400, { message: "bad nonce" }).getStatus(), { ok: false, error: { kind: "invalid", message: "bad nonce" } });
  const taken = { error: { code: "handle_taken", message: "another player has that handle" } };
  assert.deepEqual(await respond(409, taken).getStatus(), { ok: false, error: { kind: "invalid", message: "another player has that handle", code: "handle_taken" } }, "the API's error envelope");
  assert.deepEqual(await respond(422, { error: { code: "invalid_profile" } }, {}).getStatus(), { ok: false, error: { kind: "invalid", message: "", code: "invalid_profile" } });
  assert.deepEqual(await respond(400, { error: "bad" }).getStatus(), { ok: false, error: { kind: "invalid", message: "bad" } });
  assert.deepEqual(await respond(503).getStatus(), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(await respond(200, "<html>proxy</html>").getStatus(), { ok: false, error: { kind: "unavailable" } });
  const offline = createHttpProvider({ baseUrl: "https://api.staging.rift.example", tokens: signedIn(), fetch: async () => { throw new TypeError("down"); } });
  assert.deepEqual(await offline.getStatus(), { ok: false, error: { kind: "offline" } });
});

const API = "https://api.staging.rift.example";
/** A fake API: `/v1/auth/anonymous` answers with `anon()` and counts; every other path echoes its auth header. */
function fakeApi(anon = () => new Response(JSON.stringify({ playerId: "p-1", status: "anonymous", token: "tok-new" }), { status: 201 })) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ path: url.slice(API.length), headers: init.headers });
    if (url.endsWith("/v1/auth/anonymous")) return anon();
    return new Response(JSON.stringify({ auth: init.headers.authorization ?? null }), { status: 200 });
  };
  return { calls, fetch, mints: () => calls.filter((c) => c.path === "/v1/auth/anonymous") };
}

test("the first call mints one anonymous session, stores its token and sends it as a bearer on every call", async () => {
  const api = fakeApi();
  const tokens = createMemoryTokenStore();
  let n = 0;
  const http = createHttpProvider({ baseUrl: API, fetch: api.fetch, tokens, newKey: () => `key-${++n}` });
  const [a, b] = await Promise.all([http.getStatus(), http.getQuestBoard()]);
  assert.deepEqual([a, b], [{ ok: true, value: { auth: "Bearer tok-new" } }, { ok: true, value: { auth: "Bearer tok-new" } }]);
  assert.deepEqual((await http.getLedger()).value, { auth: "Bearer tok-new" });
  assert.equal(api.mints().length, 1, "concurrent first calls share one anonymous player");
  assert.equal(api.mints()[0].headers["idempotency-key"], "key-1");
  assert.equal(api.mints()[0].headers.authorization, undefined);
  assert.equal(await tokens.get(), "tok-new");
});

test("a saved token is used as is; a failed mint sends nothing and its retry reuses the same key", async () => {
  const saved = fakeApi();
  const tokens = createMemoryTokenStore();
  await tokens.set("tok-saved");
  assert.deepEqual((await createHttpProvider({ baseUrl: API, fetch: saved.fetch, tokens }).getStatus()).value, { auth: "Bearer tok-saved" });
  assert.equal(saved.mints().length, 0);

  let down = true;
  const api = fakeApi(() => (down ? new Response("", { status: 503 }) : new Response(JSON.stringify({ token: "tok-late" }), { status: 201 })));
  let n = 0;
  const http = createHttpProvider({ baseUrl: API, fetch: api.fetch, newKey: () => `key-${++n}` });
  assert.deepEqual(await http.getStatus(), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(api.calls.map((c) => c.path), ["/v1/auth/anonymous"], "no unauthenticated call goes out");
  down = false;
  assert.deepEqual((await http.getStatus()).value, { auth: "Bearer tok-late" });
  assert.deepEqual(api.mints().map((c) => c.headers["idempotency-key"]), ["key-1", "key-1"]);

  const noToken = fakeApi(() => new Response(JSON.stringify({ playerId: "p-1" }), { status: 201 }));
  assert.deepEqual(await createHttpProvider({ baseUrl: API, fetch: noToken.fetch, newKey: () => "k" }).getStatus(), { ok: false, error: { kind: "unavailable" } });
});

test("deleteAccount sends the typed-confirmation phrase the API checks, with the action's key", async () => {
  const calls = [];
  const receipt = { scheduledAt: "2026-12-26T09:00:00.000Z", hardDeleteBy: "2027-01-25T09:00:00.000Z" };
  const http = createHttpProvider({ baseUrl: "https://api.staging.rift.example", tokens: signedIn(), fetch: async (url, init) => (calls.push({ url, init }), new Response(JSON.stringify(receipt), { status: 202 })) });
  assert.deepEqual(await http.deleteAccount("delete-key-1"), { ok: true, value: receipt });
  assert.deepEqual([calls[0].url, calls[0].init.method, JSON.parse(calls[0].init.body)], ["https://api.staging.rift.example/v1/privacy/delete", "POST", { confirmation: "DELETE MY ACCOUNT" }]);
  assert.equal(calls[0].init.headers["idempotency-key"], "delete-key-1");
});
