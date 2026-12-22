import {
  ApiErrorSchema,
  IdempotencyKeySchema,
  NonceIssueResponseSchema,
  ProofSchema,
} from '@rift/contracts';

import { isIdempotencyKey } from './idempotency.ts';
import type { ApiError, IdempotencyKey, ProofNonce, Verdict } from './types.ts';

// Maps a wire-format `@rift/contracts` error payload into the mobile ApiError union.
export function parseContractError(raw: unknown): ApiError {
  const parsed = ApiErrorSchema.safeParse(raw);
  if (!parsed.success) return { kind: 'unavailable' };
  const err = parsed.data;
  switch (err.code) {
    case 'rate_limited':
      return { kind: 'rate_limited', retryAfterSeconds: err.retryAfterSeconds };
    case 'not_found':
      return { kind: 'not_found' };
    case 'vendor_unavailable':
      return { kind: 'unavailable' };
    default:
      return { kind: 'invalid', message: err.message };
  }
}

export function parseContractNonce(raw: unknown): ProofNonce | null {
  const parsed = NonceIssueResponseSchema.safeParse(raw);
  if (!parsed.success) return null;
  return { value: parsed.data.nonce, expiresAt: parsed.data.expiresAt };
}

export function parseContractVerdict(raw: unknown): Verdict | null {
  const parsed = ProofSchema.safeParse(raw);
  if (!parsed.success) return null;
  const proof = parsed.data;
  switch (proof.state) {
    case 'pending':
      return { proofId: proof.id, status: 'pending_verification' };
    case 'approved': {
      const rankUp = proof.award.rankAfter !== proof.award.rankBefore ? proof.award.rankAfter : undefined;
      return { proofId: proof.id, status: 'approved', xpAwarded: proof.award.amount, ...(rankUp ? { rankUp } : {}) };
    }
    case 'rejected':
      return { proofId: proof.id, status: 'rejected', reason: proof.verdict.reason, appealable: true };
    case 'appealed':
      return { proofId: proof.id, status: 'rejected', reason: proof.priorVerdict.reason, appealable: true, appealId: proof.id };
  }
}

export function parseContractIdempotencyKey(value: string): IdempotencyKey | null {
  if (!IdempotencyKeySchema.safeParse(value).success || !isIdempotencyKey(value)) return null;
  return value;
}
