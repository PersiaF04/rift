import Constants from 'expo-constants';

import type { RiftProvider } from './RiftProvider.ts';
import { selectProvider } from './select.ts';

const extra = (Constants.expoConfig?.extra ?? {}) as { providers?: string; replayScenario?: string };

export const provider: RiftProvider = selectProvider(extra.providers, extra.replayScenario);
