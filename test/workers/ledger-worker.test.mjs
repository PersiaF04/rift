import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedgerWorker } from '../../services/workers/src/ledger/worker.ts';

const WEEK = '2026-W51';
const SEEDED = {
  aria: [
    { id: 'e2', kind: 'rank.changed', at: '2026-12-19T18:00:00Z', from: 'E', to: 'D' },
    { id: 'e1', kind: 'rift.cleared', at: '2026-12-18T09:00:00Z', title: 'Desk reset', xp: 40, image: { ref: 'redacted/aria-1.jpg', redacted: true } },
    { id: 'e3', kind: 'rift.cleared', at: '2026-12-20T11:00:00Z', title: 'Kitchen sink', xp: 60, image: { ref: 'raw/aria-face.jpg', redacted: false } },
  ],
  ben: [
    { id: 'b1', kind: 'rift.cleared', at: '2026-12-17T08:00:00Z', title: 'LeetCode 2Sum', xp: 50 },
    { id: 'b2', kind: 'house.won', at: '2026-12-20T20:00:00Z', household: 'Oak Flat', summary: 'Cleanest rota week', image: { ref: 'redacted/oak-win.jpg', redacted: true } },
  ],
  cora: [
    { id: 'c1', kind: 'rift.cleared', at: '2026-12-16T07:30:00Z', title: 'Morning bed', xp: 20, image: { ref: '  ', redacted: true } },
    { id: 'c2', kind: 'rift.cleared', at: '2026-12-18T19:00:00Z', title: 'Deep clean', xp: 90, image: { ref: 'redacted/cora-2.jpg', redacted: true } },
  ],
};

function harness({ costPerPanel = 0.01, ceiling = 0.05, failNarrator = false, shed = false, failCache = false } = {}) {
  const store = new Map(), jobs = [], acked = [], nacked = [];
  let calls = 0;
  const worker = createLedgerWorker({
    events: { listWeekEvents: async (p) => SEEDED[p] ?? [] },
    cache: {
      get: async (p, w) => store.get(`${p}:${w}`) ?? null,
      set: async (l) => { if (failCache) throw new Error('disk full'); store.set(`${l.playerId}:${l.weekId}`, l); },
    },
    narrator: {
      estimateCostUsd: () => costPerPanel,
      narrate: async (panel) => { calls++; if (failNarrator) throw new Error('vendor down'); return { text: `Keeper: ${panel.headline}`, costUsd: costPerPanel }; },
    },
    queue: { dequeue: async () => jobs.shift() ?? null, ack: async (id) => void acked.push(id), nack: async (id, err) => void nacked.push({ id, err }) },
    costCeilingUsd: ceiling, shedLoad: () => shed, now: () => new Date('2026-12-20T22:00:00Z'),
  });
  return { worker, store, jobs, acked, nacked, calls: () => calls };
}

test('generates weekly Ledgers for 3 seeded players off the critical path under cost ceiling', async () => {
  const h = harness({ costPerPanel: 0.012, ceiling: 0.05 });
  for (const [i, playerId] of ['aria', 'ben', 'cora'].entries()) {
    h.jobs.push({ id: `job-${i}`, playerId, weekId: WEEK, sheddable: true });
  }
  while (await h.worker.tick()) { /* drain the queue */ }
  assert.deepEqual(h.acked, ['job-0', 'job-1', 'job-2']);
  assert.deepEqual(h.nacked, []);
  for (const p of ['aria', 'ben', 'cora']) {
    const ledger = h.store.get(`${p}:${WEEK}`);
    assert.ok(ledger.panels.length >= 2);
    assert.ok(ledger.totalCostUsd <= 0.05);
    assert.ok(ledger.panels.every((x) => !x.imageRef || x.imageRef.startsWith('redacted/')));
  }
  assert.equal(h.store.get(`aria:${WEEK}`).panels[2].imageRef, null);
});

test('cache hit skips narrator and costs nothing', async () => {
  const h = harness();
  const first = await h.worker.generate('ben', WEEK);
  const callsAfterFirst = h.calls();
  const second = await h.worker.generate('ben', WEEK);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.deepEqual(second.ledger, first.ledger);
  assert.equal(h.calls(), callsAfterFirst);
});

test('caps narration cost at ceiling and falls back on vendor outage', async () => {
  const capped = harness({ costPerPanel: 0.03, ceiling: 0.04 });
  const { ledger } = await capped.worker.generate('aria', WEEK);
  assert.equal(ledger.totalCostUsd, 0.03);
  assert.equal(capped.calls(), 1);
  assert.ok(ledger.panels.every((p) => p.narration.length > 0));

  const outage = harness({ failNarrator: true });
  const fallback = await outage.worker.generate('ben', WEEK);
  assert.equal(fallback.ledger.totalCostUsd, 0);
  assert.ok(fallback.ledger.panels.every((p) => p.narration.length > 0));
});

test('sheds work under load and nacks instead of acking on cache failure', async () => {
  const shed = harness({ shed: true });
  shed.jobs.push({ id: 'j1', playerId: 'aria', weekId: WEEK, sheddable: true });
  assert.equal(await shed.worker.tick(), false);
  assert.equal(shed.jobs.length, 1);

  const failing = harness({ failCache: true });
  failing.jobs.push({ id: 'j-fail', playerId: 'cora', weekId: WEEK, sheddable: true });
  await failing.worker.tick();
  assert.deepEqual(failing.acked, []);
  assert.deepEqual(failing.nacked, [{ id: 'j-fail', err: 'disk full' }]);
});
