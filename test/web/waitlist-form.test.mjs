import { test } from "node:test";
import assert from "node:assert/strict";
import { runWaitlistSubmit } from "../../apps/web/src/waitlist/submit.ts";
import { WaitlistError } from "../../apps/web/src/waitlist/replay.ts";

const KEY = "11111111-1111-4111-8111-111111111111";
const receipt = { id: "wl_1", email: "a@b.co", position: 1, alreadyJoined: false, joinedAt: "2026-12-21T22:00:00Z" };
const fake = (impl) => { const calls = []; return { calls, submit: async (r) => { calls.push(r); return impl(r, calls.length); } }; };

test("invalid email never calls the provider", async () => {
  const p = fake(() => receipt);
  const out = await runWaitlistSubmit({ email: "nope", key: KEY, provider: p });
  assert.ok(out.fieldError);
  assert.equal(out.state, null);
  assert.equal(p.calls.length, 0);
});

test("closed blocks submit", async () => {
  const p = fake(() => receipt);
  const out = await runWaitlistSubmit({ email: "a@b.co", key: KEY, closed: true, provider: p });
  assert.equal(out.state, null);
  assert.equal(p.calls.length, 0);
});

test("key is reused on retry after error/offline and rotated only after joined", async () => {
  const p = fake((_r, n) => { if (n === 1) throw new WaitlistError("unavailable", "down"); if (n === 2) throw new WaitlistError("offline", "off"); return receipt; });
  const seen = [];
  const a = await runWaitlistSubmit({ email: "a@b.co", key: KEY, provider: p }, (s) => seen.push(s.kind));
  assert.equal(a.state.kind, "error"); assert.equal(a.state.retryable, true); assert.equal(a.rotateKey, false);
  const b = await runWaitlistSubmit({ email: "a@b.co", key: KEY, provider: p });
  assert.equal(b.state.kind, "offline"); assert.equal(b.rotateKey, false);
  const c = await runWaitlistSubmit({ email: "a@b.co", key: KEY, provider: p });
  assert.equal(c.state.kind, "joined"); assert.equal(c.rotateKey, true);
  assert.deepEqual(p.calls.map((r) => r.idempotencyKey), [KEY, KEY, KEY]);
  assert.deepEqual(seen, ["submitting"]);
});

test("invalid_input maps to a non-retryable error", async () => {
  const p = fake(() => { throw new WaitlistError("invalid_input", "bad"); });
  const out = await runWaitlistSubmit({ email: "a@b.co", key: KEY, provider: p });
  assert.equal(out.state.kind, "error");
  assert.equal(out.state.retryable, false);
});

const render = async (props) => {
  const [{ createElement }, { renderToStaticMarkup }, { WaitlistForm }] = await Promise.all([
    import("react"), import("react-dom/server"), import("../../apps/web/src/components/WaitlistForm.ts"),
  ]);
  return renderToStaticMarkup(createElement(WaitlistForm, props));
};

test("form renders the field, the banner and the submit label for each state", async () => {
  const idle = await render({});
  assert.match(idle, /<label for="waitlist-email">Email address<\/label><input id="waitlist-email"/);
  assert.match(idle, />Join waitlist<\/button>/);
  assert.doesNotMatch(idle, /role="alert"|disabled/);
  assert.match(await render({ initialState: { kind: "submitting", email: "a@b.co" } }), /disabled="">Registering…<\/button>/);
  const joined = await render({ initialState: { kind: "joined", receipt } });
  assert.match(joined, /<input[^>]*disabled=""/);
  assert.doesNotMatch(joined, /<button/);
  assert.match(await render({ initialState: { kind: "offline" } }), /<section class="stack-sm" role="[a-z]+" aria-live="(assertive|polite)"><strong>/);
  assert.match(await render({ closed: true }), /Sign-ups open soon/);
});
