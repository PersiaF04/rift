import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  boardRifts, createPlatformCameraPermission, createReplayCameraPermission, grantedTarget,
  noCameraTarget, parsePermission, primingView, requestCamera, selectRift,
} from "../../apps/mobile/src/lens/cameraPermission.ts";
import { destination } from "../../apps/mobile/src/navigation/linking.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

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

test("platform camera permission respects Android, iOS and web denial/restriction and fails closed", async () => {
  const noop = async () => {};
  const androidDenied = createPlatformCameraPermission({ os: "android", openSettings: noop, android: { check: async () => false, request: async () => "never_ask_again" } });
  assert.deepEqual(await androidDenied.check(), { status: "undetermined", canAskAgain: true });
  assert.deepEqual(await requestCamera(androidDenied), { status: "denied", canAskAgain: false });
  const androidRetry = createPlatformCameraPermission({ os: "android", openSettings: noop, android: { check: async () => false, request: async () => "denied" } });
  assert.deepEqual(await requestCamera(androidRetry), { status: "denied", canAskAgain: true });
  const iosRestricted = createPlatformCameraPermission({ os: "ios", openSettings: noop, ios: { checkCameraPermission: async () => "restricted", requestCameraPermission: async () => "restricted" } });
  assert.deepEqual(await iosRestricted.check(), { status: "restricted", canAskAgain: false });
  assert.deepEqual(await requestCamera(iosRestricted), { status: "restricted", canAskAgain: false });
  const iosNoBridge = createPlatformCameraPermission({ os: "ios", openSettings: noop });
  assert.deepEqual(await requestCamera(iosNoBridge), { status: "denied", canAskAgain: false });
  const webDenied = createPlatformCameraPermission({ os: "web", openSettings: noop, web: { query: async () => ({ state: "denied" }), getUserMedia: async () => { throw Object.assign(new Error(), { name: "NotAllowedError" }); } } });
  assert.deepEqual(await webDenied.check(), { status: "denied", canAskAgain: false });
  assert.deepEqual(await requestCamera(webDenied), { status: "denied", canAskAgain: false });
  const webRestricted = createPlatformCameraPermission({ os: "web", openSettings: noop, web: {} });
  assert.deepEqual(await requestCamera(webRestricted), { status: "restricted", canAskAgain: false });
  assert.deepEqual(await requestCamera(createReplayCameraPermission("granted")), { status: "granted", canAskAgain: false });
  assert.equal(parsePermission("restricted"), "restricted");
  assert.equal(parsePermission("bogus"), undefined);
});

test("no-camera board filters out camera Rifts and submits a pending non-camera proof instead of unearned approval", async () => {
  const provider = createReplayProvider({ sleep: async () => {} });
  const lens = createReplayLens();
  const board = (await provider.getQuestBoard()).value.rifts;
  assert.equal(board[0].proofKind, "camera");
  assert.deepEqual(boardRifts(board, true).map((r) => r.id), ["rift-floor"]);
  assert.equal(selectRift(board, { noCamera: true })?.id, "rift-floor");

  const home = await loadScreen("Home", provider, lens, noCameraTarget.params);
  assert.equal(home.kind, "ready");
  assert.equal(home.data.riftId, "rift-floor");
  assert.match(home.data.lines[0], /^Clear the floor/);

  const detail = await loadScreen("RiftWindow", provider, lens, { noCamera: true, riftId: home.data.riftId });
  assert.equal(detail.kind, "ready");
  assert.equal(detail.data.lines[0], "Clear the floor");
  assert.ok(detail.data.lines.includes("Housemate confirmation"));

  const receipt = await provider.submitProof({ riftId: "rift-floor", kind: "housemate" }, randomUUID());
  assert.ok(receipt.ok && receipt.value.status === "pending_verification");
  const result = await loadScreen("Result", provider, lens, { noCamera: true, riftId: "rift-floor", proofId: receipt.value.proofId });
  assert.equal(result.kind, "ready");
  assert.equal(result.data.lines[0], "Pending verification");
  assert.ok(!result.data.lines.some((l) => /Approved/.test(l)));
});

test("the no-camera path and Maestro flow clear a non-camera Rift without visiting the Lens", () => {
  assert.equal(grantedTarget.name, "Lens");
  const seen = [];
  let cur = noCameraTarget;
  while (cur.name !== "Result") {
    seen.push(cur.name);
    assert.equal(cur.params?.noCamera, true);
    cur = destination(cur.name, cur.params);
  }
  assert.deepEqual(seen, ["Home", "RiftWindow", "ActiveRift", "ProofCapture", "Judging"]);
  assert.ok(!seen.includes("Lens"));
  const flow = readFileSync("apps/mobile/.maestro/deny-camera-clear-rift.yaml", "utf8");
  for (const re of [/appId:\s*app\.rift\.mobile/, /camera:\s*deny/, /Allow camera/, /Play without the camera/, /Clear the floor/, /Pending verification/]) assert.match(flow, re);
});
