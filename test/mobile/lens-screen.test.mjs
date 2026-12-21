import { test } from "node:test";
import assert from "node:assert/strict";

import { createReplayTracker, lensPresentation, loadLensView } from "../../apps/mobile/src/lens/lensView.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const provider = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });
const tracker = createReplayTracker();

test("AR-capable lens anchors to the detected surface and respects reduced motion", async () => {
  const state = await loadLensView({ lens: createReplayLens(), provider: provider(), tracker });
  assert.equal(state.kind, "ready");
  assert.equal(state.data.anchor.kind, "ar");
  assert.deepEqual(state.data.redactedKinds, ["face"]);
  const live = lensPresentation(state.data, false);
  assert.equal(live.placement.followTracking, true);
  assert.equal(live.placement.primaryAction, "Open a Rift here");
  assert.equal(live.placement.next, "RiftWindow");
  assert.match(live.redactionNote, /Hidden on this phone: face/);
  const reduced = lensPresentation(state.data, true);
  assert.equal(reduced.placement.followTracking, false);
  assert.match(reduced.trackingNote, /reduced motion/);
});

test("non-AR phones render the 2D overlay with the same primary action", async () => {
  const lens = createReplayLens({ readDevice: async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: "nominal", arSupported: false }) });
  const state = await loadLensView({ lens, provider: provider(), tracker });
  assert.equal(state.kind, "ready");
  const view = lensPresentation(state.data, false);
  assert.equal(view.placement.mode, "overlay_2d");
  assert.equal(view.placement.primaryAction, "Open a Rift here");
  assert.equal(view.placement.next, "RiftWindow");
  assert.match(view.trackingNote, /AR is not supported/);
});

test("camera-denied phones skip capture and open the catalogue entry", async () => {
  let captured = false;
  const lens = createReplayLens({
    readDevice: async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: "nominal", cameraGranted: false }),
    capture: async () => { captured = true; throw new Error("should not open camera"); },
  });
  const state = await loadLensView({ lens, provider: provider(), tracker });
  assert.equal(captured, false);
  assert.equal(state.kind, "ready");
  assert.equal(state.data.cameraDenied, true);
  assert.ok(state.data.catalogueRifts.length > 0);
  assert.equal(lensPresentation(state.data, false).placement.primaryAction, "Open a Rift here");
  assert.deepEqual(await loadLensView({ lens, provider: provider("offline"), tracker }), { kind: "offline" });
});

test("missing surface returns empty and redaction failure returns retryable error", async () => {
  assert.deepEqual(await loadLensView({ lens: createReplayLens({ detect: async () => ({ regions: [] }) }), provider: provider(), tracker }), { kind: "empty" });
  assert.deepEqual(await loadLensView({ lens: createReplayLens({ detect: async () => { throw new Error("crash"); } }), provider: provider(), tracker }), { kind: "error", retryable: true });
});
