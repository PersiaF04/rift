import type { ApiError, ApiResult, ClaimResult, Household, IdempotencyKey, Rift } from '../../api/types.ts';
import { buildAuditQueue } from '../../audit/sample.ts';
import { firstClaim } from '../../house/rota.ts';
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
  const appeals = new Map<string, string>(); // proof id → its open appeal
  const findRift = (riftId: string) => recordings.board.rifts.find((r) => r.id === riftId);

  async function withHouse<T>(key: IdempotencyKey, run: (h: Household) => ApiResult<T>): Promise<ApiResult<T>> {
    const seen = applied.get(key);
    if (seen) return seen as ApiResult<T>;
    const base = await reply(() => (scenario === 'empty' ? null : household));
    if (!base.ok) return base;
    if (!base.value) return { ok: false, error: { kind: 'not_found' } };
    const res = run(base.value);
    if (res.ok) applied.set(key, res);
    return res;
  }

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
    claimSlot: (day, key) => withHouse<ClaimResult>(key, (h) => {
      const me = h.members.find((m) => m.id === h.me);
      if (!Number.isInteger(day) || day < 0 || day > 6 || !me) return { ok: false, error: { kind: 'invalid', message: 'Invalid claim' } };
      const existing = firstClaim(h.claims.filter((c) => c.day === day));
      if (existing && existing.memberId !== me.id) return { ok: true, value: { status: 'conflict', first: existing, household: h } };
      if (!h.claims.some((c) => c.day === day && c.memberId === me.id)) {
        household = { ...h, claims: [...h.claims, { day, memberId: me.id, name: me.name, at: new Date().toISOString() }] };
      }
      return { ok: true, value: { status: 'claimed', household } };
    }),
    swapSlot: (day, withMemberId, key) => withHouse(key, (h) => {
      const peer = h.members.find((m) => m.id === withMemberId);
      const owner = firstClaim(h.claims.filter((c) => c.day === day))?.memberId ?? h.members[day % h.members.length]?.id;
      if (!Number.isInteger(day) || day < 0 || day > 6 || !peer || peer.id === h.me || owner !== h.me) {
        return { ok: false, error: { kind: 'invalid', message: 'Invalid swap' } };
      }
      household = { ...h, claims: [...h.claims.filter((c) => c.day !== day), { day, memberId: peer.id, name: peer.name, at: new Date().toISOString() }] };
      return { ok: true, value: household };
    }),
  };
}
