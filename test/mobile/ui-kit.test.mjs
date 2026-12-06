import { test } from "node:test";
import assert from "node:assert/strict";

import { rankTier, statMeter } from "../../apps/mobile/src/ui/meters.ts";

test("rank badge tiers climb from E to S", () => {
  assert.deepEqual(["E", "D", "C", "B", "A", "S"].map(rankTier), ["plain", "plain", "marked", "marked", "filled", "filled"]);
});

test("stat meter writes the value out and clamps the bar", () => {
  assert.deepEqual(statMeter("Order", 12, 20), { fraction: 0.6, label: "Order 12 of 20" });
  assert.equal(statMeter("Order", 30, 20).fraction, 1);
  assert.equal(statMeter("Order", -5, 20).fraction, 0);
  assert.equal(statMeter("Order", 3, 0).fraction, 0);
});

test("a stat with no value says so instead of drawing an empty bar", () => {
  assert.deepEqual(statMeter("Focus", undefined, 20), { fraction: null, label: "Focus, no data yet" });
});

test("the gallery is linked at rift://gallery only in dev builds", async () => {
  const prod = await import("../../apps/mobile/src/navigation/linking.ts");
  assert.equal(prod.linking.config.screens.Gallery, undefined);
  globalThis.__DEV__ = true;
  const dev = await import("../../apps/mobile/src/navigation/linking.ts?dev");
  delete globalThis.__DEV__;
  assert.equal(dev.linking.config.screens.Gallery.path, "gallery");
  assert.equal(dev.linking.config.screens.Welcome.path, "welcome");
});
