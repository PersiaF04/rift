import Constants from 'expo-constants';

import type { LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from './RiftProvider.ts';
import { createReplayLens } from './replay/ReplayLens.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; providers?: string; replayScenario?: string };

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario, {
  apiUrl: extra.apiUrl || process.env.EXPO_PUBLIC_API_URL,
});
export const lens: LensDevice = createReplayLens(); // fake frames until the native camera module lands
