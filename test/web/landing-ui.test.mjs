import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Landing } from "../../apps/web/src/components/Landing.ts";
import { WaitlistForm } from "../../apps/web/src/components/WaitlistForm.ts";
import { runAxe } from "./axe-helper.mjs";

const receipt = { id: "wl_42", email: "a@b.co", position: 42, alreadyJoined: false, joinedAt: "2026-12-21T22:00:00Z" };
const states = {
  idle: { kind: "idle" },
  submitting: { kind: "submitting", email: "a@b.co" },
  joined: { kind: "joined", receipt },
  already: { kind: "joined", receipt: { ...receipt, alreadyJoined: true } },
  error: { kind: "error", message: "We couldn't reach the waitlist right now.", retryable: true },
  offline: { kind: "offline" },
};

test("axe passes on the landing in every waitlist state", async () => {
  for (const [name, initialState] of Object.entries(states)) {
    const html = renderToStaticMarkup(createElement("main", null, createElement(Landing, { form: { initialState } })));
    assert.deepEqual(await runAxe(html), [], `axe violations in "${name}"`);
  }
});

test("landing has one primary action, legal and app links, no placeholder text", () => {
  const html = renderToStaticMarkup(createElement(Landing));
  assert.equal((html.match(/class="primary"/g) ?? []).length, 1);
  for (const href of ["/legal/terms", "/legal/privacy", "/account"]) assert.match(html, new RegExp(`href="${href}"`));
  assert.doesNotMatch(html, /lorem|todo|placeholder/i);
});

test("error and offline states render alert banners with a retry action", () => {
  for (const initialState of [states.error, states.offline]) {
    const html = renderToStaticMarkup(createElement(WaitlistForm, { initialState }));
    assert.match(html, /role="alert"/);
    assert.match(html, />Try again<\/button>/);
  }
});

test("joined state shows the receipt and no submit; closed form disables submit", () => {
  const joined = renderToStaticMarkup(createElement(WaitlistForm, { initialState: states.joined }));
  assert.match(joined, /Position #42/);
  assert.doesNotMatch(joined, /type="submit"/);
  const closed = renderToStaticMarkup(createElement(WaitlistForm, { closed: true }));
  assert.match(closed, /Sign-ups open soon/);
  assert.match(closed, /disabled=""[^>]*>Join waitlist/);
});
