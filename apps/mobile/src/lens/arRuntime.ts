import type { ArTracker } from './anchor.ts';
import type { CameraPermissionPort } from './cameraPermission.ts';
import type { DeviceReading } from './gates.ts';
import { createNativeArTracker, createNativeDeviceReader, type NativeArBridge } from './nativeAr.ts';

// Builds the production AR tracker and device reader (E2.R3, E2.R4). No bridge means a non-AR phone:
// the tracker finds nothing and the reading says so, so the Lens shows the 2D overlay, never a fake plane.
// Replay mode (RIFT_PROVIDERS=replay without the native module) keeps the replay doubles.
export function createArRuntime(input: {
  bridge: NativeArBridge | null;
  baseReadDevice: () => Promise<DeviceReading>;
  replay: { tracker: ArTracker; enabled: boolean };
  permission?: Pick<CameraPermissionPort, 'check'>;
}): { tracker: ArTracker; readDevice(): Promise<DeviceReading> } {
  const { bridge, baseReadDevice, replay, permission } = input;
  const cameraFlag = async (): Promise<Pick<DeviceReading, 'cameraGranted'>> =>
    permission ? { cameraGranted: (await permission.check().catch(() => ({ status: 'denied' }))).status === 'granted' } : {};
  if (bridge) {
    const telemetry = createNativeDeviceReader(bridge);
    return {
      tracker: createNativeArTracker(bridge),
      readDevice: async () => ({ ...(await baseReadDevice()), ...(await telemetry()), ...(await cameraFlag()) }),
    };
  }
  if (replay.enabled) {
    return { tracker: replay.tracker, readDevice: async () => ({ ...(await baseReadDevice()), arSupported: true, ...(await cameraFlag()) }) };
  }
  return {
    tracker: { locate: async () => null },
    readDevice: async () => ({ ...(await baseReadDevice()), arSupported: false, ...(await cameraFlag()) }),
  };
}
