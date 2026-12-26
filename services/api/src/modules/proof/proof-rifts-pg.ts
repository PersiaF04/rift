import type { Queryable } from '../../db/ports.ts';

/** The Rift each proof in `proofs` (services/api/db/proof.sql) was for, keyed by proof id; unknown ids are left out. */
export function createPgProofRifts(db: Queryable): (proofIds: string[]) => Promise<Map<string, string>> {
  return async (proofIds) => {
    const { rows } = await db.query('SELECT id, rift_id FROM proofs WHERE id = ANY($1::text[])', [proofIds]);
    return new Map(rows.map((r) => [String(r.id), String(r.rift_id)]));
  };
}

/** Proof id to Rift title, through a Rift id to title lookup (the chore catalogue); a Rift with no title is left out. */
export function proofRiftTitles(
  rifts: (proofIds: string[]) => Promise<Map<string, string>>,
  titleOf: () => Promise<ReadonlyMap<string, string>>,
): (proofIds: string[]) => Promise<Map<string, string>> {
  return async (proofIds) => {
    const [byProof, titles] = await Promise.all([rifts(proofIds), titleOf()]);
    const out = new Map<string, string>();
    for (const [proofId, riftId] of byProof) { const t = titles.get(riftId); if (t) out.set(proofId, t); }
    return out;
  };
}
