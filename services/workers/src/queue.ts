import { randomUUID } from 'node:crypto';

export type QueueJob = {
  id: string; proofId: string; taskType: string; skipOnDevice: boolean;
  beforeRef?: string; afterRef?: string; onDeviceScore?: number;
};
export type ClaimedJob = { job: QueueJob; leaseToken: string; attempts: number };

/** Port: Postgres-backed queue (`FOR UPDATE SKIP LOCKED`) with lease-safe ack/fail. */
export interface JobQueue {
  enqueue(job: QueueJob): Promise<void>;
  claim(): Promise<ClaimedJob | null>;
  ack(jobId: string, leaseToken: string): Promise<boolean>;
  fail(jobId: string, leaseToken: string, backoffMs: number): Promise<boolean>;
}

type Row = { job: QueueJob; runAfter: number; lockedUntil: number; leaseToken: string | null; attempts: number; acked: boolean };

export function createMemoryJobQueue(opts: { now: () => number; visibilityMs: number; newLease?: () => string; maxAttempts?: number }) {
  const rows: Row[] = [];
  const findLease = (id: string, lease: string) => rows.find((r) => r.job.id === id && !r.acked && r.leaseToken === lease);
  const queue: JobQueue = {
    async enqueue(job) { rows.push({ job: { ...job }, runAfter: opts.now(), lockedUntil: 0, leaseToken: null, attempts: 0, acked: false }); },
    async claim() {
      const t = opts.now(), cap = opts.maxAttempts ?? Infinity;
      const row = rows.find((r) => !r.acked && r.runAfter <= t && r.lockedUntil <= t && r.attempts < cap);
      if (!row) return null;
      row.leaseToken = (opts.newLease ?? randomUUID)();
      row.lockedUntil = t + opts.visibilityMs;
      row.attempts += 1;
      return { job: { ...row.job }, leaseToken: row.leaseToken, attempts: row.attempts };
    },
    async ack(id, lease) { const r = findLease(id, lease); if (!r) return false; r.acked = true; return true; },
    async fail(id, lease, backoffMs) {
      const r = findLease(id, lease);
      if (!r) return false;
      r.leaseToken = null; r.lockedUntil = 0; r.runAfter = opts.now() + backoffMs;
      return true;
    },
  };
  return { queue, rows };
}
