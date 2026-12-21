import { AsyncLocalStorage } from 'node:async_hooks';
import type { Db, Queryable, Row } from '../../db/ports.ts';
import type { NonceStore } from './nonce.ts';
import { frameHashes, type ProofIntakeStore } from './submit.ts';
import type { ProofRecord } from './types.ts';

const COLS = 'id, player_id, rift_id, task_type, effort, idempotency_key, before_ref, after_ref, on_device_score, status, created_at';

const toRecord = (r: Row): ProofRecord => {
  const rec: ProofRecord = {
    id: String(r.id), playerId: String(r.player_id), riftId: String(r.rift_id), taskType: r.task_type as ProofRecord['taskType'],
    effort: Number(r.effort) as ProofRecord['effort'], idempotencyKey: String(r.idempotency_key),
    status: r.status as ProofRecord['status'], createdAt: new Date(r.created_at as string).getTime(),
  };
  if (r.before_ref != null) rec.beforeRef = String(r.before_ref);
  if (r.after_ref != null) rec.afterRef = String(r.after_ref);
  if (r.on_device_score != null) rec.onDeviceScore = Number(r.on_device_score);
  return rec;
};

const byKey = async (q: Queryable, playerId: string, key: string) => {
  const { rows } = await q.query(`SELECT ${COLS} FROM proofs WHERE player_id = $1 AND idempotency_key = $2`, [playerId, key]);
  return rows[0] ? toRecord(rows[0]) : null;
};

/**
 * Postgres proof intake (services/api/db/proof.sql, proof_frames.sql). The frame-hash check, nonce
 * consume, proof insert, frame rows, judge job and outbox row commit in one SERIALIZABLE transaction:
 * the nonce store joins the open intake transaction, so a rolled-back intake never burns a nonce. Concurrent duplicates either fail
 * serialization (40001, retried by the Db) and replay the winner; UNIQUE (player_id, idempotency_key)
 * is the backstop.
 */
export function createPgProofIntake(db: Db): { intake: ProofIntakeStore; nonces: NonceStore } {
  const current = new AsyncLocalStorage<Queryable>();
  const q = (): Queryable => current.getStore() ?? db;

  const nonces: NonceStore = {
    // READ COMMITTED + per-player advisory lock: statements after the lock see every earlier commit, so the
    // count is exact, and different players never conflict (SERIALIZABLE predicate locks made them abort).
    insert: (value, rec, cap, now) => db.tx(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [rec.playerId]);
      const { rows } = await tx.query(
        'SELECT count(*)::int AS n, min(expires_at) AS oldest FROM nonces WHERE player_id = $1 AND used_at IS NULL AND expires_at > $2',
        [rec.playerId, new Date(now)]);
      if (Number(rows[0]?.n ?? 0) >= cap) return { ok: false as const, oldestExpiresAt: new Date(rows[0]!.oldest as string).getTime() };
      await tx.query('INSERT INTO nonces (value, player_id, rift_id, expires_at, used_at) VALUES ($1, $2, $3, $4, $5)',
        [value, rec.playerId, rec.riftId, new Date(rec.expiresAt), rec.usedAt === null ? null : new Date(rec.usedAt)]);
      return { ok: true as const };
    }, { isolation: 'READ COMMITTED' }),
    async prune(now) {
      return (await db.query('DELETE FROM nonces WHERE expires_at <= $1', [new Date(now)])).rowCount ?? 0;
    },
    async consume(value, playerId, riftId, now) {
      const at = new Date(now);
      const res = await q().query(
        'UPDATE nonces SET used_at = $4 WHERE value = $1 AND player_id = $2 AND rift_id = $3 AND used_at IS NULL AND expires_at > $4',
        [value, playerId, riftId, at]);
      return (res.rowCount ?? 0) === 1;
    },
  };

  const intake: ProofIntakeStore = {
    findByKey: (playerId, key) => byKey(db, playerId, key),
    async commitSubmission(record, job, consume) {
      return db.tx((tx) => current.run(tx, async () => {
        const hit = await byKey(tx, record.playerId, record.idempotencyKey);
        if (hit) return { ok: true as const, proof: hit };
        const hashes = frameHashes(record);
        const dup = hashes.length ? await tx.query('SELECT 1 FROM proof_frames WHERE sha256 = ANY($1)', [hashes]) : { rows: [] };
        if (dup.rows.length) return { ok: false as const, reason: 'duplicate_frame' as const };
        if (!(await consume())) return { ok: false as const, reason: 'nonce_invalid' as const };
        const at = new Date(record.createdAt);
        await tx.query(`INSERT INTO proofs (${COLS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`, [
          record.id, record.playerId, record.riftId, record.taskType, record.effort, record.idempotencyKey,
          record.beforeRef ?? null, record.afterRef ?? null, record.onDeviceScore ?? null, record.status, at]);
        for (const h of hashes) await tx.query('INSERT INTO proof_frames (sha256, proof_id) VALUES ($1, $2)', [h, record.id]);
        await tx.query('INSERT INTO jobs (id, proof_id, skip_device, run_after) VALUES ($1, $2, $3, $4)',
          [job.id, job.proofId, job.skipOnDevice, at]);
        await tx.query('INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3)',
          ['proof.submitted', JSON.stringify({ proofId: record.id, jobId: job.id }), at]);
        return { ok: true as const, proof: record };
      }), { isolation: 'SERIALIZABLE' });
    },
  };
  return { intake, nonces };
}
