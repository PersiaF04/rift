import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createPgDb } from '../../services/api/src/db/pg.ts';
import { withIdempotency } from '../../services/api/src/idempotency.ts';

const DB_URL = process.env.DATABASE_URL ?? '';
const skip = DB_URL ? false : (process.env.CI ? (() => { throw new Error('DATABASE_URL is required in CI'); })() : 'DATABASE_URL not set');

test('withIdempotency runs effect once and replays stored response on concurrent retry', { skip }, async () => {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = createPgDb(DB_URL, { max: 2 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPgDb(DB_URL, { schema, max: 4 });
  try {
    await db.query('CREATE TABLE idempotency_keys (scope text NOT NULL, key text NOT NULL, response jsonb, PRIMARY KEY (scope, key))');
    let runs = 0;
    const run = () => withIdempotency(db, 'test:p1', 'k1', async () => ({ n: ++runs }));
    const [a, b] = await Promise.all([run(), run()]);
    assert.deepEqual([a.replayed, b.replayed].sort(), [false, true]);
    assert.deepEqual(a.response, { n: 1 });
    assert.deepEqual(b.response, { n: 1 });
    assert.equal(runs, 1);
  } finally {
    await db.close();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.close();
  }
});
