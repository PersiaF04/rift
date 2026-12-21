import type { ApiError, ApiResult, IdempotencyKey, LinkedService, Rift } from '../../api/types.ts';
import { buildAuditQueue } from '../../audit/sample.ts';
import type { RiftProvider } from '../RiftProvider.ts';
import { recordings as defaults, type Recordings } from './recordings.ts';

// `scenario` lets every designed state be reached with no backend:
// normal, empty board, server error, offline, slow responses (shows loading), or a rejected proof.
export type ReplayScenario = 'normal' | 'empty' | 'error' | 'offline' | 'slow' | 'rejected';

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
  let services = (recordings.linkedServices ?? []).map((s) => ({ ...s }));
  let profile = recordings.profile;
  const appeals = new Map<string, string>(); // proof id → its open appeal
  const findRift = (riftId: string) => recordings.board.rifts.find((r) => r.id === riftId);
  const updateService = async (id: string, key: IdempotencyKey, patch: (s: LinkedService) => LinkedService): Promise<ApiResult<LinkedService>> => {
    const res = await once(key, () => {
      const i = services.findIndex((s) => s.id === id);
      return i < 0 ? null : (services[i] = patch(services[i]));
    });
    return res.ok && !res.value ? { ok: false, error: { kind: 'not_found' } } : (res as ApiResult<LinkedService>);
  };

  return {
    getQuestBoard: () => reply(() => (scenario === 'empty' ? { ...recordings.board, rifts: [] } : recordings.board)),
    async getRift(riftId) {
      const found = await reply(() => findRift(riftId));
      return found.ok && !found.value ? { ok: false, error: { kind: 'not_found' } } : (found as ApiResult<Rift>);
    },
    acceptRift: (riftId, key) => once(key, () => ({ riftId, startedAt: new Date().toISOString() })),
    getProofNonce: (riftId) => reply(() => ({ value: `replay-${riftId}-${++sequence}`, expiresAt: new Date(Date.now() + 300_000).toISOString() })),
    submitProof: (_proof, key) => once(key, () => ({ proofId: `proof-${++sequence}`, status: 'pending_verification' as const })),
    getVerdict: (proofId) => reply(() => (scenario === 'rejected'
      ? { proofId, ...recordings.rejection, appealId: appeals.get(proofId) } : { proofId, ...recordings.verdict })),
    appeal: (proofId, key) => once(key, () => {
      const appealId = appeals.get(proofId) ?? `appeal-${++sequence}`;
      appeals.set(proofId, appealId);
      return { appealId, proofId };
    }),
    getStatus: () => reply(() => recordings.status),
    auditQueue: () => reply(() => buildAuditQueue(recordings.redactions, auditRate)),
    getHousehold: () => reply(() => (scenario === 'empty' ? null : household)),
    setChatOptIn: (on, key) => once(key, () => (household = { ...household, chatOptIn: on })),
    getLinkedServices: () => reply(() => (scenario === 'empty' ? [] : services.map((s) => ({ ...s })))),
    connectService: (id, key) => updateService(id, key, (s) => ({ ...s, status: 'connected', handle: s.handle ?? 'persia', note: undefined })),
    disconnectService: (id, key) => updateService(id, key, (s) => ({ id: s.id, name: s.name, status: 'disconnected' })),
    getProfile: () => reply(() => (scenario === 'empty' ? null : profile)),
    saveProfile: (input, key) => once(key, () => (profile = { ...profile, ...input })),
  };
}
