import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  boardRifts, createExpoCameraPermission, createReplayCameraPermission, grantedTarget,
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

test("Expo camera permission port maps native grant, denial, restriction and fails closed, and app.json declares permissions", async () => {
  const noop = async () => {};
  const granted = createExpoCameraPermission({
    getCameraPermissionsAsync: async () => ({ status: "undetermined", canAskAgain: true, granted: false }),
    requestCameraPermissionsAsync: async () => ({ status: "granted", canAskAgain: false, granted: true }),
  }, noop);
  assert.deepEqual(await granted.check(), { status: "undetermined", canAskAgain: true });
  assert.deepEqual(await requestCamera(granted), { status: "granted", canAskAgain: false });
  const denied = createExpoCameraPermission({
    getCameraPermissionsAsync: async () => ({ status: "denied", canAskAgain: false, granted: false }),
    requestCameraPermissionsAsync: async () => ({ status: "denied", canAskAgain: true, granted: false }),
  }, noop);
  assert.deepEqual(await denied.check(), { status: "denied", canAskAgain: false });
  assert.deepEqual(await requestCamera(denied), { status: "denied", canAskAgain: true });
  const restricted = createExpoCameraPermission({
    getCameraPermissionsAsync: async () => ({ status: "restricted", canAskAgain: false, granted: false }),
    requestCameraPermissionsAsync: async () => ({ status: "restricted", canAskAgain: false, granted: false }),
  }, noop);
  assert.deepEqual(await requestCamera(restricted), { status: "restricted", canAskAgain: false });
  const broken = createExpoCameraPermission({
    getCameraPermissionsAsync: async () => { throw new Error("boom"); },
    requestCameraPermissionsAsync: async () => { throw new Error("boom"); },
  }, noop);
  assert.deepEqual(await requestCamera(broken), { status: "denied", canAskAgain: true });
  assert.deepEqual(await requestCamera(createReplayCameraPermission("granted")), { status: "granted", canAskAgain: false });
  assert.equal(parsePermission("restricted"), "restricted");
  assert.equal(parsePermission("bogus"), undefined);

  const cfg = JSON.parse(readFileSync("apps/mobile/app.json", "utf8")).expo;
  assert.ok(cfg.ios?.infoPlist?.NSCameraUsageDescription, "iOS camera usage description declared");
  assert.ok(cfg.android?.permissions?.includes("android.permission.CAMERA"), "Android CAMERA permission declared");
});

test("no-camera board filters out camera Rifts and submits a pending non-camera proof instead of unearned approval", async () => {
  const provider = createReplayProvider({ sleep: async () => {} });
  const lens = createReplayLens();
  const board = (await provider.getQuestBoard()).value.rifts;
  assert.equal(board[0].proofKind, "camera");
  assert.deepEqual(boardRifts(board, true).map((r) => r.id), ["rift-floor"]);
  assert.equal(selectRift(board, { noCamera: true })?.id, "rift-floor");
  assert.equal(selectRift(board, { riftId: "rift-sink" })?.id, "rift-sink");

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

test("CameraPrimingScreen frames S2 in SystemPanel with the denial as an alert strip and one primary in the footer", () => {
  const screen = readFileSync("apps/mobile/src/screens/CameraPrimingScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel\b[^>]*kicker=\{t\('cameraPriming\.kicker'\)\}/);
  assert.match(en, /'cameraPriming\.kicker':\s*'LENS \/\/ CAMERA ACCESS'/);
  assert.match(screen, /accessibilityRole="alert"[^>]*style=\{\[styles\.alert, \{ borderLeftColor: color\.danger \}\]\}/);
  assert.equal((screen.match(/<PrimaryButton\b/g) ?? []).length, 1, "one primary per screen");
  assert.doesNotMatch(screen, /<Button label=/, "every other action is secondary");
  const footer = screen.indexOf("<ActionFooter>");
  assert.ok(footer > screen.lastIndexOf("</SystemPanel>"), "actions sit below the panel in the thumb zone");
  assert.ok(screen.indexOf("<PrimaryButton") > footer);
});
