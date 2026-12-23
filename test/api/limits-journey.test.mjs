import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaJob, createMemoryBudgetStore, decideJudging, shedJob, shedOrder, shouldShed } from '../../services/api/src/limits/index.ts';

test('decideJudging: under ceiling uses AI; over ceiling falls back to witness_confirmation with zero vendor calls', async () => {
  const budget = createMemoryBudgetStore();
  const now = new Date('2026-12-10T12:00:00Z');
  let vendorCalls = 0;
  const run = async (actionKey) => {
    const d = await decideJudging({ budget, ceilingCents: 50 }, { actionKey, playerId: 'p1', estCents: 30, now });
    if (d.mode === 'ai') vendorCalls++;
    return d;
  };
  assert.deepEqual(await run('a1'), { mode: 'ai', reservationId: 'a1:judge' });
  assert.deepEqual(await run('a2'), { mode: 'witness_confirmation', reason: 'over_ceiling' });
  assert.equal(vendorCalls, 1);
});

test('decideJudging: reserve error falls back to witness_confirmation and never rejects', async () => {
  const logs = [];
  const broken = { reserve: async () => { throw new Error('connection lost'); } };
  const d = await decideJudging(
    { budget: broken, log: (lvl, msg) => logs.push({ lvl, msg }) },
    { actionKey: 'a3', playerId: 'p1', estCents: 20, now: new Date('2026-12-10T12:00:00Z') },
  );
  assert.deepEqual(d, { mode: 'witness_confirmation', reason: 'reserve_error' });
  assert.equal(logs.length, 1);
});

test('media jobs are always sheddable first and shedding releases their budget reservation', async () => {
  const budget = createMemoryBudgetStore();
  await budget.reserve({ reservationId: 'm1:media', playerId: 'p1', month: '2026-12', cls: 'media', estCents: 25, ceilingCents: 100 });
  const media = buildMediaJob({ id: 'j-media', reservationId: 'm1:media' });
  const keeper = { id: 'j-keeper', cls: 'keeper', reservationId: 'k1:keeper', sheddable: false };
  const proof = { id: 'j-proof', cls: 'judge', reservationId: 'p1:judge', sheddable: false };
  assert.equal(media.sheddable, true);
  assert.equal(shouldShed(media, 'normal'), false);
  assert.equal(shouldShed(media, 'elevated'), true);
  assert.equal(shouldShed(keeper, 'elevated'), false);
  assert.equal(shouldShed(proof, 'elevated'), false);
  assert.deepEqual(shedOrder([proof, keeper, media]).map((j) => j.id), ['j-media', 'j-keeper', 'j-proof']);
  await shedJob(budget, media);
  assert.deepEqual(await budget.getBudget('p1', '2026-12'), { heldCents: 0, settledCents: 0 });
});
