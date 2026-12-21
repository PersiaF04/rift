import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { createReplayCameraPermission, grantedTarget, noCameraTarget, parsePermission, primingView, requestCamera } from "../../apps/mobile/src/lens/cameraPermission.ts";
import { destination } from "../../apps/mobile/src/navigation/linking.ts";

test("undetermined priming gives the privacy reason before any OS prompt", () => {
  const view = primingView({ status: "undetermined", canAskAgain: true });
  assert.equal(view.statusBadge, undefined);
  assert.match(view.body, /blurred on this phone/);
  assert.deepEqual(view.primary, { label: "Allow camera", action: "request" });
  assert.deepEqual(view.secondary, { label: "Play without the camera", action: "noCamera" });
});

test("denied and restricted states lead to the non-camera path with no dead ends", () => {
  const retryable = primingView({ status: "denied", canAskAgain: true });
  assert.equal(retryable.statusBadge, "Camera denied");
  assert.equal(retryable.title, "Camera is off");
  assert.deepEqual(retryable.primary, { label: "Play without the camera", action: "noCamera" });
  assert.equal(retryable.secondary?.action, "retry");
  assert.deepEqual(primingView({ status: "denied", canAskAgain: false }).secondary, { label: "Open settings", action: "settings" });
  const restricted = primingView({ status: "restricted", canAskAgain: false });
  assert.equal(restricted.statusBadge, "Camera restricted");
  assert.match(restricted.body, /device policy|parental control/);
  assert.deepEqual(restricted.primary, { label: "Play without the camera", action: "noCamera" });
  assert.equal(restricted.secondary, undefined);
});

test("requestCamera delegates to the port and fails closed to denied on error", async () => {
  assert.deepEqual(await requestCamera(createReplayCameraPermission("granted")), { status: "granted", canAskAgain: false });
  assert.deepEqual(await requestCamera(createReplayCameraPermission("denied", true)), { status: "denied", canAskAgain: true });
  assert.deepEqual(await requestCamera(createReplayCameraPermission("restricted")), { status: "restricted", canAskAgain: false });
  const broken = { check: async () => { throw new Error("boom"); }, request: async () => { throw new Error("boom"); }, openSettings: async () => {} };
  assert.deepEqual(await requestCamera(broken), { status: "denied", canAskAgain: true });
  assert.equal(parsePermission("restricted"), "restricted");
  assert.equal(parsePermission("bogus"), undefined);
});

test("the no-camera path and Maestro flow clear a Rift without visiting the Lens", () => {
  assert.equal(grantedTarget.name, "Lens");
  const seen = [];
  for (let at = noCameraTarget.name; at !== "Result"; at = destination(at, undefined).name) seen.push(at);
  assert.deepEqual(seen, ["Home", "RiftWindow", "ActiveRift", "ProofCapture", "Judging"]);
  assert.ok(!seen.includes("Lens"));
  const flow = readFileSync("apps/mobile/.maestro/deny-camera-clear-rift.yaml", "utf8");
  for (const re of [/appId:\s*app\.rift\.mobile/, /camera:\s*deny/, /Allow camera/, /Play without the camera/, /Proof sealed/]) assert.match(flow, re);
});
