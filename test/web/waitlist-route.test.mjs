import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../../apps/web/src/app/api/waitlist/route.ts";
import { createWaitlistHandler } from "../../apps/web/src/waitlist/handler.ts";
import { createHttpWaitlistProvider } from "../../apps/web/src/waitlist/http.ts";
import { WaitlistError } from "../../apps/web/src/waitlist/replay.ts";

const key = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const EMAIL = "hunter@rift.example";
const request = (body, idempotencyKey = key(1)) => new Request("http://web.test/api/waitlist", {
  method: "POST", headers: { "idempotency-key": idempotencyKey }, body: typeof body === "string" ? body : JSON.stringify(body),
});
function setup(deps = {}) {
  const lines = [];
  return { lines, post: createWaitlistHandler({ env: { RIFT_PROVIDERS: "replay" }, log: (l) => lines.push(l), ...deps }) };
}

test("the route exports a POST handler", () => assert.equal(typeof POST, "function"));

test("a retry with the same key replays the receipt and a new key reports already joined", async () => {
  const { post } = setup();
  const first = await post(request({ email: ` ${EMAIL.toUpperCase()} ` }));
  assert.equal(first.status, 201);
  assert.equal(first.headers.get("cache-control"), "no-store");
  const receipt = await first.json();
  assert.equal(receipt.email, EMAIL);
  assert.deepEqual(await (await post(request({ email: EMAIL }))).json(), receipt);
  const again = await post(request({ email: EMAIL }, key(2)));
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), { ...receipt, alreadyJoined: true });
});

test("a key reused for another email is rejected without showing the first receipt", async () => {
  const { post } = setup();
  await post(request({ email: EMAIL }));
  const res = await post(request({ email: "other@rift.example" }));
  assert.equal(res.status, 400);
  assert.doesNotMatch(await res.text(), new RegExp(EMAIL));
});

test("bad bodies, emails and keys return 400", async () => {
  const { post } = setup();
  const bad = [request("{"), request("null"), request({}), request({ email: 7 }), request({ email: "nope" }), request({ email: EMAIL }, "short"), request({ email: EMAIL, pad: "x".repeat(3000) })];
  for (const req of bad) {
    const res = await post(req);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "invalid_input");
  }
});

test("production, an unsupported mode and a failing provider return 503 with Retry-After", async () => {
  const boom = { submit: async () => { throw new Error(`db rejected ${EMAIL}`); } };
  const cases = [[{ env: { VERCEL_ENV: "production" } }, "waitlist_closed"], [{ env: { RIFT_PROVIDERS: "live" } }, "unavailable"], [{ provider: boom }, "unavailable"]];
  for (const [deps, code] of cases) {
    const { post, lines } = setup(deps);
    const res = await post(request({ email: EMAIL }));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("retry-after"), "60");
    const text = await res.text();
    assert.equal(JSON.parse(text).error.code, code);
    assert.doesNotMatch(text + lines.join(), new RegExp(EMAIL));
  }
});

test("log lines carry the outcome only", async () => {
  const { post, lines } = setup();
  await post(request({ email: EMAIL }));
  assert.deepEqual(lines.map((l) => JSON.parse(l)), [{ event: "waitlist.submit", outcome: "joined", status: 201 }]);
});

test("the browser client round-trips through the handler and maps failures", async () => {
  const { post } = setup();
  const client = createHttpWaitlistProvider((url, init) => post(new Request(new URL(url, "http://web.test"), init)));
  assert.equal((await client.submit({ email: EMAIL, idempotencyKey: key(1) })).email, EMAIL);
  const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
  const failures = [
    [async () => { throw new TypeError("fetch failed"); }, "offline"],
    [async () => { throw timeout; }, "unavailable"],
    [async () => new Response("<html>", { status: 502 }), "unavailable"],
    [async () => Response.json({}), "unavailable"],
    [async () => Response.json({ error: { code: "invalid_input", message: "Bad." } }, { status: 400 }), "invalid_input"],
  ];
  for (const [fetchImpl, code] of failures) {
    await assert.rejects(createHttpWaitlistProvider(fetchImpl).submit({ email: EMAIL, idempotencyKey: key(1) }), (e) => e instanceof WaitlistError && e.code === code);
  }
});
