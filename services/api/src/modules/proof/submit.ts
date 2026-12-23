import { randomUUID } from 'node:crypto';
import { checkAttestation, type AttestationMode, type AttestationVerifier } from './attestation.ts';
import { rateLimitedResponse, type RateLimitGuard, type RateLimitResponse } from '../../limits/http.ts';
import type { NonceDeps } from './nonce.ts';
import { consumeNonce } from './nonce.ts';
import { checkRedactionReceipt, type RedactionCheck } from './redaction-receipt.ts';
import type { RateLimiter } from './rate-limit.ts';
import type { JudgeJob, ProofReceipt, ProofRecord, ProofSubmission } from './types.ts';

export type SubmitError =
  | { kind: 'rate_limited'; retryAfterSeconds: number; response: RateLimitResponse }
  | { kind: 'nonce_invalid' }
  | { kind: 'attestation_failed'; reason: string }
  | { kind: 'duplicate_frame' }
  | { kind: 'redaction_unverified'; reason: Exclude<RedactionCheck, { ok: true }>['reason'] };

export type SubmitResult = { ok: true; receipt: ProofReceipt } | { ok: false; error: SubmitError };
export type OutboxRow = { topic: string; payload: Record<string, unknown>; createdAt: number };
type CommitResult = { ok: true; proof: ProofRecord } | { ok: false; reason: 'nonce_invalid' | 'duplicate_frame' };

/** The record's frame hashes; a store rejects the commit if any already backs another proof. */
export const frameHashes = (r: Pick<ProofRecord, 'beforeSha256' | 'afterSha256'>): string[] =>
  [r.beforeSha256, r.afterSha256].filter((h): h is string => typeof h === 'string');

/** Port: atomic SERIALIZABLE intake commit (frame-hash check + nonce consume + proof insert + job + outbox). */
export interface ProofIntakeStore {
  findByKey(playerId: string, idempotencyKey: string): Promise<ProofRecord | null>;
  commitSubmission(record: ProofRecord, job: JudgeJob, consume: () => Promise<boolean>): Promise<CommitResult>;
}

export function createMemoryIntakeStore() {
  const proofs = new Map<string, ProofRecord>(), byKey = new Map<string, string>(), frames = new Map<string, string>();
  const jobs: JudgeJob[] = [], outbox: OutboxRow[] = [];
  let lock = Promise.resolve();
  const keyOf = (p: string, k: string) => `${p}\0${k}`;

  const store: ProofIntakeStore = {
    async findByKey(p, k) { const id = byKey.get(keyOf(p, k)); return id ? proofs.get(id) ?? null : null; },
    commitSubmission(record, job, consume) {
      const run = async (): Promise<CommitResult> => {
        const hit = byKey.get(keyOf(record.playerId, record.idempotencyKey));
        if (hit) return { ok: true, proof: proofs.get(hit)! };
        if (frameHashes(record).some((h) => frames.has(h))) return { ok: false, reason: 'duplicate_frame' };
        if (!(await consume())) return { ok: false, reason: 'nonce_invalid' };
        proofs.set(record.id, { ...record });
        for (const h of frameHashes(record)) frames.set(h, record.id);
        byKey.set(keyOf(record.playerId, record.idempotencyKey), record.id);
        jobs.push({ ...job });
        outbox.push({ topic: 'proof.submitted', payload: { proofId: record.id, jobId: job.id }, createdAt: record.createdAt });
        return { ok: true, proof: record };
      };
      const next = lock.then(run, run);
      lock = next.then(() => undefined, () => undefined);
      return next;
    },
  };
  return { store, proofs, jobs, outbox };
}

/** The device the request came from; the guard keys its per-device bucket on it. */
export type SubmitDevice = { installId: string; attestedDeviceId?: string };

export type SubmitDeps = {
  intake: ProofIntakeStore; nonces: NonceDeps; verifier: AttestationVerifier;
  /** Defaults to `production`, which rejects placeholder attestations and unbound payloads. */
  attestationMode?: AttestationMode; now: () => number; newId?: () => string;
} & (
  /** Production: the Redis token buckets of `POST /proofs` (limits/policy.ts). */
  | { guard: RateLimitGuard; rateLimiter?: never }
  /** In-memory limiter for single-process tests and local runs. */
  | { rateLimiter: RateLimiter; guard?: never }
);

const PROOF_ROUTE = 'POST /proofs';

async function checkRate(deps: SubmitDeps, playerId: string, device: SubmitDevice = { installId: playerId }): Promise<RateLimitResponse | undefined> {
  if (deps.guard) return deps.guard({ route: PROOF_ROUTE, playerId, ...device });
  const rl = deps.rateLimiter.allow(playerId);
  return rl.ok ? undefined : rateLimitedResponse(rl.retryAfterSeconds);
}

/** Checks that need no write, in order: distinct frames, attestation, redaction receipt. The nonce is not spent. */
async function refuse(deps: SubmitDeps, req: ProofSubmission): Promise<SubmitError | null> {
  const binding = { nonce: req.nonce, riftId: req.riftId, beforeSha256: req.beforeSha256, afterSha256: req.afterSha256 };
  if (req.beforeSha256 !== undefined && req.beforeSha256 === req.afterSha256) return { kind: 'duplicate_frame' };
  const att = await checkAttestation({ verifier: deps.verifier, mode: deps.attestationMode ?? 'production' }, req.attestation, binding);
  if (!att.ok) return { kind: 'attestation_failed', reason: att.reason };
  const redaction = checkRedactionReceipt(req);
  return redaction.ok ? null : { kind: 'redaction_unverified', reason: redaction.reason };
}

export async function submitProof(
  deps: SubmitDeps, playerId: string, idempotencyKey: string, req: ProofSubmission,
  device?: SubmitDevice,
): Promise<SubmitResult> {
  const denied = await checkRate(deps, playerId, device);
  if (denied) return { ok: false, error: { kind: 'rate_limited', retryAfterSeconds: denied.body.retryAfterSeconds, response: denied } };
  const existing = await deps.intake.findByKey(playerId, idempotencyKey);
  if (existing) return { ok: true, receipt: { proofId: existing.id, status: 'pending_verification' } };
  const refused = await refuse(deps, req);
  if (refused) return { ok: false, error: refused };

  const id = (deps.newId ?? randomUUID)(), createdAt = deps.now();
  const { nonce, attestation: _, redaction: _r, ...fields } = req;
  const record: ProofRecord = { ...fields, id, playerId, idempotencyKey, status: 'pending_verification', createdAt };
  const job: JudgeJob = { id: (deps.newId ?? randomUUID)(), proofId: id, skipOnDevice: false, createdAt };
  const res = await deps.intake.commitSubmission(record, job, () => consumeNonce(deps.nonces, playerId, req.riftId, nonce));
  if (!res.ok) return { ok: false, error: { kind: res.reason } };
  return { ok: true, receipt: { proofId: res.proof.id, status: 'pending_verification' } };
}
