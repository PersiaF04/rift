import { DEFAULT_INVITE_MAX_USES, DEFAULT_INVITE_TTL_MS, inviteStatus } from '@rift/rules';
import { withIdempotency } from '../../idempotency.ts';
import { hashToken, type Actor, type Deps } from './deps.ts';

export async function createHousehold(d: Deps, a: Actor & { name: string; key: string }) {
  return withIdempotency(d.db, `household.create:${a.playerId}`, a.key, async (tx) => {
    const id = d.newId();
    await tx.query('INSERT INTO households (id, name, created_at) VALUES ($1,$2,$3)', [id, a.name, d.now()]);
    await tx.query("INSERT INTO members (household_id, player_id, role, joined_at) VALUES ($1,$2,'lead',$3)", [id, a.playerId, d.now()]);
    return { householdId: id };
  });
}

export type InviteResult = { ok: true; token: string; expiresAt: string } | { ok: false; reason: 'forbidden' };

/** Lead only. The token is returned once; only its SHA-256 is stored. Lifetime and use count are config. */
export async function createInvite(
  d: Deps,
  a: Actor & { householdId: string; ttlMs?: number; maxUses?: number },
): Promise<InviteResult> {
  return d.db.tx(async (tx) => {
    const lead = await tx.query(
      "SELECT 1 FROM members m JOIN households h ON h.id = m.household_id WHERE m.household_id=$1 AND m.player_id=$2 AND m.role='lead' AND h.closed_at IS NULL",
      [a.householdId, a.playerId],
    );
    if ((lead.rowCount ?? 0) === 0) return { ok: false, reason: 'forbidden' } as const;
    const token = d.newToken();
    const expiresAt = new Date(d.now().getTime() + (a.ttlMs ?? DEFAULT_INVITE_TTL_MS));
    await tx.query(
      'INSERT INTO invites (id, household_id, token_hash, created_by, expires_at, max_uses, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [d.newId(), a.householdId, hashToken(token), a.playerId, expiresAt, a.maxUses ?? DEFAULT_INVITE_MAX_USES, d.now()],
    );
    return { ok: true, token, expiresAt: expiresAt.toISOString() } as const;
  });
}

export async function revokeInvite(d: Deps, a: Actor & { householdId: string; token: string }): Promise<boolean> {
  const r = await d.db.query(
    "UPDATE invites SET revoked_at=$3 WHERE token_hash=$1 AND household_id=$2 AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM members WHERE household_id=$2 AND player_id=$4 AND role='lead')",
    [hashToken(a.token), a.householdId, d.now(), a.playerId],
  );
  return (r.rowCount ?? 0) === 1;
}

/** Unknown, expired, revoked and used-up tokens all give the same error, so a probe learns nothing. */
export type JoinResult = { ok: true; householdId: string; alreadyMember: boolean } | { ok: false; reason: 'invalid_invite' };

export async function joinHousehold(d: Deps, a: Actor & { token: string; key: string }) {
  return withIdempotency<JoinResult>(d.db, `household.join:${a.playerId}`, a.key, async (tx) => {
    const bad = { ok: false, reason: 'invalid_invite' } as const;
    const hash = hashToken(a.token);
    const ref = await tx.query<{ household_id: string }>('SELECT household_id FROM invites WHERE token_hash=$1', [hash]);
    if (!ref.rows[0]) return bad;
    const h = await tx.query<{ closed_at: Date | null }>('SELECT closed_at FROM households WHERE id=$1 FOR SHARE', [ref.rows[0].household_id]);
    if (!h.rows[0] || h.rows[0].closed_at) return bad;
    const inv = await tx.query<{ id: string; household_id: string; expires_at: Date; revoked_at: Date | null; uses: number; max_uses: number }>(
      'SELECT id, household_id, expires_at, revoked_at, uses, max_uses FROM invites WHERE token_hash=$1 FOR UPDATE',
      [hash],
    );
    const i = inv.rows[0];
    if (!i) return bad;
    const state = { expiresAt: new Date(i.expires_at).getTime(), revokedAt: i.revoked_at && new Date(i.revoked_at).getTime(), uses: i.uses, maxUses: i.max_uses };
    if (inviteStatus(state, d.now().getTime()) !== 'ok') return bad;
    const member = await tx.query('SELECT 1 FROM members WHERE household_id=$1 AND player_id=$2', [i.household_id, a.playerId]);
    if ((member.rowCount ?? 0) > 0) return { ok: true, householdId: i.household_id, alreadyMember: true } as const;
    await tx.query("INSERT INTO members (household_id, player_id, role, joined_at) VALUES ($1,$2,'member',$3)", [i.household_id, a.playerId, d.now()]);
    await tx.query('UPDATE invites SET uses = uses + 1 WHERE id=$1', [i.id]);
    return { ok: true, householdId: i.household_id, alreadyMember: false } as const;
  });
}

export type LeaveResult = { ok: true; closed: boolean } | { ok: false; reason: 'not_member' };

/**
 * Locks the household row so concurrent leaves queue. Unfinished turns return to the open pool and
 * pending swaps expire; a leaving lead hands over to the longest-standing member; last member closes the house.
 */
export async function leaveHousehold(d: Deps, a: Actor & { householdId: string; key: string }) {
  return withIdempotency<LeaveResult>(d.db, `household.leave:${a.playerId}`, a.key, async (tx) => {
    await tx.query('SELECT 1 FROM households WHERE id=$1 FOR UPDATE', [a.householdId]);
    const me = await tx.query<{ role: string }>('SELECT role FROM members WHERE household_id=$1 AND player_id=$2', [a.householdId, a.playerId]);
    const [member] = me.rows;
    if (!member) return { ok: false, reason: 'not_member' } as const;
    const mine = "SELECT s.id FROM rota_slots s JOIN rota_weeks w ON w.id = s.week_id WHERE w.household_id=$1 AND s.owner_id=$2 AND s.status='assigned'";
    await tx.query(`UPDATE claims SET released_at=$3 WHERE player_id=$2 AND released_at IS NULL AND slot_id IN (${mine})`, [a.householdId, a.playerId, d.now()]);
    await tx.query(`UPDATE swaps SET status='expired' WHERE status='pending' AND (slot_a IN (${mine}) OR slot_b IN (${mine}))`, [a.householdId, a.playerId]);
    await tx.query(`UPDATE rota_slots SET owner_id=NULL, status='open' WHERE id IN (${mine})`, [a.householdId, a.playerId]);
    await tx.query('DELETE FROM members WHERE household_id=$1 AND player_id=$2', [a.householdId, a.playerId]);
    const rest = await tx.query<{ player_id: string }>('SELECT player_id FROM members WHERE household_id=$1 ORDER BY joined_at, player_id', [a.householdId]);
    const [heir] = rest.rows;
    if (!heir) {
      await tx.query('UPDATE households SET closed_at=$2 WHERE id=$1', [a.householdId, d.now()]);
      return { ok: true, closed: true } as const;
    }
    if (member.role === 'lead') await tx.query("UPDATE members SET role='lead' WHERE household_id=$1 AND player_id=$2", [a.householdId, heir.player_id]);
    return { ok: true, closed: false } as const;
  });
}
