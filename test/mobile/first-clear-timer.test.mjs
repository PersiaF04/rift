import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { FIRST_CLEAR_BUDGET_MS, createFirstClearTimer, median, withinBudget } from "../../apps/mobile/src/flow/firstClearTimer.ts";
import { acceptTutorial, scanDesk, sealTutorial } from "../../apps/mobile/src/flow/tutorial.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const newKey = createKeyFactory(randomUUID);
const clock = () => { const c = { t: 1000, now: () => c.t }; return c; };

test("timer: stop before start is undefined; first start wins; elapsed is exact", () => {
  const c = clock(), timer = createFirstClearTimer(c.now);
  assert.equal(timer.stop(), undefined);
  assert.equal(timer.elapsed(), undefined);
  timer.start(); c.t += 500; timer.start(); c.t += 700;
  assert.equal(timer.elapsed(), 1200);
  assert.equal(timer.stop(), 1200);
  c.t += 9999;
  assert.equal(timer.stop(), 1200);
});

test("median handles odd, even and empty; budget is 2 minutes exclusive", () => {
  assert.equal(median([]), undefined);
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(FIRST_CLEAR_BUDGET_MS, 120_000);
  assert.equal(withinBudget(119_999), true);
  assert.equal(withinBudget(120_001), false);
});

test("offline replay: welcome to sealed first clear stops the timer under budget", async () => {
  const c = clock(), timer = createFirstClearTimer(c.now);
  const offline = createReplayProvider({ scenario: "offline", sleep: async () => {} }), lens = createReplayLens();
  timer.start();
  const scan = await scanDesk(lens);
  const acc = await acceptTutorial(offline, lens, newKey(), scan.frame);
  c.t += 45_000;
  const seal = await sealTutorial(offline, lens, acc.before, newKey());
  assert.deepEqual([acc.offline, seal.ok, seal.offline], [true, true, true]);
  if (seal.ok) timer.stop();
  assert.equal(withinBudget(timer.elapsed()), true);
});

test("fail-closed: a redaction failure never stops the timer", async () => {
  const c = clock(), timer = createFirstClearTimer(c.now);
  const provider = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  const broken = createReplayLens({ detect: async () => { throw new Error("model"); } });
  timer.start(); c.t += 1000;
  const seal = await sealTutorial(provider, broken, await createReplayLens().capture(), newKey());
  assert.equal(seal.ok, false);
  if (seal.ok) timer.stop();
  assert.equal(timer.elapsed(), 1000);
  c.t += 1000;
  assert.equal(timer.elapsed(), 2000, "still running");
});

test("screens wire the timer: start on mount, stop only after the seal succeeds", () => {
  const tut = readFileSync("apps/mobile/src/screens/TutorialScreen.tsx", "utf8");
  assert.ok(readFileSync("apps/mobile/src/screens/WelcomeScreen.tsx", "utf8").includes("firstClearTimer.start()"));
  assert.ok(tut.includes("firstClearTimer.start()"));
  assert.ok(tut.indexOf("firstClearTimer.stop()") > tut.indexOf("if (!res.ok) return;"));
});
