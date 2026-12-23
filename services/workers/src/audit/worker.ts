// Redaction audit worker consumer (E14.R3, #83): validates metadata-only AuditRow batches,
// dedupes on proofId, commits to an injected store, and acks the queue only after commit.

export type RedactionVerdict = 'passed' | 'failed';
export type RegionKind = 'face' | 'text' | 'screen' | 'document';
export type AuditRow = {
  proofId: string;
  verdict: RedactionVerdict;
  regionCount: number;
  regionKinds: Partial<Record<RegionKind, number>>;
  ts: string;
};
export type AuditJob = { messageId: string; rows: readonly unknown[] };
export type AuditCommitResult = { inserted: number; duplicates: number };
export type BatchOutcome = {
  messageId: string;
  accepted: number;
  inserted: number;
  duplicates: number;
  rejected: number;
  failedVerdicts: number;
};

export interface AuditStore {
  commitRows(rows: readonly AuditRow[]): Promise<AuditCommitResult>;
  listRows?(from: Date, to: Date): Promise<readonly AuditRow[]>;
}
export interface AuditQueueConsumer {
  poll(): Promise<AuditJob | null>;
  ack(messageId: string): Promise<void>;
  nack(messageId: string, reason: string): Promise<void>;
}

const FORBIDDEN_KEY = /frame|image|pixel|uri|blob|base64|bytes|data/i;
const VALID_KINDS = new Set<string>(['face', 'text', 'screen', 'document']);
const isNonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

export function sanitizeAuditRow(input: unknown): AuditRow | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (Object.keys(raw).some((k) => FORBIDDEN_KEY.test(k))) return null;
  if (typeof raw.proofId !== 'string' || raw.proofId.trim().length === 0) return null;
  if (raw.verdict !== 'passed' && raw.verdict !== 'failed') return null;
  if (!isNonNegInt(raw.regionCount)) return null;
  if (typeof raw.ts !== 'string' || !Number.isFinite(Date.parse(raw.ts))) return null;
  if (!raw.regionKinds || typeof raw.regionKinds !== 'object' || Array.isArray(raw.regionKinds)) return null;
  const regionKinds: Partial<Record<RegionKind, number>> = {};
  for (const [k, v] of Object.entries(raw.regionKinds as Record<string, unknown>)) {
    if (!VALID_KINDS.has(k) || !isNonNegInt(v)) return null;
    regionKinds[k as RegionKind] = v;
  }
  return { proofId: raw.proofId, verdict: raw.verdict, regionCount: raw.regionCount, regionKinds, ts: raw.ts };
}

export function dedupeByProofId(rows: readonly AuditRow[]): { unique: AuditRow[]; batchDuplicates: number } {
  const seen = new Set<string>();
  const unique = rows.filter((r) => !seen.has(r.proofId) && (seen.add(r.proofId), true));
  return { unique, batchDuplicates: rows.length - unique.length };
}

export function createRedactionAuditWorker(deps: {
  queue: AuditQueueConsumer;
  store: AuditStore;
  onBatch?: (outcome: BatchOutcome) => void;
}) {
  const { queue, store, onBatch } = deps;
  async function tick(): Promise<BatchOutcome | null> {
    const job = await queue.poll();
    if (!job) return null;
    if (!Array.isArray(job.rows)) {
      await queue.nack(job.messageId, 'invalid_payload');
      return { messageId: job.messageId, accepted: 0, inserted: 0, duplicates: 0, rejected: 1, failedVerdicts: 0 };
    }
    const sanitized: AuditRow[] = [];
    let rejected = 0;
    for (const item of job.rows) {
      const row = sanitizeAuditRow(item);
      if (row) sanitized.push(row);
      else rejected++;
    }
    if (rejected > 0) {
      await queue.nack(job.messageId, 'rejected_invalid_or_leaky_row');
      return { messageId: job.messageId, accepted: 0, inserted: 0, duplicates: 0, rejected, failedVerdicts: 0 };
    }
    const { unique, batchDuplicates } = dedupeByProofId(sanitized);
    let committed: AuditCommitResult;
    try { committed = unique.length > 0 ? await store.commitRows(unique) : { inserted: 0, duplicates: 0 }; }
    catch (err) { await queue.nack(job.messageId, err instanceof Error ? err.message : 'commit_failed'); throw err; }
    await queue.ack(job.messageId);
    const outcome: BatchOutcome = {
      messageId: job.messageId, accepted: unique.length, inserted: committed.inserted,
      duplicates: batchDuplicates + committed.duplicates, rejected: 0,
      failedVerdicts: unique.filter((r) => r.verdict === 'failed').length,
    };
    onBatch?.(outcome);
    return outcome;
  }
  async function run(signal: AbortSignal, pollMs = 50): Promise<void> {
    while (!signal.aborted) if (!(await tick()) && !signal.aborted) await new Promise((r) => setTimeout(r, pollMs));
  }
  return { tick, run };
}

export function createMemoryAuditStore(): AuditStore & { listRows(from: Date, to: Date): Promise<readonly AuditRow[]> } {
  const byId = new Map<string, AuditRow>();
  return {
    async commitRows(rows) {
      let inserted = 0; let duplicates = 0;
      for (const row of rows) {
        if (byId.has(row.proofId)) { duplicates++; continue; }
        byId.set(row.proofId, row);
        inserted++;
      }
      return { inserted, duplicates };
    },
    async listRows(from, to) {
      const [lo, hi] = [from.getTime(), to.getTime()];
      return [...byId.values()].filter((r) => { const t = Date.parse(r.ts); return t >= lo && t <= hi; })
        .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    },
  };
}
