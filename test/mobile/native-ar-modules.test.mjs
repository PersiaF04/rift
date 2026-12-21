import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const moduleDir = resolve(import.meta.dirname, "../../apps/mobile/modules/rift-ar");

test("Expo module manifest registers the native RiftAr iOS module", () => {
  const manifest = JSON.parse(readFileSync(resolve(moduleDir, "expo-module.config.json"), "utf8"));
  assert.ok(manifest.platforms.includes("apple"));
  assert.deepEqual(manifest.apple.modules, ["RiftArModule"]);
});

test("iOS ARKit module implements RiftAr locatePlane and readTelemetry with hardware checks", () => {
  const podspec = readFileSync(resolve(moduleDir, "ios/RiftAr.podspec"), "utf8");
  assert.match(podspec, /s\.name\s*=\s*'RiftAr'/);
  assert.match(podspec, /'ARKit'/);

  const swift = readFileSync(resolve(moduleDir, "ios/RiftArModule.swift"), "utf8");
  for (const token of [
    'Name("RiftAr")',
    'AsyncFunction("locatePlane")',
    'AsyncFunction("readTelemetry")',
    "ARWorldTrackingConfiguration.isSupported",
    "ARPlaneAnchor",
    "AVCaptureDevice.authorizationStatus",
    "ProcessInfo.processInfo.thermalState",
    "UIDevice.current.batteryLevel",
  ]) {
    assert.ok(swift.includes(token), `RiftArModule.swift missing ${token}`);
  }
});
