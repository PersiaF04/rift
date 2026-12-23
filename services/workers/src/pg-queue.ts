import { randomUUID } from 'node:crypto';
import type { Db } from '../../api/src/db/ports.ts';
import type { ClaimedJob, JobQueue } from './queue.ts';

/** `maxAttempts` parks a job once claimed that many times: it stays un-acked (dead-lettered) and its
 *  proof stays pending verification, never rejected. Find parked jobs with `attempts >= cap AND acked_at IS NULL`. */
export type PgQueueOpts = { now?: () => number; visibilityMs: number; newLease?: () => string; maxAttempts?: number };

/**
 * Postgres `JobQueue` over the `jobs` table (services/api/db/proof.sql). `claim` is one short
 * READ COMMITTED statement with `FOR UPDATE SKIP LOCKED`: concurrent workers get different rows, a
 * crashed worker's job is redelivered once `locked_until` passes, and each claim gets a fresh lease
 * token. `ack` and `fail` match on that token, so a stale worker is a no-op. Never held across a model call.
 */
export function createPgJobQueue(db: Db, opts: PgQueueOpts): JobQueue {
  const now = () => new Date((opts.now ?? Date.now)());
  return {
    async enqueue(job) {
      await db.query(
        'INSERT INTO jobs (id, proof_id, skip_device, run_after) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
        [job.id, job.proofId, job.skipOnDevice, now()]);
    },
    async claim(): Promise<ClaimedJob | null> {
      const t = now(), lease = (opts.newLease ?? randomUUID)();
      const { rows } = await db.query(
        `WITH next AS (
           SELECT id FROM jobs WHERE acked_at IS NULL AND run_after <= $1 AND (locked_until IS NULL OR locked_until <= $1)
             AND ($4::int IS NULL OR attempts < $4)
           ORDER BY run_after, id LIMIT 1 FOR UPDATE SKIP LOCKED)
         UPDATE jobs j SET lease_token = $2, locked_until = $3, attempts = j.attempts + 1
         FROM next, proofs p WHERE j.id = next.id AND p.id = j.proof_id
         RETURNING j.id, j.proof_id, j.skip_device, j.attempts, p.task_type, p.before_ref, p.after_ref, p.on_device_score`,
        [t, lease, new Date(t.getTime() + opts.visibilityMs), opts.maxAttempts ?? null]);
      const r = rows[0];
      if (!r) return null;
      return {
        leaseToken: lease, attempts: Number(r.attempts),
        job: {
          id: String(r.id), proofId: String(r.proof_id), taskType: String(r.task_type), skipOnDevice: Boolean(r.skip_device),
          ...(r.before_ref != null ? { beforeRef: String(r.before_ref) } : {}),
          ...(r.after_ref != null ? { afterRef: String(r.after_ref) } : {}),
          ...(r.on_device_score != null ? { onDeviceScore: Number(r.on_device_score) } : {}),
        },
      };
    },
    async ack(id, lease) {
      const res = await db.query('UPDATE jobs SET acked_at = $3 WHERE id = $1 AND lease_token = $2 AND acked_at IS NULL', [id, lease, now()]);
      return (res.rowCount ?? 0) === 1;
    },
    async fail(id, lease, backoffMs) {
      const res = await db.query(
        'UPDATE jobs SET lease_token = NULL, locked_until = NULL, run_after = $3 WHERE id = $1 AND lease_token = $2 AND acked_at IS NULL',
        [id, lease, new Date(now().getTime() + backoffMs)]);
      return (res.rowCount ?? 0) === 1;
    },
  };
}
