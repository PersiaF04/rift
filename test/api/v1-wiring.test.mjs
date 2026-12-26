import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { readFileSync } from 'node:fs';
import { freshDb, skip } from './helper.mjs';

const SECRET = 'wiring-secret-wiring-secret-wiring-0';

test('without SESSION_SECRET no /v1 router is built', () => {
  const db = { query: async () => ({ rows: [] }), tx: async (f) => f(db) };
  assert.equal(createV1(db, {}), undefined);
  assert.equal(createV1(db, { SESSION_SECRET: '   ' }), undefined);
  assert.throws(() => createV1(db, { SESSION_SECRET: 'short' }), /at least 32/);
});

test('createV1 hands stores only the keyed db: raw `db` is used just to build it and the idempotency port', () => {
  // A store on the raw pool checks out a second connection inside a keyed route while the key's transaction holds
  // one, so a full pool deadlocks (#746, #749, #751). The one-connection-pool tests catch the routes they call; this
  // catches a newly mounted store before anyone writes such a test.
  const src = readFileSync(new URL('../../services/api/src/v1.ts', import.meta.url), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
  const body = src.slice(src.indexOf('export function createV1('));
  const uses = [...body.matchAll(/[\w.]*\(?\bdb\b[^,)]*/g)].map((m) => m[0]);
  assert.deepEqual(uses, ['createV1(db: Db', 'inIdempotentTx(db', 'dbIdempotency(db'], 'give new stores `keyed`, not `db`');
});

test('sign in anonymously, read status, read and open a Rift from the board and get its nonce, all on Postgres', { skip }, async () => {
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
    const bearer = { authorization: `Bearer ${auth.token}` };
    assert.deepEqual(await fetch(url('/v1/account'), { headers: bearer }).then((r) => r.json()), { playerId: auth.playerId, anonymous: true });
    const riftId = (await (await fetch(url('/v1/quests/board'), { headers: bearer })).json()).rifts[0].id;
    assert.equal((await fetch(url(`/v1/rifts/${encodeURIComponent(riftId)}`), { headers: bearer }).then((r) => r.json())).id, riftId);
    const accept = () => fetch(url(`/v1/rifts/${encodeURIComponent(riftId)}/accept`), { method: 'POST', headers: { ...bearer, 'idempotency-key': 'wiring-accept-1' } }).then((r) => r.json());
    const opened = await accept();
    assert.deepEqual([opened.riftId, Number.isNaN(Date.parse(opened.startedAt))], [riftId, false]);
    assert.deepEqual(await accept(), opened);
    const nonce = await fetch(url(`/v1/rifts/${encodeURIComponent(riftId)}/nonce`), { method: 'POST', headers: bearer }).then((r) => r.json());
    assert.equal(typeof nonce.value, 'string');
    // A new player is below the D threshold: no trial to show, and starting one is refused.
    assert.equal(await fetch(url('/v1/player/rank-trial'), { headers: bearer }).then((r) => r.json()), null);
    const trial = await fetch(url('/v1/player/rank-trial'), { method: 'POST', headers: { ...bearer, 'idempotency-key': 'wiring-trial-1' } });
    assert.deepEqual([trial.status, (await trial.json()).error.code], [409, 'below_threshold']);
    const echoes = await fetch(url('/v1/echoes'), { headers: bearer }).then((r) => r.json());
    assert.deepEqual([echoes.length > 0, echoes.every((e) => e.moments.length === 0 && !e.earnedAt)], [true, true]);
  } finally {
    await new Promise((r) => server.close(r));
    await done();
  }
});
