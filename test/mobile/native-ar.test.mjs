import { test } from "node:test";
import assert from "node:assert/strict";

import { FALLBACK_SCREEN_POINT, openRiftAnchor } from "../../apps/mobile/src/lens/anchor.ts";
import { gate } from "../../apps/mobile/src/lens/gates.ts";
import {
  createNativeArTracker, createNativeDeviceReader, loadNativeArBridge, normalizeThermal,
} from "../../apps/mobile/src/lens/nativeAr.ts";

const sampleHit = {
  id: "arkit-plane-42",
  pose: { x: 0.05, y: 0.78, z: -1.2, yaw: 0.4 },
  screen: { x: 0.55, y: 0.48 },
  confidence: 0.91,
};
const nominalTelemetry = {
  arSupported: true, cameraGranted: true, battery: 0.72, charging: false, thermal: "nominal", frameMs: 16.7,
};
const fakeBridge = (overrides = {}) => ({
  locatePlane: async () => sampleHit,
  readTelemetry: async () => nominalTelemetry,
  ...overrides,
});

test("native AR tracker adapts ARKit/ARCore plane hits behind ArTracker and openRiftAnchor", async () => {
  const seen = [];
  const bridge = fakeBridge({ locatePlane: async (a) => (seen.push(a), sampleHit) });
  const device = await createNativeDeviceReader(bridge)();
  const anchor = await openRiftAnchor({ device, surface: "desk", tracker: createNativeArTracker(bridge) });
  assert.deepEqual(seen, ["horizontal"]);
  assert.deepEqual(anchor, {
    kind: "ar", surface: "desk", anchorId: "arkit-plane-42", pose: sampleHit.pose, screen: sampleHit.screen,
  });
});

test("native AR tracker falls back to 2D overlay when bridge is absent, throws, or returns null", async () => {
  const device = await createNativeDeviceReader(fakeBridge())();
  const trackers = [
    createNativeArTracker(null),
    createNativeArTracker(fakeBridge({ locatePlane: async () => null })),
    createNativeArTracker(fakeBridge({ locatePlane: async () => { throw new Error("ARCore SessionPaused"); } })),
  ];
  for (const tracker of trackers) {
    assert.deepEqual(await openRiftAnchor({ device, surface: "sink", tracker }), {
      kind: "overlay_2d", surface: "sink", screen: FALLBACK_SCREEN_POINT, reasons: ["Surface tracking lost"],
    });
  }
});

test("native device reader wires live capability, camera permission, thermal and frame timings into DeviceReading", async () => {
  const reader = createNativeDeviceReader(
    fakeBridge({
      readTelemetry: async () => ({
        arSupported: false, cameraGranted: false, battery: 0.12, charging: false, thermal: "severe", frameMs: 22,
      }),
    }),
    { frameMs: () => 68 },
  );
  const reading = await reader();
  assert.equal(reading.frameMs, 68);
  assert.equal(reading.thermal, "serious");
  assert.deepEqual(gate(reading), {
    mode: "fallback",
    reasons: [
      "Camera is off", "AR is not supported on this phone",
      "The camera is running slow", "The battery is low", "The phone is hot",
    ],
  });
});

test("normalizeThermal maps iOS numeric states and Android thermal names, failing closed on unknown values", () => {
  const cases = [
    [0, "nominal"], [1, "fair"], [2, "serious"], [3, "critical"],
    ["light", "nominal"], ["moderate", "fair"], ["severe", "serious"], ["emergency", "critical"],
    ["mystery", "critical"], [99, "critical"],
  ];
  for (const [raw, expected] of cases) assert.equal(normalizeThermal(raw), expected);
});

test("native device reader fails closed when native bridge is unavailable or throws", async () => {
  assert.equal(loadNativeArBridge(), null);
  for (const reader of [
    createNativeDeviceReader(null),
    createNativeDeviceReader(fakeBridge({ readTelemetry: async () => { throw new Error("bridge crashed"); } })),
  ]) {
    const g = gate(await reader());
    assert.equal(g.mode, "fallback");
    assert.ok(g.reasons.includes("AR is not supported on this phone") && !g.reasons.includes("Camera is off"));
  }
});
