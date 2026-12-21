import { planWeek, weekIndexOf, type Chore } from '@rift/rules';
import { withIdempotency } from '../../idempotency.ts';
import type { Actor, Deps } from './deps.ts';

/** Effort weights are config the product owner can retune without touching the algorithm. */
export const DEFAULT_CHORES: readonly Chore[] = [
  { id: 'kitchen', effort: 3 }, { id: 'bathroom', effort: 3 }, { id: 'bins', effort: 1 },
  { id: 'floors', effort: 2 }, { id: 'laundry', effort: 2 }, { id: 'shopping', effort: 2 },
];

export type GenerateResult = { created: boolean; assignments: Record<string, string> } | { created: false; reason: 'no_members' };

/**
 * Idempotent on UNIQUE (household_id, week_start): a repeat or racing call inserts nothing and returns created=false.
 * Cumulative effort of earlier weeks feeds planWeek, so fairness is by effort, not count.
 */
export async function generateWeek(d: Deps, a: { householdId: string; weekStart: string; chores?: readonly Chore[] }): Promise<GenerateResult> {
  const chores = a.chores ?? DEFAULT_CHORES;
  return d.db.tx(async (tx) => {
    const h = await tx.query<{ closed_at: Date | null }>('SELECT closed_at FROM households WHERE id=$1 FOR SHARE', [a.householdId]);
    if (!h.rows[0] || h.rows[0].closed_at) return { created: false, reason: 'no_members' } as const;
    const members = (await tx.query<{ player_id: string }>('SELECT player_id FROM members WHERE household_id=$1', [a.householdId])).rows.map((r) => r.player_id);
    if (members.length === 0) return { created: false, reason: 'no_members' } as const;
    const weekId = d.newId();
    const ins = await tx.query(
      'INSERT INTO rota_weeks (id, household_id, week_start, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (household_id, week_start) DO NOTHING',
      [weekId, a.householdId, a.weekStart, d.now()],
    );
    if ((ins.rowCount ?? 0) === 0) return { created: false, assignments: {} };
    const past = await tx.query<{ owner_id: string; total: string }>(
      'SELECT s.owner_id, SUM(s.effort) AS total FROM rota_slots s JOIN rota_weeks w ON w.id = s.week_id WHERE w.household_id=$1 AND w.week_start < $2 AND s.owner_id IS NOT NULL GROUP BY s.owner_id',
      [a.householdId, a.weekStart],
    );
    const loads = Object.fromEntries(members.map((m) => [m, Number(past.rows.find((r) => r.owner_id === m)?.total ?? 0)]));
    const assignments = planWeek({ members, chores, loads, weekIndex: weekIndexOf(a.weekStart) }) as Record<string, string>;
    for (const c of chores) {
      await tx.query("INSERT INTO rota_slots (id, week_id, chore_id, effort, owner_id, status) VALUES ($1,$2,$3,$4,$5,'assigned')", [d.newId(), weekId, c.id, c.effort, assignments[c.id]]);
    }
    return { created: true, assignments };
  });
}

export type ClaimResult =
  | { ok: true }
  | { ok: false; reason: 'already_claimed'; by: string | null }
  | { ok: false; reason: 'forbidden' | 'not_found' };

/**
 * Isolation: READ COMMITTED + SELECT ... FOR UPDATE on the slot row, so a second claimer waits and sees the winner.
 * Backstop: the partial unique index claims_one_active (one unreleased claim per slot).
 */
export async function claimSlot(d: Deps, a: Actor & { slotId: string; key: string }) {
  return withIdempotency<ClaimResult>(d.db, `rota.claim:${a.playerId}`, a.key, async (tx) => {
    const ref = await tx.query<{ household_id: string }>('SELECT w.household_id FROM rota_slots s JOIN rota_weeks w ON w.id = s.week_id WHERE s.id=$1', [a.slotId]);
    const householdId = ref.rows[0]?.household_id;
    if (!householdId) return { ok: false, reason: 'not_found' } as const;
    await tx.query('SELECT 1 FROM households WHERE id=$1 FOR SHARE', [householdId]);
    const s = await tx.query<{ status: string; owner_id: string | null }>('SELECT status, owner_id FROM rota_slots WHERE id=$1 FOR UPDATE', [a.slotId]);
    const slot = s.rows[0];
    if (!slot) return { ok: false, reason: 'not_found' } as const;
    const m = await tx.query('SELECT 1 FROM members WHERE household_id=$1 AND player_id=$2', [householdId, a.playerId]);
    if ((m.rowCount ?? 0) === 0) return { ok: false, reason: 'forbidden' } as const;
    const taken = async () => {
      const by = slot.owner_id ?? (await tx.query<{ player_id: string }>('SELECT player_id FROM claims WHERE slot_id=$1 AND released_at IS NULL', [a.slotId])).rows[0]?.player_id ?? null;
      return { ok: false, reason: 'already_claimed', by } as const;
    };
    if (slot.status !== 'open') return taken();
    const ins = await tx.query(
      'INSERT INTO claims (id, slot_id, player_id, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (slot_id) WHERE released_at IS NULL DO NOTHING',
      [d.newId(), a.slotId, a.playerId, d.now()],
    );
    if ((ins.rowCount ?? 0) === 0) return taken();
    await tx.query("UPDATE rota_slots SET owner_id=$2, status='assigned' WHERE id=$1", [a.slotId, a.playerId]);
    return { ok: true } as const;
  });
}
