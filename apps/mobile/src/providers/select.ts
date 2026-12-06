import type { RiftProvider } from './RiftProvider.ts';
import { createReplayProvider, type ReplayScenario } from './replay/ReplayProvider.ts';

const scenarios: readonly ReplayScenario[] = ['normal', 'empty', 'error', 'offline', 'slow', 'rejected'];

// RIFT_PROVIDERS picks the backend. Only `replay` exists until the API and contracts land,
// so it is also the default; an http provider joins this table then.
export function selectProvider(name: string | undefined, scenario: string | undefined): RiftProvider {
  const provider = name || 'replay';
  if (provider !== 'replay') throw new Error(`Unknown RIFT_PROVIDERS "${provider}"; available: replay`);
  const chosen = scenario || 'normal';
  if (!scenarios.includes(chosen as ReplayScenario)) {
    throw new Error(`Unknown RIFT_REPLAY_SCENARIO "${chosen}"; available: ${scenarios.join(', ')}`);
  }
  return createReplayProvider({ scenario: chosen as ReplayScenario });
}
