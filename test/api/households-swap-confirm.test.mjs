import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { freshDb, skip } from './helper.mjs';
import {
  createHousehold, createHouseholdInvite as createInvite, joinHousehold, generateWeek, proposeSwap, acceptSwap, recordConfirmation,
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
  return { d, clock, ps, householdId };
}

test('swap needs acceptance, opposing swaps do not deadlock, and expired swaps fail', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, clock, ps, householdId } = await house(t, 2);
    await generateWeek(d, { householdId, weekStart: '2026-01-05' });
    const mine = (await t.db.query('SELECT id FROM rota_slots WHERE owner_id=$1 ORDER BY id LIMIT 1', [ps[0]])).rows[0].id;
    const theirs = (await t.db.query('SELECT id FROM rota_slots WHERE owner_id=$1 ORDER BY id LIMIT 1', [ps[1]])).rows[0].id;
    const { response: p } = await proposeSwap(d, { playerId: ps[0], mine, theirs, key: k() });
    assert.equal(p.ok, true);
    assert.equal((await acceptSwap(d, { playerId: ps[0], swapId: p.swapId, accept: true, key: k() })).response.reason, 'forbidden');
    const { response: q } = await proposeSwap(d, { playerId: ps[1], mine: theirs, theirs: mine, key: k() });
    const [r1, r2] = (await Promise.all([
      acceptSwap(d, { playerId: ps[1], swapId: p.swapId, accept: true, key: k() }),
      acceptSwap(d, { playerId: ps[0], swapId: q.swapId, accept: true, key: k() }),
    ])).map((r) => r.response);
    assert.equal([r1, r2].filter((r) => r.ok).length, 1);
    assert.equal([r1, r2].find((r) => !r.ok).reason, 'stale');
    const owners = (await t.db.query('SELECT id, owner_id FROM rota_slots WHERE id IN ($1,$2)', [mine, theirs])).rows;
    assert.equal(owners.find((o) => o.id === mine).owner_id, ps[1]);
    assert.equal(owners.find((o) => o.id === theirs).owner_id, ps[0]);
    const m2 = (await t.db.query('SELECT id FROM rota_slots WHERE owner_id=$1 AND id<>$2 ORDER BY id LIMIT 1', [ps[0], theirs])).rows[0].id;
    const t2 = (await t.db.query('SELECT id FROM rota_slots WHERE owner_id=$1 AND id<>$2 ORDER BY id LIMIT 1', [ps[1], mine])).rows[0].id;
    const { response: s } = await proposeSwap(d, { playerId: ps[0], mine: m2, theirs: t2, key: k() });
    clock.t += 49 * 3600 * 1000;
    assert.equal((await acceptSwap(d, { playerId: ps[1], swapId: s.swapId, accept: true, key: k() })).response.reason, 'expired');
  } finally { await t.done(); }
});

test('confirmations: spot-check & housemate records, one decisive per proof, doer excluded, replay safe', { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await generateWeek(d, { householdId, weekStart: '2026-01-05' });
    const slot = (await t.db.query('SELECT id FROM rota_slots WHERE owner_id=$1 LIMIT 1', [ps[0]])).rows[0].id;
    const proofId = randomUUID();
    const rec = (p, extra = {}) => recordConfirmation(d, { playerId: p, slotId: slot, proofId, kind: 'housemate_confirm', outcome: 'confirmed', key: k(), ...extra });
    assert.equal((await rec(ps[0])).response.reason, 'forbidden');
    const key = k();
    const [x, y] = await Promise.all([rec(ps[1], { key }), rec(ps[1], { key })]);
    assert.deepEqual([x.replayed, y.replayed].sort(), [false, true]);
    assert.equal((await rec(ps[2])).response.reason, 'already_confirmed');
    assert.equal((await rec(ps[2], { outcome: 'questioned', kind: 'spot_check' })).response.ok, true);
    assert.equal((await t.db.query('SELECT 1 FROM confirmations WHERE proof_id=$1', [proofId])).rowCount, 2);
  } finally { await t.done(); }
});
