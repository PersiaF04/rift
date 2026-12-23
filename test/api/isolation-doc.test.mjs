import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DUEL_SETTLEMENT_ISOLATION } from '../../services/api/src/modules/social/duels.ts';

const root = new URL('../../', import.meta.url);
const doc = readFileSync(new URL('docs/isolation.md', root), 'utf8');
const rows = doc.split('\n').filter((l) => l.startsWith('| ') && !/^\| (Race|---)/.test(l))
  .map((l) => l.slice(1, -1).split(' | ').map((c) => c.trim()))
  .map(([race, isolation, mechanism, backstop]) => ({ race, isolation, mechanism, backstop }));
const LEVELS = new Set(['`READ COMMITTED`', '`REPEATABLE READ`', '`SERIALIZABLE`']);
const rowFor = (re) => rows.find((r) => re.test(r.race));

test('every AGENTS.md race (XP grants, rota claims, duel results) has a row', () => {
  for (const re of [/^XP grant/, /^Rota slot claim/, /^Duel result/]) assert.ok(rowFor(re), `missing row for ${re}`);
});

test('every row names a real isolation level, a mechanism and a backstop', () => {
  assert.ok(rows.length >= 9);
  for (const r of rows) {
    assert.ok(LEVELS.has(r.isolation), `${r.race}: isolation ${r.isolation}`);
    assert.ok(r.mechanism && r.backstop, `${r.race}: mechanism and backstop are required`);
  }
});

test('XP and duel rows match the code and the schema they cite', () => {
  assert.equal(rowFor(/^Duel result/).isolation, `\`${DUEL_SETTLEMENT_ISOLATION}\``);
  const dbDir = new URL('services/api/db/', root);
  const sql = readdirSync(dbDir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(new URL(f, dbDir), 'utf8')).join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS xp_grants \(\s*proof_id text PRIMARY KEY/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS duel_results \(\s*duel_id\s+text PRIMARY KEY/);
  assert.match(rowFor(/^XP grant/).backstop, /`xp_grants`/);
  assert.match(rowFor(/^Duel result/).backstop, /`duel_results`/);
});
