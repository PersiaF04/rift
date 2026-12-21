import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';
import { DERIVED_ARTEFACT_KINDS, createDerivedErasureSink, verifyDerivedErasure } from '../../services/api/src/account/erasure.ts';

function createMemoryOutbox() {
  const events = [], cursors = new Map(), dead = [];
  return {
    events, dead,
    append(type, payload) { const e = { pos: events.length + 1, type, payload }; events.push(e); return e; },
    async withLock(_c, fn) { return fn(); },
    async cursor(c) { return cursors.get(c) ?? 0; },
    async readAfter(after, limit) { return events.filter((e) => e.pos > after).slice(0, limit); },
    async advance(c, pos) { cursors.set(c, pos); },
    async deadLetter(c, ev, error) { dead.push({ c, pos: ev.pos, error }); cursors.set(c, ev.pos); },
  };
}

function createFakeStore(kind, initial, failOnceFor = null) {
  const rows = initial.map((r) => ({ ...r }));
  let failed = false;
  return {
    kind, rows,
    async purgePlayer(playerId) {
      if (failOnceFor === playerId && !failed) { failed = true; throw new Error(`${kind} transient failure`); }
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].playerId === playerId) rows.splice(i, 1);
      return before - rows.length;
    },
    async countForPlayer(playerId) { return rows.filter((r) => r.playerId === playerId).length; },
  };
}

function seedAllArtefacts({ failMediaOnce = false } = {}) {
  return [
    createFakeStore('ledgers', [{ playerId: 'p-del', id: 'l1' }, { playerId: 'p-del', id: 'l2' }, { playerId: 'p-keep', id: 'l3' }]),
    createFakeStore('leaderboards', [{ playerId: 'p-del', board: 'global' }, { playerId: 'p-del', board: 'house-1' }, { playerId: 'p-keep', board: 'global' }]),
    createFakeStore('media', [{ playerId: 'p-del', key: 'proofs/p-del/1.jpg' }, { playerId: 'p-keep', key: 'proofs/p-keep/1.jpg' }], failMediaOnce ? 'p-del' : null),
    createFakeStore('caches', [{ playerId: 'p-del', key: 'profile:p-del' }, { playerId: 'p-del', key: 'session:p-del' }, { playerId: 'p-keep', key: 'profile:p-keep' }]),
    createFakeStore('analytics', [{ playerId: 'p-del', event: 'rift.cleared' }, { playerId: 'p-keep', event: 'rift.cleared' }]),
  ];
}

test('hard-delete outbox event purges every derived artefact kind without touching other players', async () => {
  const stores = seedAllArtefacts(), receipts = [], outbox = createMemoryOutbox();
  outbox.append('xp.awarded', { playerId: 'p-del', amount: 50 });
  outbox.append('account.hard_deleted', { playerId: 'p-del', tombstoneId: 'tomb-1' });
  const sink = createDerivedErasureSink({ stores, onReceipt: (r) => receipts.push(r) });
  await createRelay({ consumer: 'erasure', store: outbox, sinks: [sink] }).tick();

  assert.deepEqual(outbox.dead, []);
  assert.deepEqual(await verifyDerivedErasure(stores, 'p-del'), {
    clean: true, remaining: { ledgers: 0, leaderboards: 0, media: 0, caches: 0, analytics: 0 },
  });
  const keep = await verifyDerivedErasure(stores, 'p-keep');
  assert.equal(keep.clean, false);
  assert.deepEqual(keep.remaining, { ledgers: 1, leaderboards: 1, media: 1, caches: 1, analytics: 1 });
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].tombstoneId, 'tomb-1');
  assert.notEqual(receipts[0].playerIdHash, 'p-del');
  assert.match(receipts[0].playerIdHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(receipts[0].purged, { ledgers: 2, leaderboards: 2, media: 1, caches: 2, analytics: 1 });
});

test('transient store failure retries via outbox relay and completes erasure idempotently', async () => {
  const stores = seedAllArtefacts({ failMediaOnce: true }), outbox = createMemoryOutbox();
  outbox.append('account.hard_deleted', { playerId: 'p-del', tombstoneId: 'tomb-2' });
  const sink = createDerivedErasureSink({ stores });
  await createRelay({ consumer: 'erasure', store: outbox, sinks: [sink], maxAttempts: 3 }).tick();
  assert.deepEqual(outbox.dead, []);
  assert.equal((await verifyDerivedErasure(stores, 'p-del')).clean, true);
  await sink.apply(outbox.events[0]);
  assert.equal((await verifyDerivedErasure(stores, 'p-del')).clean, true);
});

test('missing or duplicate artefact store fails loudly at sink creation', () => {
  const partial = seedAllArtefacts().filter((s) => s.kind !== 'analytics');
  assert.throws(() => createDerivedErasureSink({ stores: partial }), /missing derived stores: analytics/);
  const dup = [...seedAllArtefacts(), createFakeStore('media', [])];
  assert.throws(() => createDerivedErasureSink({ stores: dup }), /duplicate derived store kind/);
});

test('restore from pre-deletion backup replays tombstone and prevents resurrection', async () => {
  const restored = seedAllArtefacts(), outbox = createMemoryOutbox();
  outbox.append('account.hard_deleted', { playerId: 'p-del', tombstoneId: 'tomb-restore' });
  const sink = createDerivedErasureSink({ stores: restored });
  await createRelay({ consumer: 'restore-erasure', store: outbox, sinks: [sink] }).tick();
  assert.equal((await verifyDerivedErasure(restored, 'p-del')).clean, true);
  assert.equal((await verifyDerivedErasure(restored, 'p-keep')).clean, false);
});

test('backup policy documents all five derived artefact kinds, 30-day retention, and anti-resurrection', () => {
  const doc = readFileSync(new URL('../../docs/backup-policy.md', import.meta.url), 'utf8').toLowerCase();
  for (const kind of DERIVED_ARTEFACT_KINDS) assert.match(doc, new RegExp(kind), `missing ${kind}`);
  assert.match(doc, /30-day|30 days/);
  assert.match(doc, /tombstone/);
  assert.match(doc, /resurrect/);
  assert.match(doc, /zero-retention/);
});
