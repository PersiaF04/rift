// Cross-household IDOR (#172): a lead or member of household B can never change household A.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryHouseholdStore, createInvite, revokeInvite, setRole, leaveHousehold } from '../../services/api/src/modules/households/index.ts';
import { createMemoryDisputeStore } from '../../services/api/src/modules/households/dispute-store.ts';
import { addDisputeEvidence, getDisputeLog, raiseDispute, resolveDisputeAsLead, voteOnDispute } from '../../services/api/src/modules/households/disputes.ts';
import { createHouseChatAdmin } from '../../services/notifier/src/house-chat/admin.ts';

const FORBIDDEN = { ok: false, reason: 'forbidden' };
const A = ['a-lead', 'a-mem'];
const B = ['b-lead', 'b-mem'];

async function twoHouseholds() {
  const store = createMemoryHouseholdStore([{ id: 't1', householdId: 'hA', assigneeId: 'a-mem', status: 'open' }]);
  const deps = { store, now: () => 1_000 };
  await store.createHousehold('hA', 'a-lead');
  await store.createHousehold('hB', 'b-lead');
  for (const [h, lead, mem] of [['hA', ...A], ['hB', ...B]]) {
    const { invite } = await createInvite(deps, h, lead);
    await store.joinByInvite(mem, invite.token, 1_000);
  }
  return { store, deps };
}

test('invites, roles and leaving: household B cannot touch household A', async () => {
  const { store, deps } = await twoHouseholds();
  const { invite } = await createInvite(deps, 'hA', 'a-lead');
  for (const actor of B) {
    assert.deepEqual(await createInvite(deps, 'hA', actor), FORBIDDEN);
    assert.deepEqual(await revokeInvite(deps, 'hA', actor, invite.token), FORBIDDEN);
    assert.deepEqual(await setRole(deps, 'hA', actor, 'a-mem', 'lead'), FORBIDDEN);
  }
  // B's lead names its own household but A's invite: still refused, and A's invite stays live.
  assert.deepEqual(await revokeInvite(deps, 'hB', 'b-lead', invite.token), { ok: false, reason: 'not_found' });
  assert.deepEqual(await setRole(deps, 'hB', 'b-lead', 'a-mem', 'lead'), { ok: false, reason: 'not_found' });
  assert.deepEqual(await leaveHousehold(deps, 'hA', 'b-mem'), { ok: false, reason: 'not_member' });
  assert.equal(await store.getRole('hA', 'a-mem'), 'member');
  assert.equal(store.turns[0].assigneeId, 'a-mem');
  assert.equal((await store.joinByInvite('newcomer', invite.token, 1_000)).ok, true);
});

test('disputes: B members and lead cannot add evidence, vote or resolve on A', async () => {
  const deps = { store: createMemoryDisputeStore(), now: () => 5 };
  const { dispute } = await raiseDispute(deps, { householdId: 'hA', proofId: 'p1', raisedBy: 'a-mem', memberIds: A, reason: 'Sink full', idempotencyKey: 'r1' });
  const asB = { householdId: 'hB', disputeId: dispute.id };
  assert.deepEqual(await addDisputeEvidence(deps, { ...asB, authorId: 'b-mem', memberIds: B, body: 'x', idempotencyKey: 'e1' }), { ok: false, code: 'forbidden' });
  assert.deepEqual(await voteOnDispute(deps, { ...asB, voterId: 'b-mem', memberIds: B, verdict: 'overturned' }), { ok: false, code: 'forbidden' });
  assert.deepEqual(await resolveDisputeAsLead(deps, { ...asB, actorId: 'b-lead', actorRole: 'lead', verdict: 'overturned', idempotencyKey: 'l1' }), { ok: false, code: 'forbidden' });
  // Claiming A's household id without being in A's member list is refused too.
  assert.deepEqual(await voteOnDispute(deps, { householdId: 'hA', disputeId: dispute.id, voterId: 'b-mem', memberIds: A, verdict: 'overturned' }), { ok: false, code: 'forbidden' });
  assert.deepEqual((await getDisputeLog(deps, dispute.id)).map((e) => e.eventType), ['raised']);
  const own = await resolveDisputeAsLead(deps, { householdId: 'hA', disputeId: dispute.id, actorId: 'a-lead', actorRole: 'lead', verdict: 'upheld', idempotencyKey: 'l2' });
  assert.equal(own.ok, true);
});

test('house chat: B lead cannot link or opt in A chat (roles from the household store)', async () => {
  const { store } = await twoHouseholds();
  const calls = [];
  const chatStore = {
    async link(i) { calls.push(i); return { ok: true, link: { ...i, chatOptIn: false, isTestChat: true } }; },
    async unlink() { calls.push('unlink'); return true; },
    async setOptIn() { calls.push('optIn'); return null; },
  };
  const admin = createHouseChatAdmin(chatStore, (h, p) => store.getRole(h, p));
  assert.deepEqual(await admin.link('b-lead', { householdId: 'hA', channel: 'telegram', chatId: 'tg-b' }), FORBIDDEN);
  assert.deepEqual(await admin.setOptIn('b-lead', 'hA', true), FORBIDDEN);
  assert.deepEqual(await admin.unlink('b-lead', 'hA'), FORBIDDEN);
  assert.deepEqual(calls, []);
  assert.equal((await admin.link('a-lead', { householdId: 'hA', channel: 'telegram', chatId: 'tg-a' })).ok, true);
});
