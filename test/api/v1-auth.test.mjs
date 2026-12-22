import test from 'node:test';
import assert from 'node:assert/strict';
import { accountRoutes, createMemoryAccountStore, createSessionSigner } from '../../services/api/src/accounts/index.ts';
import { withV1 } from './support/v1.mjs';

const SECRET = 's'.repeat(32);

function setup() {
  let n = 0;
  const store = createMemoryAccountStore();
  const sessions = createSessionSigner(SECRET, () => 1_000);
  const routes = accountRoutes({ accounts: { store, now: () => 1_000, newId: () => `p-${++n}` }, sessions });
  return { store, sessions, routes };
}

test('POST /v1/auth/anonymous creates an anonymous player with a verifiable token', async () => {
  const { store, sessions, routes } = setup();
  await withV1(routes, async (call) => {
    const r = await call('/v1/auth/anonymous', { headers: { 'idempotency-key': 'key-00000001' } });
    assert.equal(r.status, 201);
    assert.deepEqual({ playerId: r.body.playerId, status: r.body.status }, { playerId: 'p-1', status: 'anonymous' });
    assert.equal(sessions.verify(r.body.token), 'p-1');
    const saved = await store.tx((tx) => tx.getPlayer('p-1'), { isolation: 'SERIALIZABLE' });
    assert.equal(saved.status, 'anonymous');
  });
});

test('a retried sign-in replays the same player and a fresh key makes a new one', async () => {
  const { sessions, routes } = setup();
  await withV1(routes, async (call) => {
    const headers = { 'idempotency-key': 'key-00000001' };
    const [a, b] = await Promise.all([call('/v1/auth/anonymous', { headers }), call('/v1/auth/anonymous', { headers })]);
    assert.deepEqual([a.body.playerId, b.body.playerId], ['p-1', 'p-1']);
    assert.equal(sessions.verify(b.body.token), 'p-1');
    const other = await call('/v1/auth/anonymous', { headers: { 'idempotency-key': 'key-00000002' } });
    assert.equal(other.body.playerId, 'p-2');
    assert.equal((await call('/v1/auth/anonymous')).body.error.code, 'idempotency_key_required');
  });
});

test('session tokens reject tampering, another secret, expiry and short secrets', () => {
  let t = 0;
  const s = createSessionSigner(SECRET, () => t, 10);
  const tok = s.issue('p-9');
  assert.equal(s.verify(tok), 'p-9');
  assert.equal(s.verify(`${tok}x`), null);
  assert.equal(s.verify(`${tok}.x`), null);
  assert.equal(s.verify('garbage'), null);
  assert.equal(createSessionSigner('o'.repeat(32), () => 0).verify(tok), null);
  t = 11;
  assert.equal(s.verify(tok), null);
  assert.throws(() => createSessionSigner('short', () => 0), /at least 32/);
});
