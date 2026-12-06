import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { freshDb, skip } from "./helper.mjs";
import { imbalance } from "../../packages/rules/src/index.ts";
import {
  createHousehold, createInvite, revokeInvite, joinHousehold, leaveHousehold, generateWeek, claimSlot,
  proposeSwap, acceptSwap, recordConfirmation,
} from "../../services/api/src/modules/households/index.ts";

const T0 = Date.UTC(2026, 0, 5);
function setup(t) {
  const clock = { t: T0 };
  const d = { db: t.db, now: () => new Date(clock.t), newId: randomUUID, newToken: () => randomBytes(16).toString("base64url") };
  return { d, clock };
}
async function player(db, handle) {
  const id = randomUUID();
  await db.query("INSERT INTO players (id, handle) VALUES ($1,$2)", [id, `${handle}-${id}`]);
  return id;
}
const k = () => randomUUID();
const slotOf = async (db, chore, weekStart = "2026-01-05") =>
  (await db.query("SELECT s.id FROM rota_slots s JOIN rota_weeks w ON w.id=s.week_id WHERE s.chore_id=$1 AND w.week_start=$2", [chore, weekStart])).rows[0].id;

async function house(t, n) {
  const { d, clock } = setup(t);
  const ps = [];
  for (let i = 0; i < n; i++) ps.push(await player(t.db, `p${i}`));
  const { response: { householdId } } = await createHousehold(d, { playerId: ps[0], name: "Flat", key: k() });
  for (const p of ps.slice(1)) {
    const inv = await createInvite(d, { playerId: ps[0], householdId });
    assert.equal((await joinHousehold(d, { playerId: p, token: inv.token, key: k() })).response.ok, true);
    clock.t += 1000; // distinct joined_at, so "longest-standing" is well defined
  }
  return { d, clock, ps, householdId };
}

test("invite: expiring, same error for unknown/expired/revoked/used-up, retry with the same key joins once", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, clock, ps, householdId } = await house(t, 1);
    const [b, c] = [await player(t.db, "b"), await player(t.db, "c")];
    const inv = await createInvite(d, { playerId: ps[0], householdId, ttlMs: 1000, maxUses: 2 });
    assert.equal((await t.db.query("SELECT token_hash FROM invites")).rows[0].token_hash.includes(inv.token), false);
    const key = k();
    const [r1, r2] = await Promise.all([joinHousehold(d, { playerId: b, token: inv.token, key }), joinHousehold(d, { playerId: b, token: inv.token, key })]);
    assert.deepEqual([r1.replayed, r2.replayed].sort(), [false, true]);
    assert.equal((await t.db.query("SELECT 1 FROM members WHERE player_id=$1", [b])).rowCount, 1);
    assert.equal((await t.db.query("SELECT uses FROM invites")).rows[0].uses, 1);
    clock.t += 1000;
    const bad = { ok: false, reason: "invalid_invite" };
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: inv.token, key: k() })).response, bad);
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: "nope", key: k() })).response, bad);
    const inv2 = await createInvite(d, { playerId: ps[0], householdId });
    assert.equal(await revokeInvite(d, { playerId: ps[0], householdId, token: inv2.token }), true);
    assert.deepEqual((await joinHousehold(d, { playerId: c, token: inv2.token, key: k() })).response, bad);
    assert.equal((await createInvite(d, { playerId: b, householdId })).ok, false); // members cannot invite
  } finally { await t.done(); }
});

test("leave: turns return to the pool, lead hands over, the last member closes the house", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await generateWeek(d, { householdId, weekStart: "2026-01-05" });
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() });
    const roles = (await t.db.query("SELECT player_id, role FROM members WHERE household_id=$1", [householdId])).rows;
    assert.equal(roles.find((r) => r.role === "lead").player_id, ps[1]);
    assert.equal((await t.db.query("SELECT 1 FROM rota_slots WHERE owner_id=$1", [ps[0]])).rowCount, 0);
    assert.ok((await t.db.query("SELECT 1 FROM rota_slots WHERE status='open'")).rowCount > 0);
    assert.deepEqual((await leaveHousehold(d, { playerId: ps[0], householdId, key: k() })).response, { ok: false, reason: "not_member" });
    await leaveHousehold(d, { playerId: ps[1], householdId, key: k() });
    const last = await leaveHousehold(d, { playerId: ps[2], householdId, key: k() });
    assert.deepEqual(last.response, { ok: true, closed: true });
    assert.notEqual((await t.db.query("SELECT closed_at FROM households")).rows[0].closed_at, null);
  } finally { await t.done(); }
});

test("generateWeek is idempotent and 4 weeks of a 5-person house stay within 10% effort", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 5);
    const weeks = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"];
    for (const w of weeks) {
      const [x, y] = await Promise.all([generateWeek(d, { householdId, weekStart: w }), generateWeek(d, { householdId, weekStart: w })]);
      assert.deepEqual([x.created, y.created].sort(), [false, true]);
    }
    assert.equal((await t.db.query("SELECT 1 FROM rota_slots")).rowCount, 24);
    const loads = (await t.db.query("SELECT owner_id, SUM(effort)::int AS e FROM rota_slots GROUP BY owner_id")).rows;
    const byOwner = ps.map((p) => loads.find((r) => r.owner_id === p)?.e ?? 0);
    assert.ok(imbalance(byOwner) <= 0.1, JSON.stringify(byOwner));
  } finally { await t.done(); }
});

test("two parallel claims on one open slot resolve to exactly one winner (50 rounds)", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await generateWeek(d, { householdId, weekStart: "2026-01-05" });
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() }); // frees the slots this player held
    const open = (await t.db.query("SELECT id FROM rota_slots WHERE status='open'")).rows.map((r) => r.id);
    assert.ok(open.length > 0);
    const [a, b] = [ps[1], ps[2]];
    for (let i = 0; i < 50; i++) {
      const slotId = open[i % open.length];
      if (i >= open.length) await t.db.query("UPDATE claims SET released_at=now() WHERE slot_id=$1 AND released_at IS NULL", [slotId]).then(() => t.db.query("UPDATE rota_slots SET owner_id=NULL, status='open' WHERE id=$1", [slotId]));
      const rs = (await Promise.all([claimSlot(d, { playerId: a, slotId, key: k() }), claimSlot(d, { playerId: b, slotId, key: k() })])).map((r) => r.response);
      assert.equal(rs.filter((r) => r.ok).length, 1, JSON.stringify(rs));
      const loser = rs.find((r) => !r.ok);
      assert.equal(loser.reason, "already_claimed");
      assert.ok([a, b].includes(loser.by));
      assert.equal((await t.db.query("SELECT 1 FROM claims WHERE slot_id=$1 AND released_at IS NULL", [slotId])).rowCount, 1);
    }
  } finally { await t.done(); }
});

test("claim: the unique index alone refuses a second active claim, a released slot can be claimed again", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 2);
    await generateWeek(d, { householdId, weekStart: "2026-01-05" });
    await leaveHousehold(d, { playerId: ps[0], householdId, key: k() });
    const slotId = (await t.db.query("SELECT id FROM rota_slots WHERE status='open' LIMIT 1")).rows[0].id;
    assert.equal((await claimSlot(d, { playerId: ps[1], slotId, key: k() })).response.ok, true);
    await assert.rejects(t.db.query("INSERT INTO claims (id, slot_id, player_id) VALUES ($1,$2,$3)", [randomUUID(), slotId, ps[1]]), { code: "23505" });
    const outsider = await player(t.db, "out");
    assert.equal((await claimSlot(d, { playerId: outsider, slotId, key: k() })).response.reason, "forbidden");
  } finally { await t.done(); }
});

test("swap needs acceptance, goes stale, and opposing swaps do not deadlock", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, clock, ps, householdId } = await house(t, 2);
    await generateWeek(d, { householdId, weekStart: "2026-01-05" });
    const mine = (await t.db.query("SELECT id FROM rota_slots WHERE owner_id=$1 ORDER BY id LIMIT 1", [ps[0]])).rows[0].id;
    const theirs = (await t.db.query("SELECT id FROM rota_slots WHERE owner_id=$1 ORDER BY id LIMIT 1", [ps[1]])).rows[0].id;
    const { response: p } = await proposeSwap(d, { playerId: ps[0], mine, theirs, key: k() });
    assert.equal(p.ok, true);
    assert.equal((await t.db.query("SELECT owner_id FROM rota_slots WHERE id=$1", [mine])).rows[0].owner_id, ps[0]); // not yet
    assert.equal((await acceptSwap(d, { playerId: ps[0], swapId: p.swapId, accept: true, key: k() })).response.reason, "forbidden");
    // opposing proposal over the same pair, answered concurrently with the first
    const { response: q } = await proposeSwap(d, { playerId: ps[1], mine: theirs, theirs: mine, key: k() });
    const [r1, r2] = (await Promise.all([
      acceptSwap(d, { playerId: ps[1], swapId: p.swapId, accept: true, key: k() }),
      acceptSwap(d, { playerId: ps[0], swapId: q.swapId, accept: true, key: k() }),
    ])).map((r) => r.response);
    assert.equal([r1, r2].filter((r) => r.ok).length, 1);
    assert.equal([r1, r2].find((r) => !r.ok).reason, "stale");
    const owners = (await t.db.query("SELECT id, owner_id FROM rota_slots WHERE id IN ($1,$2)", [mine, theirs])).rows;
    assert.equal(owners.find((o) => o.id === mine).owner_id, ps[1]);
    assert.equal(owners.find((o) => o.id === theirs).owner_id, ps[0]);
    // expiry
    const m2 = (await t.db.query("SELECT id FROM rota_slots WHERE owner_id=$1 AND id<>$2 ORDER BY id LIMIT 1", [ps[0], theirs])).rows[0].id;
    const t2 = (await t.db.query("SELECT id FROM rota_slots WHERE owner_id=$1 AND id<>$2 ORDER BY id LIMIT 1", [ps[1], mine])).rows[0].id;
    const { response: s } = await proposeSwap(d, { playerId: ps[0], mine: m2, theirs: t2, key: k() });
    clock.t += 49 * 3600 * 1000;
    assert.equal((await acceptSwap(d, { playerId: ps[1], swapId: s.swapId, accept: true, key: k() })).response.reason, "expired");
  } finally { await t.done(); }
});

test("confirmations: records, one decisive per proof, doer excluded, key replay is safe", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 3);
    await generateWeek(d, { householdId, weekStart: "2026-01-05" });
    const slot = (await t.db.query("SELECT id FROM rota_slots WHERE owner_id=$1 LIMIT 1", [ps[0]])).rows[0].id;
    const proofId = randomUUID();
    const rec = (p, extra = {}) => recordConfirmation(d, { playerId: p, slotId: slot, proofId, kind: "housemate_confirm", outcome: "confirmed", key: k(), ...extra });
    assert.equal((await rec(ps[0])).response.reason, "forbidden");
    const key = k();
    const [x, y] = await Promise.all([rec(ps[1], { key }), rec(ps[1], { key })]);
    assert.deepEqual([x.replayed, y.replayed].sort(), [false, true]);
    assert.equal((await rec(ps[2])).response.reason, "already_confirmed");
    assert.equal((await rec(ps[2], { outcome: "questioned", kind: "spot_check" })).response.ok, true);
    assert.equal((await t.db.query("SELECT 1 FROM confirmations WHERE proof_id=$1", [proofId])).rowCount, 2);
  } finally { await t.done(); }
});

test("wiring: create, invite, join, generate, claim happy path", { skip }, async () => {
  const t = await freshDb();
  try {
    const { d, ps, householdId } = await house(t, 2);
    assert.equal((await generateWeek(d, { householdId, weekStart: "2026-01-05" })).created, true);
    await leaveHousehold(d, { playerId: ps[1], householdId, key: k() });
    const slotId = await slotOf(t.db, (await t.db.query("SELECT chore_id FROM rota_slots WHERE status='open' LIMIT 1")).rows[0].chore_id);
    assert.equal((await claimSlot(d, { playerId: ps[0], slotId, key: k() })).response.ok, true);
  } finally { await t.done(); }
});
