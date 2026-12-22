// Serialization-failure retries in the Postgres Db adapter back off with jitter instead of retrying in lockstep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgDb, MAX_ATTEMPTS, retryDelayMs } from '../../services/api/src/db/pg.ts';
import { DB_URL, skip } from './helper.mjs';

test('retryDelayMs is full jitter: 0 to 5*2^attempt ms, capped at 200 ms', () => {
  assert.equal(retryDelayMs(1, () => 0), 0);
  assert.equal(retryDelayMs(1, () => 0.999), 9);
  assert.equal(retryDelayMs(3, () => 0.5), 20);
  assert.equal(retryDelayMs(10, () => 0.999), 199);
});

function db(waits) {
  return createPgDb(DB_URL, { max: 1, wait: async (ms) => { waits.push(ms); } });
}
const fail = (code) => Object.assign(new Error(code), { code });

test('retries 40001 and 40P01 with a backoff before each retry, then returns', { skip }, async (t) => {
  const waits = [], pg = db(waits);
  t.after(() => pg.close());
  let calls = 0;
  const out = await pg.tx(async (q) => {
    calls++;
    if (calls === 1) throw fail('40001');
    if (calls === 2) throw fail('40P01');
    return (await q.query('SELECT 1 AS one')).rows[0].one;
  }, { isolation: 'SERIALIZABLE' });
  assert.equal(out, 1);
  assert.equal(calls, 3);
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 0 && waits[0] < 10 && waits[1] >= 0 && waits[1] < 20, String(waits));
});

test('gives up after MAX_ATTEMPTS and never retries other errors', { skip }, async (t) => {
  const waits = [], pg = db(waits);
  t.after(() => pg.close());
  let calls = 0;
  await assert.rejects(pg.tx(async () => { calls++; throw fail('40001'); }), { code: '40001' });
  assert.equal(calls, MAX_ATTEMPTS);
  assert.equal(waits.length, MAX_ATTEMPTS - 1);
  calls = 0;
  await assert.rejects(pg.tx(async () => { calls++; throw fail('23505'); }), { code: '23505' });
  assert.equal(calls, 1);
});
