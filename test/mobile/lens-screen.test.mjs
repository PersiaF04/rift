import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { riftPlacement } from "../../apps/mobile/src/lens/anchor.ts";
import { loadLensView } from "../../apps/mobile/src/lens/lensView.ts";
import { createReplayLens, createReplayTracker } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });

test("AR-capable phones anchor to the detected surface and respect reduced motion", async () => {
  const res = await loadLensView({ lens: createReplayLens(), provider: replay(), tracker: createReplayTracker() });
  assert.equal(res.kind, "ready");
  assert.equal(res.data.anchor.kind, "ar");
  assert.equal(res.data.cameraDenied, false);
  assert.equal(riftPlacement(res.data.anchor, false).followTracking, true);
  assert.equal(riftPlacement(res.data.anchor, true).followTracking, false);
  assert.equal(riftPlacement(res.data.anchor, false).primaryAction, "Open a Rift here");
});

test("non-AR phones fall back to 2D overlay with the same primary action and next route", async () => {
  const lens = createReplayLens({ readDevice: async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: "nominal", arSupported: false }) });
  const res = await loadLensView({ lens, provider: replay(), tracker: createReplayTracker() });
  assert.equal(res.kind, "ready");
  assert.equal(res.data.anchor.kind, "overlay_2d");
  const ui = riftPlacement(res.data.anchor, false);
  assert.match(ui.modeLabel, /AR is not supported/);
  assert.equal(ui.primaryAction, "Open a Rift here");
  assert.equal(ui.next, "RiftWindow");
});

test("camera-denied skips capture and tracker and enters the 2D quest catalogue", async () => {
  let captured = 0, tracked = 0;
  const lens = createReplayLens({
    readDevice: async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: "nominal", cameraGranted: false }),
    capture: async () => { captured += 1; throw new Error("must not capture"); },
  });
  const tracker = { locate: async () => { tracked += 1; return null; } };
  const ready = await loadLensView({ lens, provider: replay("normal"), tracker });
  assert.equal(ready.kind, "ready");
  assert.equal(ready.data.cameraDenied, true);
  assert.equal(ready.data.anchor.kind, "overlay_2d");
  assert.equal(captured, 0);
  assert.equal(tracked, 0);
  assert.deepEqual(await loadLensView({ lens, provider: replay("offline"), tracker }), { kind: "offline" });
  assert.deepEqual(await loadLensView({ lens, provider: replay("empty"), tracker }), { kind: "empty" });
});

test("missing surface yields empty, redaction failure yields error, and LensScreen is wired", async () => {
  const noSurface = createReplayLens({ detect: async () => ({ regions: [] }) });
  const broken = createReplayLens({ detect: async () => { throw new Error("detector down"); } });
  assert.deepEqual(await loadLensView({ lens: noSurface, provider: replay(), tracker: createReplayTracker() }), { kind: "empty" });
  assert.deepEqual(await loadLensView({ lens: broken, provider: replay(), tracker: createReplayTracker() }), { kind: "error", retryable: true });
  const screen = readFileSync("apps/mobile/src/screens/LensScreen.tsx", "utf8");
  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  for (const re of [/loadLensView/, /riftPlacement/, /<SystemWindow\b/, /useReducedMotion\(\)/, /<StateView\b/]) assert.match(screen, re);
  assert.match(nav, /Lens:\s*LensScreen/);
});
