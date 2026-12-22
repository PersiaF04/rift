import { test } from "node:test";
import assert from "node:assert/strict";

import { createArRuntime } from "../../apps/mobile/src/lens/arRuntime.ts";
import { loadLensView } from "../../apps/mobile/src/lens/lensView.ts";
import { createReplayLens, createReplayTracker } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const hit = { id: "arkit-plane-7", pose: { x: 0, y: 0.7, z: -1, yaw: 0 }, screen: { x: 0.5, y: 0.5 }, confidence: 0.9 };
const telemetry = { arSupported: true, cameraGranted: true, battery: 0.8, charging: false, thermal: "nominal", frameMs: 20 };
const bridge = (o = {}) => ({ locatePlane: async () => hit, readTelemetry: async () => telemetry, ...o });
const base = async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: "nominal" });
const replay = { tracker: createReplayTracker(), enabled: false };
const make = (b, extra = {}) => createArRuntime({ bridge: b, baseReadDevice: base, replay, ...extra });
const granted = (status) => ({ check: async () => ({ status, canAskAgain: false }) });

test("bridge present gives AR with the bridge anchor id", async () => {
  const rt = make(bridge());
  const view = await loadLensView({ lens: { ...createReplayLens(), readDevice: rt.readDevice }, provider: createReplayProvider({ scenario: "normal" }), tracker: rt.tracker });
  assert.equal(view.data.anchor.kind, "ar");
  assert.equal(view.data.anchor.anchorId, "arkit-plane-7");
});

test("bridge absent reads as non-AR, keeps camera flag from the permission port", async () => {
  const rt = make(null, { permission: granted("granted") });
  const d = await rt.readDevice();
  assert.equal(d.arSupported, false);
  assert.equal(d.cameraGranted, true); // regression: no camera-denied flow on a non-AR phone
  assert.equal(await rt.tracker.locate("desk"), null);
});

test("bridge throwing gives the 2D overlay, not an error screen", async () => {
  const boom = bridge({ readTelemetry: async () => { throw new Error("x"); }, locatePlane: async () => { throw new Error("y"); } });
  const rt = make(boom);
  const view = await loadLensView({ lens: { ...createReplayLens(), readDevice: rt.readDevice }, provider: createReplayProvider({ scenario: "normal" }), tracker: rt.tracker });
  assert.equal(view.kind, "ready");
  assert.equal(view.data.anchor.kind, "overlay_2d");
});

test("replay mode keeps the replay tracker and reports AR supported", async () => {
  const rt = createArRuntime({ bridge: null, baseReadDevice: base, replay: { ...replay, enabled: true } });
  assert.equal((await rt.readDevice()).arSupported, true);
  assert.equal(rt.tracker, replay.tracker);
});

test("same usability script on AR, no-AR, camera-denied, hot and bridge-absent profiles", async () => {
  const profiles = {
    ar: [bridge(), "granted", "ar"],
    noAr: [bridge({ readTelemetry: async () => ({ ...telemetry, arSupported: false }) }), "granted", "overlay_2d"],
    denied: [bridge(), "denied", "overlay_2d"],
    hot: [bridge({ readTelemetry: async () => ({ ...telemetry, thermal: "serious" }) }), "granted", "overlay_2d"],
    absent: [null, "granted", "overlay_2d"],
  };
  for (const [name, [b, perm, kind]] of Object.entries(profiles)) {
    const rt = make(b, { permission: granted(perm) });
    const provider = createReplayProvider({ scenario: "normal" });
    const view = await loadLensView({ lens: { ...createReplayLens(), readDevice: rt.readDevice }, provider, tracker: rt.tracker });
    assert.equal(view.kind, "ready", name); // step 1: Lens ready
    assert.equal(view.data.anchor.kind, kind, name); // only the stage differs
    assert.ok(view.data.riftTitle, name); // step 2: a Rift to open, same primary action
  }
});
