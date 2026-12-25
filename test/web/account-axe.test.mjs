import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createReplayAccountProvider } from "../../apps/web/src/account/replay.ts";
import { AccountArea } from "../../apps/web/src/components/AccountArea.ts";
import { runAxe } from "./axe-helper.mjs";

const scenarios = ["active", "free", "signed_out", "expired", "loading", "error", "offline"];

test("axe passes with zero violations on every W2 account state", async () => {
  for (const scenario of scenarios) {
    const initialState = await createReplayAccountProvider(scenario).load();
    const html = renderToStaticMarkup(createElement(AccountArea, { initialState }));
    const violations = await runAxe(html);
    assert.deepEqual(violations, [], `axe violations in scenario "${scenario}": ${JSON.stringify(violations)}`);
  }
});

test("expired sign-in renders an alert banner and Sign in again primary action", async () => {
  const initialState = await createReplayAccountProvider("expired").load();
  const html = renderToStaticMarkup(createElement(AccountArea, { initialState }));
  assert.match(html, /role="alert"/);
  assert.match(html, /Your sign-in has expired/);
  assert.match(html, /class="primary"[^>]*>Sign in again<\/button>/);
});

test("ready account has one primary action (Manage subscription), export, and typed DELETE gate", async () => {
  const initialState = await createReplayAccountProvider("active").load();
  const html = renderToStaticMarkup(createElement(AccountArea, { initialState }));
  const primaries = html.match(/class="primary"/g) ?? [];
  assert.equal(primaries.length, 1);
  assert.match(html, /Manage subscription/);
  assert.match(html, /Export my data/);
  assert.match(html, /Type DELETE to confirm/);
  assert.match(html, /disabled=""[^>]*>Delete account<\/button>/);
});

test("non-retryable error renders one primary 'Back to sign in' action with no axe violations", async () => {
  const initialState = { kind: "error", retryable: false, message: "Account unavailable." };
  const html = renderToStaticMarkup(createElement(AccountArea, { initialState }));
  assert.equal((html.match(/class="primary"/g) ?? []).length, 1);
  assert.match(html, /class="primary"[^>]*>Back to sign in<\/button>/);
  assert.deepEqual(await runAxe(html), []);
});

test("free plan renders Manage subscription but no Cancel subscription button", async () => {
  const initialState = await createReplayAccountProvider("free").load();
  assert.equal(initialState.account.subscription.tier, "free");
  const html = renderToStaticMarkup(createElement(AccountArea, { initialState, scenario: "free" }));
  assert.equal((html.match(/class="primary"/g) ?? []).length, 1);
  assert.match(html, /Manage subscription/);
  assert.doesNotMatch(html, /Cancel subscription/);
});

test("ready export and deletion show status lines in place of their buttons", async () => {
  const { account } = await createReplayAccountProvider("active").load();
  const exportJob = { id: "exp_1", status: "ready", progress: 100, downloadUrl: "#export-json-images" };
  const deletion = { scheduledHardDeleteAt: "2027-01-24", tombstoneNotice: "Audit tombstone kept." };
  const html = renderToStaticMarkup(createElement(AccountArea, { initialState: { kind: "ready", account: { ...account, exportJob, deletion } } }));
  assert.match(html, /Export ready \(100%\)\. <a href="#export-json-images">Download archive<\/a>/);
  assert.match(html, /Deletion scheduled for 2027-01-24\. Audit tombstone kept\./);
  assert.doesNotMatch(html, /Export my data|delete-confirm/);
  assert.deepEqual(await runAxe(html), []);
});
