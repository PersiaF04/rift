import type { Effort, ProofKind, TaskType } from '../../../../../packages/rules/src/types.ts';
import type { Db } from '../../db/ports.ts';
import type { CustomQuest, CustomQuestStore } from './custom-quests.ts';

type QuestRow = { id: string; player_id: string; title: string; task_type: TaskType; effort: Effort; proof_kind: ProofKind; created_at: Date };
const COLUMNS = 'id, player_id, title, task_type, effort, proof_kind, created_at';
const fromRow = (r: QuestRow): CustomQuest => ({
  id: r.id, playerId: r.player_id, title: r.title, taskType: r.task_type, effort: r.effort, proofKind: r.proof_kind,
  createdAt: r.created_at.toISOString(),
});

/**
 * Postgres `CustomQuestStore` on `custom_quests`. UNIQUE (player_id, idempotency_key) settles a concurrent retry:
 * the loser's INSERT ... ON CONFLICT DO NOTHING waits for the winner to commit, and its next READ COMMITTED
 * statement sees that row, so every retry returns the first quest.
 */
export function createPgCustomQuestStore(db: Db): CustomQuestStore {
  return {
    async insertIdempotent(idempotencyKey, q) {
      const inserted = await db.query<QuestRow>(
        `INSERT INTO custom_quests (${COLUMNS}, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8)
         ON CONFLICT (player_id, idempotency_key) DO NOTHING RETURNING ${COLUMNS}`,
        [q.id, q.playerId, q.title, q.taskType, q.effort, q.proofKind, q.createdAt, idempotencyKey]);
      const row = inserted.rows[0] ?? (await db.query<QuestRow>(
        `SELECT ${COLUMNS} FROM custom_quests WHERE player_id = $1 AND idempotency_key = $2`, [q.playerId, idempotencyKey])).rows[0];
      return fromRow(row as QuestRow);
    },
    async listByPlayer(playerId) {
      const r = await db.query<QuestRow>(`SELECT ${COLUMNS} FROM custom_quests WHERE player_id = $1 ORDER BY created_at, id`, [playerId]);
      return r.rows.map(fromRow);
    },
  };
}
