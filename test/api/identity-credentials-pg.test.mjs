import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgCredentialStore } from '../../services/api/src/identity/credentials-pg.ts';
import { createMemoryCredentialStore } from '../../services/api/src/identity/port.ts';
import { freshDb, skip } from './helper.mjs';

const cred = (id, signCount = 0) => ({ credentialId: id, playerId: 'p1', publicKey: `pem-${id}`, signCount });
const pgStore = async () => {
  const t = await freshDb();
  await t.db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  return { store: createPgCredentialStore(t.db), db: t.db, done: t.done };
};

/** The Postgres store answers as the memory store the identity service's tests already pin. */
for (const [name, open] of [['memory', async () => ({ store: createMemoryCredentialStore(), done: async () => {} })], ['postgres', pgStore]]) {
  test(`${name}: a credential saves once, reads back, and its sign count only moves forward`, { skip: name === 'postgres' && skip }, async () => {
    const { store, done } = await open();
    try {
      assert.equal(await store.save(cred('c1', 5)), true);
      assert.equal(await store.save({ ...cred('c1'), playerId: 'p1', publicKey: 'other' }), false, 'a registered id is refused');
      assert.deepEqual(await store.find('c1'), cred('c1', 5));
      assert.equal(await store.find('missing'), null);
      assert.equal(await store.advanceSignCount('c1', 5), false, 'the same count is a replay');
      assert.equal(await store.advanceSignCount('c1', 4), false, 'a lower count is a replay');
      assert.equal(await store.advanceSignCount('c1', 6), true);
      assert.equal((await store.find('c1')).signCount, 6);
      assert.equal(await store.advanceSignCount('missing', 1), false);
      assert.equal(await store.save(cred('zero')), true);
      assert.equal(await store.advanceSignCount('zero', 0), true, 'an authenticator that does not count stays at 0');
      assert.equal(await store.advanceSignCount('zero', 3), true);
      assert.equal(await store.advanceSignCount('zero', 0), false, 'once it counted, 0 is a replay');
    } finally { await done(); }
  });
}

test('postgres: concurrent assertions with one count advance it once; a deleted player takes its credentials', { skip }, async () => {
  const { store, db, done } = await pgStore();
  try {
    await store.save(cred('race', 1));
    const wins = await Promise.all(Array.from({ length: 8 }, () => store.advanceSignCount('race', 2)));
    assert.equal(wins.filter(Boolean).length, 1);
    await assert.rejects(store.save({ ...cred('ghost'), playerId: 'nobody' }), 'a credential needs a player');
    await db.query("DELETE FROM players WHERE id = 'p1'");
    assert.equal(await store.find('race'), null);
  } finally { await done(); }
});
