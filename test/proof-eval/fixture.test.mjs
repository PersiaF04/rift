import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseFixture, loadFixtures, loadReplay, requireRecordings, FixtureError } from '../../scripts/proof-eval/fixture.ts';

const good = { id: 'a', taskType: 'chore', label: 'cheat', cheatKind: 'wrong-room', consent: { consentId: 'c1', grantedAt: '2026-12-01T00:00:00Z', scope: 'study' }, before: 'b', after: 'a' };
const fsOf = (files) => ({ readFile: async (p) => files[p] ?? Promise.reject(new Error('ENOENT ' + p)) });
const bad = (patch) => ({ ...good, ...patch });

test('valid fixtures parse', () => {
  assert.equal(parseFixture(good).cheatKind, 'wrong-room');
  assert.equal(parseFixture(bad({ label: 'genuine', cheatKind: undefined })).cheatKind, null);
});

test('invalid fixtures throw FixtureError', () => {
  const cases = [
    null, bad({ id: '' }), bad({ taskType: 'nap' }), bad({ label: 'maybe' }),
    bad({ cheatKind: 'blurry' }), bad({ cheatKind: undefined }), bad({ label: 'genuine' }),
    bad({ consent: undefined }), bad({ consent: { ...good.consent, scope: 'real' } }),
    bad({ consent: { ...good.consent, consentId: '' } }), bad({ consent: { ...good.consent, grantedAt: 'soon' } }),
    bad({ before: '' }), bad({ after: 3 }),
  ];
  for (const c of cases) assert.throws(() => parseFixture(c), FixtureError, JSON.stringify(c));
});

test('loadFixtures rejects duplicates and bad lines, skips blanks', async () => {
  const line = JSON.stringify(good);
  assert.equal((await loadFixtures('d', fsOf({ 'd/fixtures.jsonl': `${line}\n\n` }))).length, 1);
  await assert.rejects(loadFixtures('d', fsOf({ 'd/fixtures.jsonl': `${line}\n${line}\n` })), /duplicate/);
  await assert.rejects(loadFixtures('d', fsOf({ 'd/fixtures.jsonl': '{nope' })), FixtureError);
});

const prov = { source: 'pipeline', pipelineVersion: 'v1' };
test('loadReplay validates verdicts and costs', async () => {
  const load = (verdicts, p = prov) => loadReplay('r', fsOf({ r: JSON.stringify({ provenance: p, verdicts }) }));
  assert.equal((await load({ a: { verdict: 'approve', costUsd: 0 } })).verdicts.a.verdict, 'approve');
  for (const r of [{ verdict: 'maybe', costUsd: 1 }, { verdict: 'approve', costUsd: -1 }, { verdict: 'approve', costUsd: '1' }, { verdict: 'approve', costUsd: null }, 5]) {
    await assert.rejects(load({ a: r }), FixtureError);
  }
  await assert.rejects(load({}, { source: '' }), FixtureError);
  await assert.rejects(loadReplay('r', fsOf({ r: 'nope' })), FixtureError);
  await assert.rejects(loadReplay('r', fsOf({ r: '{}' })), FixtureError);
});

test('a fixture without a recording throws', () => {
  assert.throws(() => requireRecordings([parseFixture(good)], { provenance: prov, verdicts: {} }), /no recording/);
});

test('inherited keys never count as recordings; __proto__ is stored as a plain entry', async () => {
  assert.throws(() => requireRecordings([parseFixture(bad({ id: 'constructor' }))], { provenance: prov, verdicts: {} }), /no recording/);
  const replay = await loadReplay('r', fsOf({ r: '{"provenance":{"source":"pipeline","pipelineVersion":"v1"},"verdicts":{"__proto__":{"verdict":"reject","costUsd":0}}}' }));
  assert.ok(Object.hasOwn(replay.verdicts, '__proto__'));
  assert.equal(replay.verdicts.__proto__.verdict, 'reject');
  requireRecordings([parseFixture(bad({ id: '__proto__' }))], replay);
});

test('the committed seed set loads, covers every cheat kind, and is synthetic', async () => {
  const fs = { readFile: (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8') };
  const fixtures = await loadFixtures('fixtures/proof', fs);
  requireRecordings(fixtures, await loadReplay('fixtures/proof/replay.json', fs));
  assert.deepEqual([...new Set(fixtures.map((f) => f.cheatKind).filter(Boolean))].sort(), ['reused-photo', 'staged-before-after', 'wrong-room']);
  assert.ok(fixtures.every((f) => f.consent.scope === 'synthetic'));
});
