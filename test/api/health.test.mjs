import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../../services/api/src/server.ts';

async function run(db, path) {
  const server = createServer({ db, clock: () => new Date(0) });
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
    return { status: res.status, body: await res.json() };
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const ok = { query: async () => ({ rows: [{ '?column?': 1 }] }), tx: async (f) => f(ok) };
const bad = { query: async () => { throw new Error('boom: secret'); }, tx: async () => {} };

test('/healthz is 200 without touching the db', async () => {
  const r = await run(bad, '/healthz');
  assert.equal(r.status, 200);
  assert.equal(r.body.at, '1970-01-01T00:00:00.000Z');
});
test('/readyz is 200 when SELECT 1 works', async () => {
  assert.equal((await run(ok, '/readyz')).status, 200);
});
test('/readyz is 503 and hides the error when the db fails', async () => {
  const r = await run(bad, '/readyz');
  assert.equal(r.status, 503);
  assert.ok(!JSON.stringify(r.body).includes('secret'));
});
test('unknown routes are 404', async () => {
  assert.equal((await run(ok, '/quests')).status, 404);
});
