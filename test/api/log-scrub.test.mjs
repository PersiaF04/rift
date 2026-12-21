import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIVATE_FIELD, scrubPrivate, spanLogger } from '../../services/api/src/telemetry/log.ts';
import { toOtlpLogRecord } from '../../services/api/src/telemetry/otlp-logs.ts';

const span = { spanContext: () => ({ traceId: 'T'.repeat(32), spanId: 'S'.repeat(16) }) };

test('PRIVATE_FIELD blocks proof nonces, invite codes, frames and images', () => {
  for (const key of ['nonce', 'serverNonce', 'inviteCode', 'invite_token', 'frame', 'frameBytes', 'image', 'imageUrl']) {
    assert.ok(PRIVATE_FIELD.test(key), `PRIVATE_FIELD must block ${key}`);
  }
  for (const key of ['taskType', 'householdId', 'status']) assert.equal(PRIVATE_FIELD.test(key), false, key);
});

test('scrubPrivate drops private keys at every depth, including inside arrays', () => {
  const input = {
    taskType: 'dishes',
    proof: { nonce: 'N-1', attest: { token: 'A-1', kind: 'app_attest' }, frames: [{ frame: 'F', w: 390 }] },
    members: [{ email: 'a@b.c', role: 'owner', contact: { phone: '555' } }],
  };
  assert.deepEqual(scrubPrivate(input), {
    taskType: 'dishes',
    proof: { attest: { kind: 'app_attest' } },
    members: [{ role: 'owner', contact: {} }],
  });
  assert.equal(input.proof.nonce, 'N-1', 'input is not mutated');
});

test('scrubPrivate survives cycles and keeps shared non-cyclic references', () => {
  const shared = { kind: 'k', secret: 's' };
  const a = { left: shared, right: shared };
  a.self = a;
  assert.deepEqual(scrubPrivate(a), { left: { kind: 'k' }, right: { kind: 'k' }, self: '[Circular]' });
});

test('spanLogger writes no nested private values', () => {
  const out = [];
  spanLogger((l) => out.push(l), span, () => new Date(0))('info', 'proof.intake', {
    proofId: 'p1', meta: { image: { url: 'https://x/raw.jpg' }, invite: 'INV-9', nested: [{ authorization: 'Bearer Z', ok: true }] },
  });
  assert.ok(!/raw\.jpg|INV-9|Bearer Z/.test(out[0]), out[0]);
  assert.deepEqual(JSON.parse(out[0]).meta, { nested: [{ ok: true }] });
  assert.equal(JSON.parse(out[0]).proofId, 'p1');
});

test('toOtlpLogRecord scrubs nested private fields from raw lines', () => {
  const rec = toOtlpLogRecord(JSON.stringify({ at: '2026-01-01T00:00:00.000Z', level: 'info', msg: 'm', ctx: { password: 'pw', step: 2 } }));
  assert.deepEqual(rec.attributes, [{ key: 'ctx', value: { stringValue: '{"step":2}' } }]);
});
