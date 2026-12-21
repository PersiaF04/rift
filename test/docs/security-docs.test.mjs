import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRIVATE_FIELD } from '../../services/api/src/telemetry/log.ts';

const read = (p) => readFileSync(p, 'utf8');

test('threat model covers attestation, redaction, payments and households with tracked issues', () => {
  const doc = read('docs/threat-model.md');
  for (const area of ['## Attestation', '## Redaction', '## Payments', '## Households']) {
    assert.ok(doc.includes(area), `missing section ${area}`);
  }
  const rows = doc.split('\n').filter((l) => /^\| /.test(l) && !l.startsWith('| Threat ') && !l.startsWith('| ---'));
  assert.ok(rows.length >= 12, `expected at least 12 threat rows, got ${rows.length}`);
  for (const row of rows) {
    assert.match(row, /\|\s*(High|Medium|Low)\s*\|/, `row missing severity: ${row}`);
    assert.match(row, /#\d+\s*\|$/, `row missing tracked issue: ${row}`);
  }
});

test('data inventory covers every store and external processor in architecture.yaml', () => {
  const arch = read('docs/architecture/architecture.yaml');
  const inv = read('docs/data-inventory.md');
  const ids = [...arch.matchAll(/^\s*- id:\s*([\w-]+)\n\s*kind:\s*(database|external)\b/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 8, `expected >=8 stores/externals in architecture.yaml, got ${ids.length}`);
  for (const id of ids) {
    assert.ok(inv.includes(`\`${id}\``), `docs/data-inventory.md is missing ${id}`);
  }
  assert.match(inv, /zero-retention/i);
  assert.match(inv, /30 d|30 days/i);
  assert.match(inv, /export/i);
});

test('env example has no values and telemetry log filter blocks private fields', () => {
  const envLines = read('services/api/.env.example').split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
  for (const line of envLines) assert.match(line, /^[A-Z0-9_]+=$/, `non-empty secret in .env.example: ${line}`);
  for (const key of ['idempotencyKey', 'authorization', 'cookie', 'accessToken', 'apiSecret', 'password', 'email', 'phone']) {
    assert.ok(PRIVATE_FIELD.test(key), `PRIVATE_FIELD must block ${key}`);
  }
});
