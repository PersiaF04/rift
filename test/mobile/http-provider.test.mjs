import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHttpProvider, parseApiBaseUrl } from "../../apps/mobile/src/providers/http/HttpProvider.ts";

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
  const http = createHttpProvider({ baseUrl: "https://api.staging.rift.example/", traceparent: () => tp, fetch: async (url, init) => (calls.push({ url, init }), new Response(JSON.stringify({ proofId: "p-1", status: "pending_verification" }), { status: 200 })) });
  const key = randomUUID();
  assert.deepEqual(await http.submitProof({ riftId: "rift-desk", kind: "camera" }, key), { ok: true, value: { proofId: "p-1", status: "pending_verification" } });
  assert.equal(calls[0].url, "https://api.staging.rift.example/v1/proofs");
  assert.equal(calls[0].init.headers["idempotency-key"], key);
  assert.equal(calls[0].init.headers.traceparent, tp);
});

test("createHttpProvider maps HTTP errors, bad JSON and network failures to ApiError", async () => {
  const respond = (status, body = {}, headers = {}) =>
    createHttpProvider({ baseUrl: "https://api.staging.rift.example", fetch: async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }) });
  assert.deepEqual(await respond(404).getRift("missing"), { ok: false, error: { kind: "not_found" } });
  assert.deepEqual(await respond(429, {}, { "retry-after": "15" }).getQuestBoard(), { ok: false, error: { kind: "rate_limited", retryAfterSeconds: 15 } });
  assert.deepEqual(await respond(400, { message: "bad nonce" }).getStatus(), { ok: false, error: { kind: "invalid", message: "bad nonce" } });
  const taken = { error: { code: "handle_taken", message: "another player has that handle" } };
  assert.deepEqual(await respond(409, taken).getStatus(), { ok: false, error: { kind: "invalid", message: "another player has that handle", code: "handle_taken" } }, "the API's error envelope");
  assert.deepEqual(await respond(422, { error: { code: "invalid_profile" } }, {}).getStatus(), { ok: false, error: { kind: "invalid", message: "", code: "invalid_profile" } });
  assert.deepEqual(await respond(400, { error: "bad" }).getStatus(), { ok: false, error: { kind: "invalid", message: "bad" } });
  assert.deepEqual(await respond(503).getStatus(), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(await respond(200, "<html>proxy</html>").getStatus(), { ok: false, error: { kind: "unavailable" } });
  const offline = createHttpProvider({ baseUrl: "https://api.staging.rift.example", fetch: async () => { throw new TypeError("down"); } });
  assert.deepEqual(await offline.getStatus(), { ok: false, error: { kind: "offline" } });
});
