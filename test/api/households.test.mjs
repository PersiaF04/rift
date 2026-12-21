import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_INVITE_TOKEN_CHARS, assertStrongInviteToken, createMemoryHouseholdStore, createInvite, revokeInvite, joinByInvite, setRole, leaveHousehold } from '../../services/api/src/modules/households/index.ts';

const mk = (turns = []) => {
  const clock = { t: 1_000_000 };
  const store = createMemoryHouseholdStore(turns);
  return { clock, store, deps: { store, now: () => clock.t, ttlMs: 1000 } };
};

test('lead creates single-household invite with link and QR; member joins once', async () => {
  const { store, deps } = mk();
  await store.createHousehold('h1', 'p1');
  await store.createHousehold('h2', 'p9');
  const res = await createInvite(deps, 'h1', 'p1');
  assert.equal(res.ok, true);
  assert.equal(res.invite.link, `https://rift.app/invite/${res.invite.token}`);
  assert.equal(res.invite.qrPayload, `rift://invite/${res.invite.token}`);
  assert.deepEqual(await joinByInvite(deps, 'p2', res.invite.token), { ok: true, householdId: 'h1', role: 'member' });
  assert.equal(await store.getRole('h2', 'p2'), null);
  assert.deepEqual(await joinByInvite(deps, 'p2', res.invite.token), { ok: false, reason: 'already_member' });
  assert.deepEqual(await joinByInvite(deps, 'p3', 'unknown'), { ok: false, reason: 'not_found' });
  assert.deepEqual(await createInvite(deps, 'h1', 'p2'), { ok: false, reason: 'forbidden' });
});

test('expired invite link is rejected', async () => {
  const { store, deps, clock } = mk();
  await store.createHousehold('h1', 'p1');
  const res = await createInvite(deps, 'h1', 'p1');
  clock.t += 1000;
  assert.deepEqual(await joinByInvite(deps, 'p2', res.invite.token), { ok: false, reason: 'expired' });
});

test('revoked invite link is rejected and scoped to household lead', async () => {
  const { store, deps } = mk();
  await store.createHousehold('h1', 'p1');
  await store.createHousehold('h2', 'p9');
  const res = await createInvite(deps, 'h1', 'p1');
  await joinByInvite(deps, 'p2', res.invite.token);
  assert.deepEqual(await revokeInvite(deps, 'h1', 'p2', res.invite.token), { ok: false, reason: 'forbidden' });
  assert.deepEqual(await revokeInvite(deps, 'h2', 'p9', res.invite.token), { ok: false, reason: 'not_found' });
  assert.deepEqual(await revokeInvite(deps, 'h1', 'p1', res.invite.token), { ok: true });
  assert.deepEqual(await joinByInvite(deps, 'p3', res.invite.token), { ok: false, reason: 'revoked' });
});

test('last lead cannot leave or demote without handing over', async () => {
  const { store, deps } = mk([{ id: 't1', householdId: 'h1', assigneeId: 'p1', status: 'open' }]);
  await store.createHousehold('h1', 'p1');
  const inv = await createInvite(deps, 'h1', 'p1');
  await joinByInvite(deps, 'p2', inv.invite.token);
  assert.deepEqual(await leaveHousehold(deps, 'h1', 'p1'), { ok: false, reason: 'last_lead' });
  assert.deepEqual(await setRole(deps, 'h1', 'p1', 'p1', 'member'), { ok: false, reason: 'last_lead' });
  assert.deepEqual(await setRole(deps, 'h1', 'p2', 'p2', 'lead'), { ok: false, reason: 'forbidden' });
  assert.equal(store.turns[0].assigneeId, 'p1');
  assert.deepEqual(await setRole(deps, 'h1', 'p1', 'p2', 'lead'), { ok: true });
  assert.deepEqual(await leaveHousehold(deps, 'h1', 'p1'), { ok: true, releasedTurnIds: ['t1'] });
  assert.equal(await store.getRole('h1', 'p1'), null);
  assert.equal(await store.getRole('h1', 'p2'), 'lead');
});

test('leaving moves only open turns of the leaving member back into the rota', async () => {
  const { store, deps } = mk([
    { id: 't-open', householdId: 'h1', assigneeId: 'p2', status: 'open' },
    { id: 't-closed', householdId: 'h1', assigneeId: 'p2', status: 'closed' },
    { id: 't-other', householdId: 'h1', assigneeId: 'p1', status: 'open' },
  ]);
  await store.createHousehold('h1', 'p1');
  const inv = await createInvite(deps, 'h1', 'p1');
  await joinByInvite(deps, 'p2', inv.invite.token);
  assert.deepEqual(await leaveHousehold(deps, 'h1', 'p2'), { ok: true, releasedTurnIds: ['t-open'] });
  assert.deepEqual(store.turns.map((t) => [t.id, t.assigneeId]), [['t-open', null], ['t-closed', 'p2'], ['t-other', 'p1']]);
});

const limiter = (limit) => {
  const hits = new Map();
  return { allow(k) { const n = (hits.get(k) ?? 0) + 1; hits.set(k, n); return n > limit ? { ok: false, retryAfterSeconds: 60 } : { ok: true }; } };
};

test('invite tokens are >= 128-bit base64url and weak tokens are refused', async () => {
  const { store, deps } = mk();
  await store.createHousehold('h1', 'p1');
  const res = await createInvite(deps, 'h1', 'p1');
  assert.match(res.invite.token, /^[A-Za-z0-9_-]{22,}$/);
  assert.ok(Buffer.from(res.invite.token, 'base64url').length >= 16);
  await assert.rejects(createInvite({ ...deps, random: () => 'abc123' }, 'h1', 'p1'), /128-bit/);
  assert.throws(() => assertStrongInviteToken('a'.repeat(21)));
  assert.throws(() => assertStrongInviteToken(`${'a'.repeat(22)}/`));
  assertStrongInviteToken('a'.repeat(MIN_INVITE_TOKEN_CHARS));
});

test('join is rate limited per user and per IP before the token is looked up', async () => {
  const { store, deps } = mk();
  await store.createHousehold('h1', 'p1');
  const joinLimiters = { user: limiter(2), ip: limiter(3) };
  const d = { ...deps, joinLimiters };
  const res = await createInvite(d, 'h1', 'p1');
  assert.equal((await joinByInvite(d, 'p2', 'guess-1', '10.0.0.1')).reason, 'not_found');
  assert.equal((await joinByInvite(d, 'p2', 'guess-2', '10.0.0.1')).reason, 'not_found');
  assert.deepEqual(await joinByInvite(d, 'p2', res.invite.token, '10.0.0.9'), { ok: false, reason: 'rate_limited', retryAfterSeconds: 60 });
  assert.equal(await store.getRole('h1', 'p2'), null);
  assert.equal((await joinByInvite(d, 'p3', 'guess-3', '10.0.0.1')).reason, 'not_found');
  assert.deepEqual(await joinByInvite(d, 'p4', res.invite.token, '10.0.0.1'), { ok: false, reason: 'rate_limited', retryAfterSeconds: 60 });
  assert.equal(await store.getRole('h1', 'p4'), null);
  assert.deepEqual(await joinByInvite(d, 'p5', res.invite.token, '10.0.0.2'), { ok: true, householdId: 'h1', role: 'member' });
  for (const p of ['p6', 'p7', 'p8']) await joinByInvite(d, p, 'guess');
  assert.equal((await joinByInvite(d, 'p9', res.invite.token)).reason, 'rate_limited');
});
