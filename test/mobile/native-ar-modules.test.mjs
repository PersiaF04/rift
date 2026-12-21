import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const moduleDir = resolve(import.meta.dirname, "../../apps/mobile/modules/rift-ar");

test("Expo module manifest registers the native RiftAr iOS and Android modules", () => {
  const manifest = JSON.parse(readFileSync(resolve(moduleDir, "expo-module.config.json"), "utf8"));
  assert.ok(manifest.platforms.includes("apple") && manifest.platforms.includes("android"));
  assert.deepEqual(manifest.apple.modules, ["RiftArModule"]);
  assert.deepEqual(manifest.android.modules, ["app.rift.ar.RiftArModule"]);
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

test("Android ARCore module implements RiftAr locatePlane and readTelemetry with hardware checks", () => {
  const gradle = readFileSync(resolve(moduleDir, "android/build.gradle"), "utf8");
  assert.match(gradle, /com\.google\.ar:core:/);

  const kt = readFileSync(resolve(moduleDir, "android/src/main/java/app/rift/ar/RiftArModule.kt"), "utf8");
  for (const token of [
    'Name("RiftAr")',
    'AsyncFunction("locatePlane")',
    'AsyncFunction("readTelemetry")',
    "ArCoreApk.getInstance()",
    "Plane::class.java",
    "Manifest.permission.CAMERA",
    "PowerManager.THERMAL_STATUS_SEVERE",
    "BatteryManager.BATTERY_PROPERTY_CAPACITY",
  ]) {
    assert.ok(kt.includes(token), `RiftArModule.kt missing ${token}`);
  }
});
