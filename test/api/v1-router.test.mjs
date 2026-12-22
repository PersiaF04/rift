import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, MAX_BODY_BYTES } from '../../services/api/src/http/router.ts';
import { withV1 } from './support/v1.mjs';

const KEY = 'key-00000001';
const env = (code, message = code) => ({ error: { code, message } });

function routes() {
  let n = 0;
  return [
    { method: 'POST', path: '/v1/count', idempotent: true, handle: async ({ body }) => ({ status: 201, body: { n: ++n, got: body } }), finish: (b) => ({ ...b, fresh: true }) },
    { method: 'GET', path: '/v1/echo/:id', handle: async ({ params }) => ({ status: 200, body: params }) },
    { method: 'POST', path: '/v1/teapot', handle: async () => { throw new HttpError(418, 'teapot', 'short and stout'); } },
    { method: 'POST', path: '/v1/boom', handle: async () => { throw new Error('secret detail'); } },
  ];
}

test('idempotent routes run once per key, replay the stored reply and apply finish on both', () => withV1(routes(), async (call) => {
  const first = await call('/v1/count', { body: '{"a":1}', headers: { 'idempotency-key': KEY } });
  assert.deepEqual(first, { status: 201, body: { n: 1, got: { a: 1 }, fresh: true } });
  assert.deepEqual(await call('/v1/count', { headers: { 'idempotency-key': KEY } }), first);
  assert.equal((await call('/v1/count', { headers: { 'idempotency-key': 'key-00000002' } })).body.n, 2);
}));

test('v1 errors share one envelope: missing key, bad JSON, oversize body, unknown route or method', () => withV1(routes(), async (call) => {
  assert.deepEqual(await call('/v1/count'), { status: 400, body: env('idempotency_key_required') });
  assert.deepEqual(await call('/v1/count', { headers: { 'idempotency-key': 'short' } }), { status: 400, body: env('idempotency_key_required') });
  assert.deepEqual(await call('/v1/count', { body: '{', headers: { 'idempotency-key': KEY } }), { status: 400, body: env('invalid_json') });
  assert.equal((await call('/v1/count', { body: 'x'.repeat(MAX_BODY_BYTES + 1), headers: { 'idempotency-key': KEY } })).status, 413);
  assert.deepEqual(await call('/v1/nope', { method: 'GET' }), { status: 404, body: env('not_found') });
  assert.equal((await call('/v1/count', { method: 'GET' })).status, 404);
}));

test('path params decode; handler errors map to the envelope; unexpected errors hide details', () => withV1(routes(), async (call) => {
  assert.deepEqual((await call('/v1/echo/a%20b', { method: 'GET' })).body, { id: 'a b' });
  assert.deepEqual(await call('/v1/teapot'), { status: 418, body: env('teapot', 'short and stout') });
  const r = await call('/v1/boom');
  assert.deepEqual(r, { status: 500, body: env('internal', 'internal error') });
  assert.equal((await call('/healthz', { method: 'GET' })).status, 200);
  assert.deepEqual((await call('/quests', { method: 'GET' })).body, { error: 'not found' });
}));
