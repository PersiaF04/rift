import type { RiftProvider } from './RiftProvider.ts';
import { createHttpProvider, type HttpProviderOptions } from './http/HttpProvider.ts';
import { createReplayProvider, type ReplayScenario } from './replay/ReplayProvider.ts';

const scenarios: readonly ReplayScenario[] = ['normal', 'empty', 'error', 'offline', 'slow', 'rejected', 'cancelled', 'account_exists'];

export type ProviderOptions = { apiUrl?: string; fetch?: HttpProviderOptions['fetch']; newKey?: HttpProviderOptions['newKey'] };

// RIFT_PROVIDERS picks the backend: `http` is the default (reads EXPO_PUBLIC_API_URL);
// `replay` stays behind RIFT_PROVIDERS=replay for tests and offline use only.
export function selectProvider(name: string | undefined, scenario: string | undefined, options: ProviderOptions = {}): RiftProvider {
  const provider = name || 'http';
  if (provider === 'http') return createHttpProvider({ baseUrl: options.apiUrl, fetch: options.fetch, newKey: options.newKey });
  if (provider !== 'replay') throw new Error(`Unknown RIFT_PROVIDERS "${provider}"; available: http, replay`);
  const chosen = scenario || 'normal';
  if (!scenarios.includes(chosen as ReplayScenario)) {
    throw new Error(`Unknown RIFT_REPLAY_SCENARIO "${chosen}"; available: ${scenarios.join(', ')}`);
  }
  return createReplayProvider({ scenario: chosen as ReplayScenario });
}
