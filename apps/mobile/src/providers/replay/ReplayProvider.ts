import type { ApiError, ApiResult, IdempotencyKey } from '../../api/types.ts';
import { buildAuditQueue } from '../../audit/sample.ts';
import type { RiftProvider } from '../RiftProvider.ts';
import { recordings as defaults, type Recordings } from './recordings.ts';

// `scenario` lets every designed state be reached with no backend:
// normal, empty board, server error, offline, or slow responses (shows loading).
export type ReplayScenario = 'normal' | 'empty' | 'error' | 'offline' | 'slow';

type Options = {
  scenario?: ReplayScenario;
  recordings?: Recordings;
  auditRate?: number;
  sleep?: (ms: number) => Promise<void>;
};

const failures: Partial<Record<ReplayScenario, ApiError>> = { error: { kind: 'unavailable' }, offline: { kind: 'offline' } };

export function createReplayProvider({ scenario = 'normal', recordings = defaults, auditRate, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: Options = {}): RiftProvider {
  const applied = new Map<IdempotencyKey, ApiResult<unknown>>();
  let sequence = 0;

  async function reply<T>(value: () => T): Promise<ApiResult<T>> {
    await sleep(scenario === 'slow' ? 1500 : 150);
    const error = failures[scenario];
    return error ? { ok: false, error } : { ok: true, value: value() };
  }

  // Same key, same result: a retried action replays the first answer instead of applying twice.
  async function once<T>(key: IdempotencyKey, value: () => T): Promise<ApiResult<T>> {
    const seen = applied.get(key);
    if (seen) return seen as ApiResult<T>;
    const result = await reply(value);
    if (result.ok) applied.set(key, result);
    return result;
  }

  let household = recordings.household;
  const findRift = (riftId: string) => recordings.board.rifts.find((r) => r.id === riftId);

  return {
    getQuestBoard: () => reply(() => (scenario === 'empty' ? { ...recordings.board, rifts: [] } : recordings.board)),
    async getRift(riftId) {
      const rift = findRift(riftId);
      return rift ? reply(() => rift) : { ok: false, error: { kind: 'not_found' } };
    },
    acceptRift: (riftId, key) => once(key, () => ({ riftId, startedAt: new Date().toISOString() })),
    getProofNonce: (riftId) => reply(() => ({ value: `replay-${riftId}-${++sequence}`, expiresAt: new Date(Date.now() + 300_000).toISOString() })),
    submitProof: (_proof, key) => once(key, () => ({ proofId: `proof-${++sequence}`, status: 'pending_verification' as const })),
    getVerdict: (proofId) => reply(() => ({ proofId, ...recordings.verdict })),
    appeal: (proofId, key) => once(key, () => ({ appealId: `appeal-${++sequence}`, proofId })),
    getStatus: () => reply(() => recordings.status),
    auditQueue: () => reply(() => buildAuditQueue(recordings.redactions, auditRate)),
    getHousehold: () => reply(() => (scenario === 'empty' ? null : household)),
    setChatOptIn: (on, key) => once(key, () => (household = { ...household, chatOptIn: on })),
  };
}
