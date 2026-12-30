import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgChallengeStore } from '../../services/api/src/identity/challenges-pg.ts';
import { createMemoryChallengeStore } from '../../services/api/src/identity/port.ts';
import { freshDb, skip } from './helper.mjs';

const T0 = Date.parse('2026-12-30T07:00:00.000Z');
const rec = (kind = 'assert', ttl = 60_000) => ({ rpId: 'rift.app', kind, expiresAt: T0 + ttl, usedAt: null });

/** The Postgres store answers as the memory store the identity service's tests already pin. */
for (const [name, open] of [['memory', async () => ({ store: createMemoryChallengeStore(), done: async () => {} })],
  ['postgres', async () => { const t = await freshDb(); return { store: createPgChallengeStore(t.db), done: t.done }; }]]) {
  test(`${name}: a challenge is consumed once, for its kind, before it expires`, { skip: name === 'postgres' && skip }, async () => {
    const { store, done } = await open();
    try {
      await store.insert('c1', rec('assert'));
      assert.equal(await store.consume('c1', 'register', T0), null, 'the wrong kind is refused');
      assert.deepEqual(await store.consume('c1', 'assert', T0), { challenge: 'c1', rpId: 'rift.app', kind: 'assert', expiresAt: new Date(T0 + 60_000).toISOString() });
      assert.equal(await store.consume('c1', 'assert', T0), null, 'a used challenge is refused');
      await store.insert('c2', rec('register'));
      assert.equal(await store.consume('c2', 'register', T0 + 60_000), null, 'an expired challenge is refused');
      assert.equal(await store.consume('missing', 'assert', T0), null);
      await assert.rejects(store.insert('c1', rec('assert')), 'a repeated challenge is refused');
    } finally { await done(); }
  });
}

test('postgres: of eight concurrent consumes of one challenge, exactly one wins', { skip }, async () => {
  const { db, done } = await freshDb();
  try {
    const store = createPgChallengeStore(db);
    await store.insert('race', rec('assert'));
    const wins = await Promise.all(Array.from({ length: 8 }, () => store.consume('race', 'assert', T0)));
    assert.equal(wins.filter(Boolean).length, 1);
    const { rows } = await db.query('SELECT used_at FROM passkey_challenges WHERE challenge = $1', ['race']);
    assert.equal(new Date(rows[0].used_at).getTime(), T0);
  } finally { await done(); }
});
