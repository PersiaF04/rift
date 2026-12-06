import { withIdempotency } from "../../idempotency.ts";
import type { Actor, Deps } from "./deps.ts";

export type ConfirmResult =
  | { ok: true; confirmationId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "already_confirmed" };

/**
 * Records one housemate's answer on a proof. Records only: judging and appeals are the proof issue's job.
 * Any unique violation (same confirmer twice, or a second decisive "confirmed") is the normal
 * "already confirmed by someone" answer (ON CONFLICT DO NOTHING), never a retry. The doer cannot confirm their own work.
 */
export async function recordConfirmation(
  d: Deps,
  a: Actor & { slotId: string; proofId: string; kind: "spot_check" | "housemate_confirm"; outcome: "confirmed" | "questioned"; key: string },
) {
  return withIdempotency<ConfirmResult>(d.db, `rota.confirm:${a.playerId}`, a.key, async (tx) => {
    const s = (await tx.query<{ owner_id: string | null; household_id: string }>(
      "SELECT s.owner_id, w.household_id FROM rota_slots s JOIN rota_weeks w ON w.id = s.week_id WHERE s.id=$1 FOR UPDATE OF s", [a.slotId])).rows[0];
    if (!s) return { ok: false, reason: "not_found" } as const;
    const m = await tx.query("SELECT 1 FROM members WHERE household_id=$1 AND player_id=$2", [s.household_id, a.playerId]);
    if (m.rowCount === 0 || s.owner_id === a.playerId) return { ok: false, reason: "forbidden" } as const;
    const id = d.newId();
    const ins = await tx.query(
      "INSERT INTO confirmations (id, household_id, slot_id, proof_id, kind, confirmer_id, outcome, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",
      [id, s.household_id, a.slotId, a.proofId, a.kind, a.playerId, a.outcome, d.now()],
    );
    return ins.rowCount === 0 ? ({ ok: false, reason: "already_confirmed" } as const) : ({ ok: true, confirmationId: id } as const);
  });
}
