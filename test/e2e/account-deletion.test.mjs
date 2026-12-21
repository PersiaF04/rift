import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';
import {
  ARTEFACT_KINDS, createDeletionSinks, executeHardDelete, replayTombstonesOnRestore,
} from '../../services/api/src/privacy/deletion-cascade.ts';

const SEEDED = {
  ledgers: { 'p-target': ['ledger-w1', 'share-tok-1'], 'p-other': ['ledger-w1-other'] },
  leaderboards: { 'p-target': ['hh-1:420', 'friends:420'], 'p-other': ['hh-1:510'] },
  media: { 'p-target': ['s3://kept/p-target/proof-1.enc'], 'p-other': ['s3://kept/p-other/proof-9.enc'] },
  caches: { 'p-target': ['presence:p-target', 'ratelimit:p-target'], 'p-other': ['presence:p-other'] },
  analytics: { 'p-target': ['evt-install', 'evt-clear'], 'p-other': ['evt-clear-other'] },
};

function memoryStore(kind, initial, failOnce) {
  const items = new Map(Object.entries(initial).map(([k, v]) => [k, [...v]]));
  let failed = false;
  return {
    kind,
    async countFor(id) { return (items.get(id) ?? []).length; },
    async purgeAccount(id) {
      if (failOnce && !failed) { failed = true; throw new Error(`${kind} transient error`); }
      const n = (items.get(id) ?? []).length;
      items.delete(id);
      return n;
    },
  };
}

function createHarness({ failOnceKind } = {}) {
  const accounts = new Set(['p-target', 'p-other']), tombstones = [], events = [], cursors = {}, dead = [];
  const primary = { hasAccount: async (id) => accounts.has(id), deleteAccount: async (id) => void accounts.delete(id) };
  const tombstoneStore = { record: async (t) => void tombstones.push(t), list: async () => [...tombstones] };
  const outbox = {
    async append(type, payload) { const pos = events.length + 1; events.push({ pos, type, payload }); return pos; },
    async withLock(_c, fn) { return fn(); },
    async cursor(c) { return cursors[c] ?? 0; },
    async readAfter(after, limit) { return events.filter((e) => e.pos > after).slice(0, limit); },
    async advance(c, pos) { cursors[c] = pos; },
    async deadLetter(c, e, error) { dead.push({ pos: e.pos, error }); cursors[c] = e.pos; },
  };
  const stores = Object.fromEntries(ARTEFACT_KINDS.map((k) => [k, memoryStore(k, SEEDED[k], k === failOnceKind)]));
  const relay = createRelay({ consumer: 'deletion', store: outbox, sinks: createDeletionSinks(stores) });
  return { primary, tombstoneStore, outbox, stores, relay, dead, cursors };
}

const deleteTarget = (h) => executeHardDelete(
  { primary: h.primary, tombstones: h.tombstoneStore, outbox: h.outbox, clock: () => new Date('2026-12-21T12:00:00Z') },
  { accountId: 'p-target', requestedAt: new Date('2026-12-01T12:00:00Z') },
);

test('e2e account deletion removes every seeded artefact kind and preserves other accounts', async () => {
  const h = createHarness();
  for (const k of ARTEFACT_KINDS) assert.ok((await h.stores[k].countFor('p-target')) > 0, `seed ${k}`);
  const { tombstone, outboxPos } = await deleteTarget(h);
  assert.equal(outboxPos, 1);
  assert.equal(tombstone.hardDeleteDueAt, '2026-12-31T12:00:00.000Z');
  assert.equal(await h.relay.tick(), 1);
  assert.deepEqual(h.dead, []);
  assert.equal(await h.primary.hasAccount('p-target'), false);
  assert.equal(await h.primary.hasAccount('p-other'), true);
  for (const k of ARTEFACT_KINDS) {
    assert.equal(await h.stores[k].countFor('p-target'), 0, `${k} purged`);
    assert.ok((await h.stores[k].countFor('p-other')) > 0, `${k} intact for other player`);
  }
  h.cursors.deletion = 0; // Idempotent replay after cursor reset succeeds cleanly.
  assert.equal(await h.relay.tick(), 1);
  assert.deepEqual(h.dead, []);
});

test('transient derived-store failure retries through outbox relay without dead-lettering', async () => {
  const h = createHarness({ failOnceKind: 'media' });
  await deleteTarget(h);
  assert.equal(await h.relay.tick(), 1);
  assert.deepEqual(h.dead, []);
  for (const k of ARTEFACT_KINDS) assert.equal(await h.stores[k].countFor('p-target'), 0);
});

test('backup restore replays audit tombstones so deleted accounts never resurrect', async () => {
  const before = createHarness();
  await deleteTarget(before);
  const restored = createHarness();
  assert.equal(await replayTombstonesOnRestore(before.tombstoneStore, restored.primary, restored.stores), 1);
  assert.equal(await restored.primary.hasAccount('p-target'), false);
  for (const k of ARTEFACT_KINDS) {
    assert.equal(await restored.stores[k].countFor('p-target'), 0, `restored ${k} purged`);
    assert.ok((await restored.stores[k].countFor('p-other')) > 0);
  }
});

test('backup policy documents all five artefact kinds, 30-day SLA and tombstone replay', () => {
  const doc = readFileSync('docs/privacy/deletion-backup-policy.md', 'utf8');
  for (const term of ['Ledgers', 'Leaderboards', 'Media', 'Caches', 'Analytics', '30 days', 'tombstone']) {
    assert.match(doc, new RegExp(term, 'i'), `missing ${term}`);
  }
});
