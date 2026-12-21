import Constants from 'expo-constants';
import { Linking } from 'react-native';

import { createReplayCameraPermission, parsePermission, type CameraPermissionPort } from '../lens/cameraPermission.ts';
import type { LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from './RiftProvider.ts';
import { createReplayLens } from './replay/ReplayLens.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { providers?: string; replayScenario?: string; cameraPermission?: string };

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario);
export const lens: LensDevice = createReplayLens(); // fake frames until the native camera module lands
export const cameraPermission: CameraPermissionPort = {
  ...createReplayCameraPermission(parsePermission(extra.cameraPermission) ?? 'granted'),
  openSettings: () => Linking.openSettings(),
};
