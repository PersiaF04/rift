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
    { method: 'PUT', path: '/v1/thing', idempotent: true, handle: async ({ body }) => ({ status: 200, body: { n: ++n, put: body } }) },
    { method: 'DELETE', path: '/v1/thing', idempotent: true, handle: async ({ body }) => ({ status: 200, body: { n: ++n, deleted: true, body } }) },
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

test('PUT parses its JSON body and DELETE never reads one; both are keyed and replay like POST', () => withV1(routes(), async (call) => {
  const put = await call('/v1/thing', { method: 'PUT', body: '{"tone":"dry"}', headers: { 'idempotency-key': KEY } });
  assert.deepEqual(put, { status: 200, body: { n: 1, put: { tone: 'dry' } } });
  assert.deepEqual(await call('/v1/thing', { method: 'PUT', body: '{"tone":"warm"}', headers: { 'idempotency-key': KEY } }), put);
  assert.deepEqual(await call('/v1/thing', { method: 'PUT', body: '{', headers: { 'idempotency-key': 'key-00000002' } }), { status: 400, body: env('invalid_json') });
  assert.deepEqual(await call('/v1/thing', { method: 'PUT', headers: {} }), { status: 400, body: env('idempotency_key_required') });
  const del = await call('/v1/thing', { method: 'DELETE', body: '{', headers: { 'idempotency-key': 'key-00000003' } });
  assert.deepEqual(del, { status: 200, body: { n: 2, deleted: true, body: {} } });
  assert.deepEqual(await call('/v1/thing', { method: 'DELETE', headers: { 'idempotency-key': 'key-00000003' } }), del);
  assert.deepEqual(await call('/v1/thing', { method: 'DELETE' }), { status: 400, body: env('idempotency_key_required') });
  assert.deepEqual(await call('/v1/thing'), { status: 404, body: env('not_found') });
}));

test('a JSON body holding U+0000 in any string or key is a 400 invalid_text and runs nothing', () => withV1(routes(), async (call) => {
  const nul = env('invalid_text', 'text cannot contain U+0000');
  const post = (body, key) => call('/v1/count', { body, headers: { 'idempotency-key': key } });
  assert.deepEqual(await post('{"title":"a\\u0000b"}', 'key-nul-0001'), { status: 400, body: nul });
  assert.deepEqual(await post('{"deep":[{"x":["ok","\\u0000"]}]}', 'key-nul-0002'), { status: 400, body: nul });
  assert.deepEqual(await post('{"k\\u0000":1}', 'key-nul-0003'), { status: 400, body: nul });
  assert.deepEqual(await call('/v1/thing', { method: 'PUT', body: '"\\u0000"', headers: { 'idempotency-key': 'key-nul-0004' } }), { status: 400, body: nul });
  const fine = await post('{"title":"a\\\\u0000b","n":0,"none":null}', 'key-nul-0005');
  assert.deepEqual(fine, { status: 201, body: { n: 1, got: { title: 'a\\u0000b', n: 0, none: null }, fresh: true } }, 'an escaped backslash is plain text; nothing ran before');
  assert.equal((await post('{"title":"ok"}', 'key-nul-0001')).body.n, 2, 'a refused body stored nothing under its key');
}));

test('a body nested thousands deep, within the size limit, is checked without overflowing the stack', () => withV1(routes(), async (call) => {
  const depth = Math.floor((MAX_BODY_BYTES - 16) / 2);
  const deep = (inner) => '['.repeat(depth) + inner + ']'.repeat(depth);
  // /v1/teapot doesn't echo its body (a reply that deep can't be serialised); its 418 shows the check let the body through.
  const nul = await call('/v1/teapot', { body: deep('"\\u0000"') });
  assert.deepEqual([nul.status, nul.body.error.code], [400, 'invalid_text']);
  assert.deepEqual((await call('/v1/teapot', { body: deep('"ok"') })).status, 418, 'a deep body without U+0000 reaches the handler');
}));
