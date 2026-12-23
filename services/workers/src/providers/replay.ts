import type { RouterVendor } from '../router/modelRouter.ts';
import { createReplayRecallVendors } from '../recall/keeper.ts';
import type { VendorConfig, VendorVerdict } from '../router/vendors.ts';

export type ReplayRecording = Record<string, VendorVerdict>;

const DEFAULT_CFG: VendorConfig = { timeoutMs: 2000, failureThreshold: 3, cooldownMs: 30_000 };

/** Builds a cheapest-first replay vendor list from recorded verdicts (zero network). */
export function createReplayVendors(recordings: ReplayRecording, config: VendorConfig = DEFAULT_CFG): RouterVendor[] {
  const entries = Object.assign(Object.create(null), recordings) as ReplayRecording;
  return [{
    config,
    vendor: {
      id: 'replay-vision',
      costCents: 1,
      async judge(req) {
        if (!Object.prototype.hasOwnProperty.call(entries, req.proofId)) {
          return { approved: false, confidence: 0, reason: 'missing_recording' };
        }
        return entries[req.proofId] ?? { approved: false, confidence: 0, reason: 'missing_recording' };
      },
    },
  }];
}

/** Selects proof worker providers from RIFT_PROVIDERS (defaults to replay; unknown names throw). */
export function selectProofProviders(name: string | undefined, recordings: ReplayRecording): RouterVendor[] {
  const provider = name || 'replay';
  if (provider !== 'replay') throw new Error(`Unknown RIFT_PROVIDERS "${provider}"; available: replay`);
  return createReplayVendors(recordings);
}

/** Selects Recall vendors (questions, speech to text, judge) from RIFT_PROVIDERS; defaults to replay. */
export function selectRecallProviders(name: string | undefined, recordings: Parameters<typeof createReplayRecallVendors>[0]) {
  const provider = name || 'replay';
  if (provider !== 'replay') throw new Error(`Unknown RIFT_PROVIDERS "${provider}"; available: replay`);
  return createReplayRecallVendors(recordings);
}
