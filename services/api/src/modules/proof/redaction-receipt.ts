import type { ProofSubmission } from './types.ts';

// Intake refuses a camera proof unless the phone vouches that on-device redaction ran and passed
// on exactly the frames it is submitting (E14.R1). Checked before the nonce is spent, so a phone
// whose redaction failed can retry. Pure: no I/O.

export type RedactionCheck =
  | { ok: true }
  | { ok: false; reason: 'receipt_missing' | 'redaction_not_passed' | 'bad_region_count' | 'frame_mismatch' };

const MAX_REGIONS = 64; // more boxes than any real scene; a larger count is a malformed receipt

export function checkRedactionReceipt(req: Pick<ProofSubmission, 'redaction' | 'beforeSha256' | 'afterSha256'>): RedactionCheck {
  const r: unknown = req.redaction;
  if (typeof r !== 'object' || r === null) return { ok: false, reason: 'receipt_missing' };
  const { verdict, regionCount, beforeSha256, afterSha256 } = r as Record<string, unknown>;
  if (verdict !== 'passed') return { ok: false, reason: 'redaction_not_passed' };
  if (!Number.isInteger(regionCount) || (regionCount as number) < 0 || (regionCount as number) > MAX_REGIONS) {
    return { ok: false, reason: 'bad_region_count' };
  }
  // The receipt names the frames it covers; they must be the frames the attestation signed.
  if (beforeSha256 !== req.beforeSha256 || afterSha256 !== req.afterSha256) return { ok: false, reason: 'frame_mismatch' };
  return { ok: true };
}
