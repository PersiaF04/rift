import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { freshDb, skip } from './helper.mjs';

const SECRET = 'wiring-secret-wiring-secret-wiring-0';

test('without SESSION_SECRET no /v1 router is built', () => {
  const db = { query: async () => ({ rows: [] }), tx: async (f) => f(db) };
  assert.equal(createV1(db, {}), undefined);
  assert.equal(createV1(db, { SESSION_SECRET: '   ' }), undefined);
  assert.throws(() => createV1(db, { SESSION_SECRET: 'short' }), /at least 32/);
});

test('sign in anonymously, then read status, all on Postgres', { skip }, async () => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: SECRET }) });
  await new Promise((r) => server.listen(0, r));
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const signIn = (key) => fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': key } }).then((r) => r.json());
  try {
    const auth = await signIn('wiring-key-1');
    assert.equal((await signIn('wiring-key-1')).playerId, auth.playerId);
    const res = await fetch(url('/v1/player/status'), { headers: { authorization: `Bearer ${auth.token}` } });
    assert.equal(res.status, 200);
    const status = await res.json();
    assert.deepEqual([status.rank, status.xp, status.xpToNextRank, status.trialEligible], ['E', 0, 500, false]);
    assert.equal((await fetch(url('/v1/player/status'))).status, 401);
  } finally {
    await new Promise((r) => server.close(r));
    await done();
  }
});
