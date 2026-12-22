import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLinks, checkLinks, closeLinked, githubIssues } from '../../scripts/ci/linked-issue.mjs';

const states = { 10: 'open', 11: 'closed', 12: 'pull', 13: 'open' };
const lookup = async (n) => states[n] ?? 'missing';

test('parseLinks reads Closes/Fixes/Resolves and Part of, case-insensitive and deduped', () => {
  assert.deepEqual(parseLinks('Closes #10\nfixes #13, Resolved: #10\npart of #7'), { closes: [10, 13], partOf: [7] });
  assert.deepEqual(parseLinks(null), { closes: [], partOf: [] });
  assert.deepEqual(parseLinks('see #10, discloses #13'), { closes: [], partOf: [] });
});

test('checkLinks passes Closes or Part of for an open issue', async () => {
  assert.equal((await checkLinks('Closes #10', lookup)).ok, true);
  assert.equal((await checkLinks('Part of #13', lookup)).ok, true);
});

test('checkLinks fails with what to add when nothing is linked', async () => {
  const r = await checkLinks('Refactor only, related to #10', lookup);
  assert.equal(r.ok, false);
  assert.match(r.message, /Closes #N/);
  assert.match(r.message, /Part of #N/);
  assert.match(r.message, /last PR of the stack must say Closes/);
});

test('checkLinks rejects closed issues, PR numbers and unknown numbers', async () => {
  const r = await checkLinks('Closes #10\nCloses #11\nPart of #12\nFixes #99', lookup);
  assert.equal(r.ok, false);
  assert.match(r.message, /#11 is already closed; #99 is not an issue in this repo; #12 is a pull request, not an issue/);
});

test('closeLinked closes only open Closes targets, never Part of', async () => {
  const closed = [];
  const gh = { state: lookup, close: async (n, pr) => closed.push([n, pr]) };
  assert.deepEqual(await closeLinked('Closes #10, closes #11, Part of #13', 600, gh), [10]);
  assert.deepEqual(closed, [[10, 600]]);
});

test('githubIssues maps REST responses to states', async () => {
  const replies = { 1: [200, { state: 'open' }], 2: [200, { state: 'open', pull_request: {} }], 3: [404, {}], 4: [500, {}] };
  const fetchImpl = async (url) => {
    const [status, json] = replies[url.split('/').pop()];
    return { status, ok: status < 300, json: async () => json };
  };
  const gh = githubIssues({ repo: 'o/r', token: 't', fetchImpl });
  assert.equal(await gh.state(1), 'open');
  assert.equal(await gh.state(2), 'pull');
  assert.equal(await gh.state(3), 'missing');
  await assert.rejects(gh.state(4), /GitHub API 500/);
});
