import Constants from 'expo-constants';
import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';

import {
  createPlatformCameraPermission, createReplayCameraPermission, parsePermission,
  type CameraPermissionPort, type NativeCameraBridge,
} from '../lens/cameraPermission.ts';
import { createMemoryQueue, type UploadQueue } from '../lens/capture.ts';
import type { LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from './RiftProvider.ts';
import { createReplayLens } from './replay/ReplayLens.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { providers?: string; replayScenario?: string; cameraPermission?: string };
const nav = (globalThis as { navigator?: { permissions?: { query(d: { name: string }): Promise<{ state: string }> }; mediaDevices?: { getUserMedia(c: { video: boolean }): Promise<{ getTracks(): { stop(): void }[] }> } } }).navigator;
const openSettings = () => Linking.openSettings();

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario);
export const lens: LensDevice = createReplayLens(); // fake frames until the native camera module lands
export const proofQueue: UploadQueue = createMemoryQueue();
const override = parsePermission(extra.cameraPermission);
export const cameraPermission: CameraPermissionPort = override
  ? { ...createReplayCameraPermission(override), openSettings }
  : createPlatformCameraPermission({
    os: Platform.OS, openSettings,
    android: {
      check: () => PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA),
      request: () => PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA),
    },
    ios: (NativeModules.RiftCamera ?? NativeModules.ExponentCamera) as NativeCameraBridge | undefined,
    web: nav ? {
      query: nav.permissions ? () => nav.permissions!.query({ name: 'camera' }) : undefined,
      getUserMedia: nav.mediaDevices ? () => nav.mediaDevices!.getUserMedia({ video: true }) : undefined,
    } : undefined,
  });
