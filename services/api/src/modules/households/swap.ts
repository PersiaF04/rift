import { withIdempotency } from '../../idempotency.ts';
import type { Actor, Deps } from './deps.ts';

export const SWAP_TTL_MS = 48 * 3600 * 1000;

type Slot = { id: string; owner_id: string | null; status: string; household_id: string };
const SLOTS = 'SELECT s.id, s.owner_id, s.status, w.household_id FROM rota_slots s JOIN rota_weeks w ON w.id = s.week_id WHERE s.id = ANY($1::uuid[]) ORDER BY s.id FOR UPDATE OF s';

export type SwapResult =
  | { ok: true; swapId: string }
  | { ok: false; reason: 'forbidden' | 'not_found' | 'stale' | 'expired' };

/** `mine` is the proposer's slot; `theirs` belongs to a housemate. Nothing moves until they accept. */
export async function proposeSwap(d: Deps, a: Actor & { mine: string; theirs: string; key: string }) {
  return withIdempotency<SwapResult>(d.db, `rota.swap.propose:${a.playerId}`, a.key, async (tx) => {
    const rows = (await tx.query<Slot>(SLOTS, [[a.mine, a.theirs]])).rows;
    const mine = rows.find((r) => r.id === a.mine);
    const theirs = rows.find((r) => r.id === a.theirs);
    if (a.mine === a.theirs || !mine || !theirs) return { ok: false, reason: 'not_found' } as const;
    if (mine.household_id !== theirs.household_id || mine.owner_id !== a.playerId || !theirs.owner_id || theirs.owner_id === a.playerId) return { ok: false, reason: 'forbidden' } as const;
    if (mine.status !== 'assigned' || theirs.status !== 'assigned') return { ok: false, reason: 'stale' } as const;
    const id = d.newId();
    await tx.query('INSERT INTO swaps (id, slot_a, slot_b, proposer_id, expires_at, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [id, a.mine, a.theirs, a.playerId, new Date(d.now().getTime() + SWAP_TTL_MS), d.now()]);
    return { ok: true, swapId: id } as const;
  });
}

type SwapRow = { slot_a: string; slot_b: string; proposer_id: string; status: string; expires_at: Date };

function checkSwapSlots(sw: SwapRow, rows: Slot[], playerId: string): 'ok' | 'forbidden' | 'stale' {
  const mine = rows.find((r) => r.id === sw.slot_a);
  const theirs = rows.find((r) => r.id === sw.slot_b);
  if (!mine || !theirs || playerId === sw.proposer_id) return 'forbidden';
  if (mine.owner_id !== sw.proposer_id || mine.status !== 'assigned' || theirs.status !== 'assigned') return 'stale';
  return theirs.owner_id === playerId ? 'ok' : 'forbidden';
}

/**
 * Isolation: READ COMMITTED. Locks the swap row, then both slot rows in ascending id order (ORDER BY s.id),
 * so opposing swaps over the same pair cannot deadlock. Owners are re-checked under the lock.
 */
export async function acceptSwap(d: Deps, a: Actor & { swapId: string; accept: boolean; key: string }) {
  return withIdempotency<SwapResult>(d.db, `rota.swap.answer:${a.playerId}`, a.key, async (tx) => {
    const ref = await tx.query<{ household_id: string }>(
      'SELECT w.household_id FROM swaps sw JOIN rota_slots s ON s.id = sw.slot_a JOIN rota_weeks w ON w.id = s.week_id WHERE sw.id=$1',
      [a.swapId],
    );
    if (!ref.rows[0]) return { ok: false, reason: 'not_found' } as const;
    await tx.query('SELECT 1 FROM households WHERE id=$1 FOR SHARE', [ref.rows[0].household_id]);
    const sw = (await tx.query<SwapRow>('SELECT slot_a, slot_b, proposer_id, status, expires_at FROM swaps WHERE id=$1 FOR UPDATE', [a.swapId])).rows[0];
    if (!sw) return { ok: false, reason: 'not_found' } as const;
    if (sw.status !== 'pending') return { ok: false, reason: 'stale' } as const;
    if (new Date(sw.expires_at).getTime() <= d.now().getTime()) {
      await tx.query("UPDATE swaps SET status='expired' WHERE id=$1", [a.swapId]);
      return { ok: false, reason: 'expired' } as const;
    }
    const check = checkSwapSlots(sw, (await tx.query<Slot>(SLOTS, [[sw.slot_a, sw.slot_b]])).rows, a.playerId);
    if (check === 'stale') {
      await tx.query("UPDATE swaps SET status='expired' WHERE id=$1", [a.swapId]);
      return { ok: false, reason: 'stale' } as const;
    }
    if (check === 'forbidden') return { ok: false, reason: 'forbidden' } as const;
    if (!a.accept) {
      await tx.query("UPDATE swaps SET status='declined' WHERE id=$1", [a.swapId]);
      return { ok: true, swapId: a.swapId } as const;
    }
    await tx.query('UPDATE rota_slots SET owner_id = CASE id WHEN $1::uuid THEN $4::text ELSE $3::text END WHERE id IN ($1::uuid, $2::uuid)', [sw.slot_a, sw.slot_b, sw.proposer_id, a.playerId]);
    await tx.query('UPDATE claims SET player_id = CASE slot_id WHEN $1::uuid THEN $4::text ELSE $3::text END WHERE released_at IS NULL AND slot_id IN ($1::uuid, $2::uuid)', [sw.slot_a, sw.slot_b, sw.proposer_id, a.playerId]);
    await tx.query("UPDATE swaps SET status='accepted' WHERE id=$1", [a.swapId]);
    return { ok: true, swapId: a.swapId } as const;
  });
}
