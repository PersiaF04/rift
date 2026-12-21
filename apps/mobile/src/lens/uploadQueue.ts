import type { ApiError, IdempotencyKey, ProofReceipt, Surface } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { sealProof, submitProof, type Attest } from './proof.ts';
import { isRedacted, redact, type Frame, type LensDevice, type Region } from './redact.ts';

// S5/S6 before/after capture and offline upload queue: only verified-redacted frames ever enter
// the queue, and every retry reuses the action's original idempotency key with a fresh server nonce.
export type QueuedProof = { idempotencyKey: IdempotencyKey; riftId: string; before: Frame; after: Frame; queuedAt: string; attempts: number };
export interface ProofQueueStore {
  list(): Promise<QueuedProof[]>;
  put(item: QueuedProof): Promise<void>;
  remove(key: IdempotencyKey): Promise<void>;
}
export type ProofQueueDeps = { provider: RiftProvider; store: ProofQueueStore; now?: () => Date; attest?: Attest };
export type CaptureOutcome = { frame: Frame; surface?: Surface; redacted: Region[] };
export type RejectReason = 'unredacted' | 'out_of_order' | 'seal_failed';
export type SubmitOutcome =
  | { kind: 'sent'; key: IdempotencyKey; receipt: ProofReceipt }
  | { kind: 'queued'; key: IdempotencyKey; error: ApiError }
  | { kind: 'failed'; key: IdempotencyKey; error: ApiError }
  | { kind: 'rejected'; key: IdempotencyKey; reason: RejectReason };
export type FlushReport = {
  sent: { key: IdempotencyKey; riftId: string; receipt: ProofReceipt }[];
  kept: { key: IdempotencyKey; riftId: string; error: ApiError }[];
  dropped: { key: IdempotencyKey; riftId: string; reason: string }[];
};

const retryable = (e: ApiError) => e.kind === 'offline' || e.kind === 'unavailable' || e.kind === 'rate_limited';

export function createMemoryProofQueueStore(): ProofQueueStore {
  const items = new Map<IdempotencyKey, QueuedProof>();
  return {
    list: async () => [...items.values()].map((i) => ({ ...i })),
    put: async (item) => { items.set(item.idempotencyKey, { ...item }); },
    remove: async (key) => { items.delete(key); },
  };
}

export async function captureRedacted(lens: LensDevice): Promise<CaptureOutcome | null> {
  try { return await redact(await lens.capture(), lens.detect); } catch { return null; }
}

type Attempt = { kind: 'sent'; receipt: ProofReceipt } | { kind: 'error'; error: ApiError } | { kind: 'rejected'; reason: RejectReason };

async function attemptUpload(
  { provider, now = () => new Date(), attest }: ProofQueueDeps,
  { riftId, before, after, key }: { riftId: string; before: Frame; after: Frame; key: IdempotencyKey },
): Promise<Attempt> {
  if (!isRedacted(before) || !isRedacted(after)) return { kind: 'rejected', reason: 'unredacted' };
  if (Date.parse(after.capturedAt) < Date.parse(before.capturedAt)) return { kind: 'rejected', reason: 'out_of_order' };
  const nonce = await provider.getProofNonce(riftId);
  if (!nonce.ok) return { kind: 'error', error: nonce.error };
  const proof = await sealProof({ riftId, nonce: nonce.value, before, after, now: now(), attest });
  if (!proof) return { kind: 'rejected', reason: 'seal_failed' };
  const res = await submitProof(provider, proof, key);
  return res.ok ? { kind: 'sent', receipt: res.value } : { kind: 'error', error: res.error };
}

export async function submitOrQueue(
  deps: ProofQueueDeps,
  input: { riftId: string; before: Frame; after: Frame; key: IdempotencyKey },
): Promise<SubmitOutcome> {
  const res = await attemptUpload(deps, input);
  if (res.kind === 'sent') return { kind: 'sent', key: input.key, receipt: res.receipt };
  if (res.kind === 'rejected') return { kind: 'rejected', key: input.key, reason: res.reason };
  if (!retryable(res.error)) return { kind: 'failed', key: input.key, error: res.error };
  const queuedAt = (deps.now?.() ?? new Date()).toISOString();
  await deps.store.put({ idempotencyKey: input.key, riftId: input.riftId, before: input.before, after: input.after, queuedAt, attempts: 1 });
  return { kind: 'queued', key: input.key, error: res.error };
}

export async function flushProofQueue(deps: ProofQueueDeps): Promise<FlushReport> {
  const report: FlushReport = { sent: [], kept: [], dropped: [] };
  for (const item of await deps.store.list()) {
    const res = await attemptUpload(deps, { riftId: item.riftId, before: item.before, after: item.after, key: item.idempotencyKey });
    if (res.kind === 'sent') {
      await deps.store.remove(item.idempotencyKey);
      report.sent.push({ key: item.idempotencyKey, riftId: item.riftId, receipt: res.receipt });
    } else if (res.kind === 'error' && retryable(res.error)) {
      await deps.store.put({ ...item, attempts: item.attempts + 1 });
      report.kept.push({ key: item.idempotencyKey, riftId: item.riftId, error: res.error });
      if (res.error.kind === 'offline') break;
    } else {
      await deps.store.remove(item.idempotencyKey);
      report.dropped.push({ key: item.idempotencyKey, riftId: item.riftId, reason: res.kind === 'rejected' ? res.reason : res.error.kind });
    }
  }
  return report;
}
