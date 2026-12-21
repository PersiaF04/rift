import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '@rift/rules';
import {
  createMemoryIntakeStore, createMemoryAwardStore, recordVerdict, toWireVerdict,
} from '../../services/api/src/modules/proof/index.ts';

const seed = (taskType = 'chore', effort = 2) => {
  const intake = createMemoryIntakeStore();
  const proof = {
    id: 'p1', playerId: 'u1', riftId: 'r1', taskType, effort,
    idempotencyKey: 'k1', status: 'pending_verification', createdAt: 1000,
  };
  intake.proofs.set('p1', proof);
  const aw = createMemoryAwardStore(intake.proofs, intake.outbox);
  return { intake, aw, proof };
};

test('duplicate and concurrent verdict messages award XP once via @rift/rules xpFor', async () => {
  const { intake, aw } = seed('chore', 3);
  const deps = { store: aw.store, gatedTaskTypes: new Set(['chore']), now: () => 2000 };
  const msg = { messageId: 'm1', proofId: 'p1', approved: true, vendorId: 'replay-vision' };
  const res = await Promise.all([1, 2, 3, 4].map(() => recordVerdict(deps, msg)));
  const again = await recordVerdict(deps, { ...msg, messageId: 'm2' }); // distinct msg on already-approved proof

  assert.equal(res.filter((r) => r.ok && !r.duplicate).length, 1);
  assert.equal(again.ok && again.duplicate, true);
  assert.equal(aw.awards.size, 1);
  assert.equal(aw.awards.get('p1').xp, xpFor('chore', 3));
  assert.equal(aw.ledger.length, 1);
  assert.equal(intake.outbox.filter((e) => e.topic === 'xp.awarded').length, 1);
});

test('ungated positive proof moves to awaiting_confirmation with zero XP and pending wire status', async () => {
  const { intake, aw } = seed('study', 2);
  const res = await recordVerdict({ store: aw.store, now: () => 2000 }, { messageId: 'm1', proofId: 'p1', approved: true, vendorId: 'on_device' });
  assert.deepEqual(res, { ok: true, status: 'awaiting_confirmation', xpAwarded: 0, duplicate: false });
  assert.equal(aw.awards.size, 0);
  assert.deepEqual(toWireVerdict(intake.proofs.get('p1')), { proofId: 'p1', status: 'pending_verification' });
});

test('confident negative verdict rejects proof with zero XP and appealable wire verdict', async () => {
  const { intake, aw } = seed('chore', 1);
  const res = await recordVerdict({ store: aw.store, gatedTaskTypes: new Set(['chore']), now: () => 2000 }, {
    messageId: 'm1', proofId: 'p1', approved: false, vendorId: 'replay-vision', reason: 'desk still cluttered',
  });
  assert.deepEqual(res, { ok: true, status: 'rejected', xpAwarded: 0, duplicate: false });
  assert.equal(aw.awards.size, 0);
  assert.deepEqual(toWireVerdict(intake.proofs.get('p1'), undefined, aw.reasons.get('p1')), {
    proofId: 'p1', status: 'rejected', reason: 'desk still cluttered', appealable: true,
  });
});
