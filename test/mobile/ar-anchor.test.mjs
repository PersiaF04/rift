import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { FALLBACK_SCREEN_POINT, openRiftAnchor, riftPlacement } from "../../apps/mobile/src/lens/anchor.ts";
import { gate } from "../../apps/mobile/src/lens/gates.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const nextKey = createKeyFactory(randomUUID);

const nominal = { frameMs: 33, battery: 0.8, charging: false, thermal: "nominal", arSupported: true, cameraGranted: true };
const deskHit = { id: "plane-desk-1", surface: "desk", pose: { x: 0.1, y: 0.75, z: -1.1, yaw: 0.2 }, screen: { x: 0.62, y: 0.54 }, confidence: 0.88 };
const tracker = (result = deskHit) => ({ locate: async () => result });

test("device gates fall back when AR is unsupported or camera permission is denied", () => {
  assert.deepEqual(gate({ ...nominal, arSupported: false }), { mode: "fallback", reasons: ["AR is not supported on this phone"] });
  assert.deepEqual(gate({ ...nominal, cameraGranted: false }), { mode: "fallback", reasons: ["Camera is off"] });
  assert.deepEqual(gate({ ...nominal, arSupported: false, cameraGranted: false }),
    { mode: "fallback", reasons: ["Camera is off", "AR is not supported on this phone"] });
});

test("AR-capable phones anchor the Rift to the detected plane and clamp screen coordinates", async () => {
  const anchor = await openRiftAnchor({
    device: nominal, surface: "desk", tracker: tracker({ ...deskHit, screen: { x: 1.4, y: -0.2 } }),
  });
  assert.deepEqual(anchor, {
    kind: "ar", surface: "desk", anchorId: "plane-desk-1", pose: deskHit.pose, screen: { x: 1, y: 0 },
  });
});

test("tracking errors, low confidence, bad poses and missing surface fall back cleanly to 2D overlay", async () => {
  const cases = [
    { tracker: { locate: async () => { throw new Error("ARKit interrupted"); } }, reason: "Surface tracking lost" },
    { tracker: tracker(null), reason: "Surface tracking lost" },
    { tracker: tracker({ ...deskHit, confidence: 0.49 }), reason: "Surface tracking lost" },
    { tracker: tracker({ ...deskHit, pose: { ...deskHit.pose, z: Number.NaN } }), reason: "Surface tracking lost" },
    { tracker: undefined, reason: "No surface locked" },
  ];
  for (const c of cases) {
    const anchor = await openRiftAnchor({ device: nominal, surface: "desk", tracker: c.tracker });
    assert.deepEqual(anchor, { kind: "overlay_2d", surface: "desk", screen: FALLBACK_SCREEN_POINT, reasons: [c.reason] });
  }
});

test("reduced motion disables continuous AR tracking travel while keeping the anchor coordinates", async () => {
  const ar = await openRiftAnchor({ device: nominal, surface: "desk", tracker: tracker() });
  assert.equal(riftPlacement(ar, false).followTracking, true);
  assert.equal(riftPlacement(ar, true).followTracking, false);
  assert.deepEqual(riftPlacement(ar, true).screen, deskHit.screen);
});

// Shared usability script: Lens -> anchor -> RiftWindow -> Accept Rift, identical across AR and non-AR devices.
async function runRiftOpeningScript(device, surface, arTracker) {
  const provider = createReplayProvider({ sleep: async () => {} });
  const anchor = await openRiftAnchor({ device, surface, tracker: arTracker });
  const ui = riftPlacement(anchor, false);
  const board = await provider.getQuestBoard();
  assert.equal(board.ok, true);
  const rift = board.value.rifts[0];
  const accepted = await provider.acceptRift(rift.id, nextKey());
  assert.equal(accepted.ok, true);
  return { mode: ui.mode, primaryAction: ui.primaryAction, next: ui.next, acceptedRiftId: accepted.value.riftId };
}

test("same usability script passes on AR, non-AR, camera-denied and degraded phones", async () => {
  let trackerCalls = 0;
  const countingTracker = { locate: async () => { trackerCalls += 1; return deskHit; } };
  const profiles = [
    { name: "ar", device: nominal, surface: "desk", expectedMode: "ar", callsTracker: true },
    { name: "non-ar", device: { ...nominal, arSupported: false }, surface: "desk", expectedMode: "overlay_2d", callsTracker: false },
    { name: "camera-denied", device: { ...nominal, cameraGranted: false }, surface: undefined, expectedMode: "overlay_2d", callsTracker: false },
    { name: "hot-slow-phone", device: { ...nominal, frameMs: 80, thermal: "serious" }, surface: "desk", expectedMode: "overlay_2d", callsTracker: false },
  ];
  for (const p of profiles) {
    const before = trackerCalls;
    const res = await runRiftOpeningScript(p.device, p.surface, countingTracker);
    assert.deepEqual(res, { mode: p.expectedMode, primaryAction: "Open a Rift here", next: "RiftWindow", acceptedRiftId: "rift-desk" }, p.name);
    assert.equal(trackerCalls - before, p.callsTracker ? 1 : 0, `${p.name} tracker usage`);
  }
});
