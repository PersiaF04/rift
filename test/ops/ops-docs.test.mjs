import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runbooks = readFileSync('docs/ops/runbooks.md', 'utf8');
const drill = readFileSync('docs/ops/restore-drill.md', 'utf8');

test('runbooks cover vendor outage, queue backlog and cost spike', () => {
  for (const heading of ['## 1. Vendor outage', '## 2. Queue backlog', '## 3. Cost spike']) {
    assert.ok(runbooks.includes(heading), `missing ${heading}`);
  }
  assert.equal((runbooks.match(/\*\*Trigger:\*\*/g) ?? []).length, 3);
  assert.equal((runbooks.match(/\*\*Immediate mitigation:\*\*/g) ?? []).length, 3);
  assert.equal((runbooks.match(/\*\*Recovery and verification:\*\*/g) ?? []).length, 3);
});

test('runbooks enforce core resilience rules from AGENTS.md', () => {
  assert.match(runbooks, /pending verification/i);
  assert.match(runbooks, /never reject a proof/i);
  assert.match(runbooks, /media-workers/);
  assert.match(runbooks, /429.*Retry-After|Retry-After.*429/i);
});

test('restore drill documents commands, outbox rebuild and a recorded pass', () => {
  assert.match(drill, /pg_dump/);
  assert.match(drill, /pg_restore/);
  assert.match(drill, /services\/api\/db\/proof\.sql/);
  assert.match(drill, /outbox/i);
  const rows = drill
    .split('\n')
    .filter((line) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(line));
  assert.ok(rows.length >= 1, 'expected at least one dated drill log entry');
  assert.match(rows[0], /\b\d+\s*ms\b/);
  assert.match(rows[0], /\bPass\b/);
});

test('ops docs contain no hardcoded credentials or secret URLs', () => {
  for (const [name, text] of [['runbooks.md', runbooks], ['restore-drill.md', drill]]) {
    assert.doesNotMatch(text, /postgres(?:ql)?:\/\/[^/\s]+:[^@\s]+@/i, `${name} leaks db creds`);
    assert.doesNotMatch(text, /(?:ghp_|sk-|xoxb-)[A-Za-z0-9_-]{10,}/, `${name} leaks token`);
  }
});
