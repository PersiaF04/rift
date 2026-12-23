import { test } from "node:test";
import assert from "node:assert/strict";

import { copyFor, initialRoute, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { onboarding, onboardingStep } from "../../apps/mobile/src/navigation/onboarding.ts";

test("the shell starts with S1–S11 in order, with unique ids and names; the tutorial Rift belongs to S1", () => {
  assert.deepEqual([...new Set(routes.map((r) => r.id))].slice(0, 11), Array.from({ length: 11 }, (_, i) => `S${i + 1}`));
  assert.equal(new Set(routes.map((r) => r.name)).size, routes.length);
  assert.equal(initialRoute, "Welcome");
  assert.equal(routes.find((r) => r.name === "Tutorial").id, "S1");
});

test("every primary action leads to a screen that exists", () => {
  const names = new Set(routes.map((r) => r.name));
  for (const r of routes) {
    assert.ok(r.primary?.label, `${r.id} has no primary action`);
    if (r.primary.next) assert.ok(names.has(r.primary.next), `${r.id} → ${r.primary.next}`);
  }
});

test("every screen has words for loading, error and offline", () => {
  for (const r of routes) {
    const copy = copyFor(r.name);
    assert.ok(copy.loading && copy.error.title && copy.error.body && copy.offline.title && copy.offline.body, r.id);
  }
});

test("screens.md's designed states are on their screens", () => {
  assert.match(copyFor("Lens").empty.title, /desk, sink or floor/);
  assert.match(copyFor("Lens").error.body, /Nothing was uploaded/);
  assert.equal(copyFor("Judging").loading, "The Keeper is checking");
  assert.doesNotMatch(copyFor("Judging").loading, /\d|second|minute/);
  assert.match(copyFor("Judging").error.title, /Pending verification/);
  assert.match(copyFor("Result").error.body, /pending verification/);
  assert.match(copyFor("Home").empty.title, /Sample Rifts/);
  assert.match(copyFor("CameraPriming").error.title, /Camera is off/);
  assert.match(copyFor("Ledger").empty.body, /Preview/);
  assert.match(copyFor("Ledger").error.title, /Generation pending/);
  assert.equal(copyFor("LinkedServices").empty.title, "None linked");
  assert.equal(copyFor("LinkedServices").loading, "Connecting");
  assert.equal(copyFor("LinkedServices").error.title, "Auth failed");
});

test("a load error's only action is a retry, never an outcome like Appeal", () => {
  for (const r of routes) assert.match(copyFor(r.name).error.action ?? "Try again", /^(Try again|Retry)$/, r.id);
});

test("onboarding shows step N of M and ends on camera priming", () => {
  assert.equal(onboardingStep("Welcome", 1).label, `Step 1 of ${onboarding.length}`);
  assert.ok(onboarding.length <= 3);
  const last = onboardingStep("CameraPriming");
  assert.equal(last.last, true);
  assert.equal(last.label, `Step ${onboarding.length} of ${onboarding.length}`);
  assert.equal(onboardingStep("Home"), undefined);
});
