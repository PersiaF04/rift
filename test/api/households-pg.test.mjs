import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { freshDb, skip } from './helper.mjs';
import { createHousehold, createHouseholdInvite as createInvite, revokeHouseholdInvite as revokeInvite, joinHousehold, leaveHouseholdPg as leaveHousehold } from '../../services/api/src/modules/households/index.ts';

const T0 = Date.UTC(2026, 0, 5);
const k = () => randomUUID();

async function player(db, _handle) {
  const id = randomUUID();
  await db.query("INSERT INTO players (id, status, created_at) VALUES ($1, 'anonymous', now())", [id]);
  return id;
}

async function house(t, n) {
  const clock = { t: T0 };
  const d = { db: t.db, now: () => new Date(clock.t), newId: randomUUID, newToken: () => randomBytes(16).toString('base64url') };
  const ps = [];
  for (let i = 0; i < n; i++) ps.push(await player(t.db, `p${i}`));
  const { response: { householdId } } = await createHousehold(d, { playerId: ps[0], name: 'Flat', key: k() });
  for (const p of ps.slice(1)) {
    const inv = await createInvite(d, { playerId: ps[0], householdId });
    assert.equal((await joinHousehold(d, { playerId: p, token: inv.token, key: k() })).response.ok, true);
    clock.t += 1000;
  }
  return { d, clock, ps, householdId };
}

test('invite: expiring, hashed, same error for unknown/expired/revoked, concurrent retry joins once', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, clock, ps, householdId } = await house(t, 1);
    const [b, c] = [await player(t.db, 'b'), await player(t.db, 'c')];
    const inv = await createInvite(d, { playerId: ps[0], householdId, ttlMs: 1000, maxUses: 2 });
    assert.equal((await t.db.query('SELECT token_hash FROM invites')).rows[0].token_hash.includes(inv.token), false);
    const key = k();
    const [r1, r2] = await Promise.all([
      joinHousehold(d, { playerId: b, token: inv.token, key }),
      joinHousehold(d, { playerId: b, token: inv.token, key }),
    ]);
    assert.deepEqual([r1.replayed, r2.replayed].sort(), [false, true]);
    assert.equal((await t.db.query('SELECT 1 FROM members WHERE player_id=$1', [b])).rowCount, 1);
    assert.equal((await t.db.query('SELECT uses FROM invites')).rows[0].uses, 1);
    clock.t += 1000;
    const bad = { ok: false, reason: 'invalid_invite' };
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: inv.token, key: k() })).response, bad);
    assert.deepEqual((await joinHousehold(d, { playerId: b, token: inv.token, key: k() })).response, bad);
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: 'nope', key: k() })).response, bad);
    const inv2 = await createInvite(d, { playerId: ps[0], householdId });
    assert.equal(await revokeInvite(d, { playerId: ps[0], householdId, token: inv2.token }), true);
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: inv2.token, key: k() })).response, bad);
    assert.equal((await createInvite(d, { playerId: b, householdId })).ok, false);
  } finally { await t.done(); }
});

test('leave: lead hands over to longest-standing member and last member closes the house', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() });
    const roles = (await t.db.query('SELECT player_id, role FROM members WHERE household_id=$1', [householdId])).rows;
    assert.equal(roles.find((r) => r.role === 'lead').player_id, ps[1]);
    assert.deepEqual((await leaveHousehold(d, { playerId: ps[0], householdId, key: k() })).response, { ok: false, reason: 'not_member' });
    await leaveHousehold(d, { playerId: ps[1], householdId, key: k() });
    const last = await leaveHousehold(d, { playerId: ps[2], householdId, key: k() });
    assert.deepEqual(last.response, { ok: true, closed: true });
    assert.notEqual((await t.db.query('SELECT closed_at FROM households')).rows[0].closed_at, null);
  } finally { await t.done(); }
});
