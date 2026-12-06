// Redaction audit (E14.R3): sample on-device redaction output for review and track the
// failure rate. Pure functions only. An audit row carries redaction metadata, never frame
// data: frames never leave the phone unredacted (AGENTS.md, data inventory).

export type RedactionVerdict = 'passed' | 'failed';
export type RegionKind = 'face' | 'text' | 'screen' | 'document';
export type RedactionRegion = { kind: RegionKind; x: number; y: number; width: number; height: number };

export type ProofRedaction = { id: string; redactionVerdict: RedactionVerdict; regions: readonly RedactionRegion[]; ts: string };

export type AuditRow = {
  proofId: string;
  verdict: RedactionVerdict;
  regionCount: number;
  regionKinds: Partial<Record<RegionKind, number>>;
  ts: string;
};

export const AUDIT_SEED = 0x52494654; // "RIFT"
export const AUDIT_RATE = 0.05;

// FNV-1a over seed and id with a murmur3 finalizer, scaled to [0, 1). A record's draw depends only on its id, so the
// subset is the same on every run and does not shift when records arrive in another order.
function draw(id: string, seed: number): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

export function sampleForAudit(records: readonly ProofRedaction[], rate: number, seed = AUDIT_SEED): ProofRedaction[] {
  if (!(rate >= 0 && rate <= 1)) throw new RangeError(`Audit rate must be between 0 and 1, got ${rate}`);
  return records.filter((r) => draw(r.id, seed) < rate);
}

// Share of records whose on-device redaction failed; null when there is nothing to measure.
export function failureRate(records: readonly ProofRedaction[]): number | null {
  if (records.length === 0) return null;
  return records.filter((r) => r.redactionVerdict === 'failed').length / records.length;
}

// Builds the row field by field so nothing else on the record (a frame, an image URI) can leak in.
export function toAuditRow(record: ProofRedaction): AuditRow {
  const regionKinds: Partial<Record<RegionKind, number>> = {};
  for (const { kind } of record.regions) regionKinds[kind] = (regionKinds[kind] ?? 0) + 1;
  return { proofId: record.id, verdict: record.redactionVerdict, regionCount: record.regions.length, regionKinds, ts: record.ts };
}

// `local_only`: no worker consumes the queue yet (the audit worker is a follow-up), so rows
// stay on the device. It becomes `delivered` once a worker acks them.
export type AuditQueue = { delivery: 'local_only'; rate: number; failureRate: number | null; rows: AuditRow[] };

export function buildAuditQueue(records: readonly ProofRedaction[], rate = AUDIT_RATE, seed = AUDIT_SEED): AuditQueue {
  return { delivery: 'local_only', rate, failureRate: failureRate(records), rows: sampleForAudit(records, rate, seed).map(toAuditRow) };
}
