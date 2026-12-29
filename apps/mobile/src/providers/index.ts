import AsyncStorage from '@react-native-async-storage/async-storage';
import { Camera } from 'expo-camera';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Linking } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import { billingModeFor, type BillingMode } from '../billing/mode.ts';
import type { ArTracker } from '../lens/anchor.ts';
import { createArRuntime } from '../lens/arRuntime.ts';
import { loadNativeArBridge } from '../lens/nativeAr.ts';
import {
  createExpoCameraPermission, createReplayCameraPermission, parsePermission,
  type CameraPermissionPort,
} from '../lens/cameraPermission.ts';
import { createMemoryQueue, type UploadQueue } from '../lens/capture.ts';
import type { LensDevice } from '../lens/redact.ts';
import { keyValueBoardStorage, type BoardStorage } from '../quests/boardCache.ts';
import type { RiftProvider } from './RiftProvider.ts';
import { createReplayLens, createReplayTracker } from './replay/ReplayLens.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; providers?: string; replayScenario?: string; cameraPermission?: string };
const openSettings = () => Linking.openSettings();

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario, {
  apiUrl: extra.apiUrl || process.env.EXPO_PUBLIC_API_URL, newKey: createKeyFactory(randomUUID),
});
export const billingMode: BillingMode = billingModeFor(extra.providers);
const replayLens = createReplayLens(); // fake frames until the native camera module lands
const runtime = createArRuntime({
  bridge: loadNativeArBridge(), baseReadDevice: replayLens.readDevice,
  replay: { tracker: createReplayTracker(), enabled: (extra.providers || 'http') === 'replay' },
});
export const lens: LensDevice = { ...replayLens, readDevice: runtime.readDevice };
export const arTracker: ArTracker = runtime.tracker;
export const proofQueue: UploadQueue = createMemoryQueue();
export const boardStorage: BoardStorage = keyValueBoardStorage(AsyncStorage);
const override = parsePermission(extra.cameraPermission);
export const cameraPermission: CameraPermissionPort = override
  ? { ...createReplayCameraPermission(override), openSettings }
  : createExpoCameraPermission(Camera, openSettings);
