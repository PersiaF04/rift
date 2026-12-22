import { Camera } from 'expo-camera';
import Constants from 'expo-constants';
import { Linking } from 'react-native';

import type { ArTracker } from '../lens/anchor.ts';
import {
  createExpoCameraPermission, createReplayCameraPermission, parsePermission,
  type CameraPermissionPort,
} from '../lens/cameraPermission.ts';
import { createMemoryQueue, type UploadQueue } from '../lens/capture.ts';
import type { LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from './RiftProvider.ts';
import { createReplayLens, createReplayTracker } from './replay/ReplayLens.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { providers?: string; replayScenario?: string; cameraPermission?: string };
const openSettings = () => Linking.openSettings();

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario);
export const lens: LensDevice = createReplayLens(); // fake frames until the native camera module lands
export const arTracker: ArTracker = createReplayTracker();
export const proofQueue: UploadQueue = createMemoryQueue();
const override = parsePermission(extra.cameraPermission);
export const cameraPermission: CameraPermissionPort = override
  ? { ...createReplayCameraPermission(override), openSettings }
  : createExpoCameraPermission(Camera, openSettings);
