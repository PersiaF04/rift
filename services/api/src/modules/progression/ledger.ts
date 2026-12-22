import type { Queryable } from '../../db/ports.ts';

export type XpGrant = { proofId: string; playerId: string; xp: number; source: 'verdict' | 'appeal'; now: number };

/** Records the one XP grant a proof may ever have. Call inside a SERIALIZABLE tx; true only for the caller that paid. */
export async function grantOnce(tx: Queryable, g: XpGrant): Promise<boolean> {
  const ins = await tx.query(
    `INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, $3, $4, to_timestamp($5::float8 / 1000))
     ON CONFLICT (proof_id) DO NOTHING RETURNING proof_id`,
    [g.proofId, g.playerId, g.xp, g.source, g.now],
  );
  return ins.rows.length === 1;
}
