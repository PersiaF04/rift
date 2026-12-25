import type { ApiError, IdempotencyKey, ProofNonce, ProofReceipt } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { sealProof, submitProof, type Attest, type Proof } from './proof.ts';
import { isRedacted, redact, type Frame, type LensDevice, type Region } from './redact.ts';

// S5/S6 before/after capture and offline upload queue. Raw frames never enter the queue or reach the provider.
export type CapturedFrame = { frame: Frame; redacted: Region[] };
export type QueuedProof = { proof: Proof; key: IdempotencyKey; queuedAt: string };
export interface UploadQueue { enqueue(item: QueuedProof): void; list(): readonly QueuedProof[]; remove(key: IdempotencyKey): void }
export type SealResult =
  | { ok: true; queued: false; receipt: ProofReceipt }
  | { ok: true; queued: true }
  | { ok: false; kind: 'redaction_failed' | 'offline' | 'invalid' | 'unavailable' };

const isTransient = (e: ApiError) => e.kind === 'offline' || e.kind === 'unavailable' || e.kind === 'rate_limited';

export function createMemoryQueue(): UploadQueue {
  const items = new Map<IdempotencyKey, QueuedProof>();
  return {
    enqueue: (item) => { if (!items.has(item.key)) items.set(item.key, item); },
    list: () => [...items.values()],
    remove: (key) => { items.delete(key); },
  };
}

export async function captureStep(lens: LensDevice): Promise<CapturedFrame | null> {
  try {
    const scan = await redact(await lens.capture(), lens.detect);
    return scan ? { frame: scan.frame, redacted: scan.redacted } : null;
  } catch { return null; }
}

type SealInput = { riftId: string; before: Frame | null; after: Frame | null; provider: RiftProvider; queue: UploadQueue; key: IdempotencyKey; now?: Date; nonce?: ProofNonce; attest?: Attest };

type Failed = Extract<SealResult, { ok: false }>;

// Both frames must exist and be redacted before anything else runs, so an unredacted frame never reaches the network.
const redactedPair = (before: Frame | null, after: Frame | null): [Frame, Frame] | null =>
  before && after && isRedacted(before) && isRedacted(after) ? [before, after] : null;

/** The caller's nonce while it is unexpired, else a new one from the server. */
async function freshNonce(provider: RiftProvider, riftId: string, now: Date, nonce?: ProofNonce): Promise<ProofNonce | Failed> {
  if (nonce && Date.parse(nonce.expiresAt) > now.getTime()) return nonce;
  const res = await provider.getProofNonce(riftId);
  if (res.ok) return res.value;
  return { ok: false, kind: res.error.kind === 'offline' ? 'offline' : 'unavailable' };
}

/** Sends the sealed proof; a transient failure queues it under the same key for flushQueue. */
async function sendOrQueue(provider: RiftProvider, queue: UploadQueue, proof: Proof, key: IdempotencyKey, now: Date): Promise<SealResult> {
  const sent = await submitProof(provider, proof, key);
  if (sent.ok) return { ok: true, queued: false, receipt: sent.value };
  if (isTransient(sent.error)) { queue.enqueue({ proof, key, queuedAt: now.toISOString() }); return { ok: true, queued: true }; }
  return { ok: false, kind: sent.error.kind === 'invalid' ? 'invalid' : 'unavailable' };
}

export async function sealAndSend({ riftId, before, after, provider, queue, key, now = new Date(), nonce, attest }: SealInput): Promise<SealResult> {
  const frames = redactedPair(before, after);
  if (!frames) return { ok: false, kind: 'redaction_failed' };
  const activeNonce = await freshNonce(provider, riftId, now, nonce);
  if ('ok' in activeNonce) return activeNonce;
  const proof = await sealProof({ riftId, nonce: activeNonce, before: frames[0], after: frames[1], now, attest });
  if (!proof) return { ok: false, kind: 'invalid' };
  return sendOrQueue(provider, queue, proof, key, now);
}

export type SentProof = { riftId: string; receipt: ProofReceipt };

export async function flushQueue(provider: RiftProvider, queue: UploadQueue): Promise<{ sent: SentProof[]; pending: number; dropped: number }> {
  const sent: SentProof[] = [];
  let dropped = 0;
  for (const item of queue.list()) {
    const r = await submitProof(provider, item.proof, item.key);
    if (r.ok) { queue.remove(item.key); sent.push({ riftId: item.proof.riftId, receipt: r.value }); } else if (!isTransient(r.error)) { queue.remove(item.key); dropped++; }
  }
  return { sent, pending: queue.list().length, dropped };
}

// S6 -> S7 params: carry the id the server returned so S8 and its appeal address this proof.
export const judgingParams = (riftId: string, receipt?: ProofReceipt): { riftId: string; proofId?: string } =>
  receipt ? { riftId, proofId: receipt.proofId } : { riftId };

// After a flush, S7 opens on the Rift on screen if its proof was sent, else on the latest sent proof with its own Rift.
export function flushedJudgingParams(sent: readonly SentProof[], riftId: string): { riftId: string; proofId?: string } | undefined {
  const pick = [...sent].reverse().find((s) => s.riftId === riftId) ?? sent.at(-1);
  return pick ? judgingParams(pick.riftId, pick.receipt) : undefined;
}

export function captureSummary(step: CapturedFrame | null, label: string): string {
  if (!step) return `${label}: not captured`;
  return `${label}: ready (${step.redacted.length ? `hidden on this phone: ${step.redacted.map((r) => r.kind).join(', ')}` : 'nothing private in view'})`;
}
