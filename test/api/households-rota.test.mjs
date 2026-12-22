import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { freshDb, skip } from './helper.mjs';
import { imbalance } from '../../packages/rules/src/index.ts';
import {
  createHousehold, createHouseholdInvite as createInvite, joinHousehold, leaveHouseholdPg as leaveHousehold, generateWeek, claimSlot,
} from '../../services/api/src/modules/households/index.ts';

const T0 = Date.UTC(2026, 0, 5);
const k = () => randomUUID();

async function house(t, n) {
  const clock = { t: T0 };
  const d = { db: t.db, now: () => new Date(clock.t), newId: randomUUID, newToken: () => randomBytes(16).toString('base64url') };
  const ps = [];
  for (let i = 0; i < n; i++) {
    const id = randomUUID();
    await t.db.query("INSERT INTO players (id, status, created_at) VALUES ($1, 'anonymous', now())", [id]);
    ps.push(id);
  }
  const { response: { householdId } } = await createHousehold(d, { playerId: ps[0], name: 'Flat', key: k() });
  for (const p of ps.slice(1)) {
    const inv = await createInvite(d, { playerId: ps[0], householdId });
    assert.equal((await joinHousehold(d, { playerId: p, token: inv.token, key: k() })).response.ok, true);
    clock.t += 1000;
  }
  return { d, ps, householdId };
}

test('generateWeek is idempotent and 4 weeks of a 5-person house stay within 10% effort', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 5);
    for (const w of ['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']) {
      const [x, y] = await Promise.all([generateWeek(d, { householdId, weekStart: w }), generateWeek(d, { householdId, weekStart: w })]);
      assert.deepEqual([x.created, y.created].sort(), [false, true]);
    }
    assert.equal((await t.db.query('SELECT 1 FROM rota_slots')).rowCount, 24);
    const loads = (await t.db.query('SELECT owner_id, SUM(effort)::int AS e FROM rota_slots GROUP BY owner_id')).rows;
    const byOwner = ps.map((p) => loads.find((r) => r.owner_id === p)?.e ?? 0);
    assert.ok(imbalance(byOwner) <= 0.1, JSON.stringify(byOwner));
  } finally { await t.done(); }
});

test('two parallel claims on one open slot resolve to exactly one winner (50 rounds)', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await generateWeek(d, { householdId, weekStart: '2026-01-05' });
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() });
    const open = (await t.db.query("SELECT id FROM rota_slots WHERE status='open'")).rows.map((r) => r.id);
    assert.ok(open.length > 0);
    const [a, b] = [ps[1], ps[2]];
    for (let i = 0; i < 50; i++) {
      const slotId = open[i % open.length];
      if (i >= open.length) {
        await t.db.query('UPDATE claims SET released_at=now() WHERE slot_id=$1 AND released_at IS NULL', [slotId]);
        await t.db.query("UPDATE rota_slots SET owner_id=NULL, status='open' WHERE id=$1", [slotId]);
      }
      const rs = (await Promise.all([
        claimSlot(d, { playerId: a, slotId, key: k() }),
        claimSlot(d, { playerId: b, slotId, key: k() }),
      ])).map((r) => r.response);
      assert.equal(rs.filter((r) => r.ok).length, 1, JSON.stringify(rs));
      const loser = rs.find((r) => !r.ok);
      assert.equal(loser.reason, 'already_claimed');
      assert.ok([a, b].includes(loser.by));
      assert.equal((await t.db.query('SELECT 1 FROM claims WHERE slot_id=$1 AND released_at IS NULL', [slotId])).rowCount, 1);
    }
  } finally { await t.done(); }
});

test('claim unique index refuses a second active claim and outsider is forbidden', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 2);
    await generateWeek(d, { householdId, weekStart: '2026-01-05' });
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() });
    const slotId = (await t.db.query("SELECT id FROM rota_slots WHERE status='open' LIMIT 1")).rows[0].id;
    assert.equal((await claimSlot(d, { playerId: ps[1], slotId, key: k() })).response.ok, true);
    await assert.rejects(t.db.query('INSERT INTO claims (id, slot_id, player_id) VALUES ($1,$2,$3)', [randomUUID(), slotId, ps[1]]), { code: '23505' });
    const out = randomUUID();
    await t.db.query("INSERT INTO players (id, status, created_at) VALUES ($1, 'anonymous', now())", [out]);
    assert.equal((await claimSlot(d, { playerId: out, slotId, key: k() })).response.reason, 'forbidden');
  } finally { await t.done(); }
});
