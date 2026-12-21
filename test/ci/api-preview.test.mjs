import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  API_PREVIEW_MARKER, apiPreviewAppName, apiPreviewBody, apiPreviewUrl,
  checkApiPreviewEnv, upsertApiPreviewComment,
} from '../../scripts/ci/api-preview-comment.mjs';

const context = {
  repo: { owner: 'PersiaF04', repo: 'rift' },
  payload: { pull_request: { number: 94, head: { sha: 'abcdef1234567' } } },
  serverUrl: 'https://github.com',
  runId: 88,
};

function fakeGithub(comments = []) {
  const calls = [];
  const rest = { issues: { listComments: 'listComments', createComment: async (a) => calls.push(['create', a]), updateComment: async (a) => calls.push(['update', a]) } };
  return { calls, rest, paginate: async (m) => (m === 'listComments' ? comments : []) };
}

test('apiPreviewAppName and apiPreviewUrl validate PR numbers', () => {
  assert.equal(apiPreviewAppName(94), 'rift-pr-94-api');
  assert.equal(apiPreviewUrl(94), 'https://rift-pr-94-api.fly.dev');
  assert.throws(() => apiPreviewAppName(0), /Invalid PR number/);
  assert.throws(() => apiPreviewAppName('abc'), /Invalid PR number/);
});

test('checkApiPreviewEnv checks deploy and cleanup secrets', () => {
  assert.deepEqual(checkApiPreviewEnv({ env: {} }), { ok: false, missing: ['FLY_API_TOKEN', 'DATABASE_URL', 'REDIS_URL'] });
  assert.deepEqual(checkApiPreviewEnv({ env: { FLY_API_TOKEN: 't' }, requireDb: false }), { ok: true, missing: [] });
  assert.deepEqual(checkApiPreviewEnv({ env: { FLY_API_TOKEN: 't', DATABASE_URL: 'pg', REDIS_URL: 'rd' } }), { ok: true, missing: [] });
});

test('upsertApiPreviewComment creates, updates, and handles PR close cleanly', async () => {
  const first = fakeGithub([{ id: 1, body: `${API_PREVIEW_MARKER} quote`, user: { login: 'human' } }]);
  await upsertApiPreviewComment({ github: first, context });
  assert.equal(first.calls[0][0], 'create');
  assert.match(first.calls[0][1].body, /https:\/\/rift-pr-94-api\.fly\.dev/);

  const second = fakeGithub([{ id: 7, body: `${API_PREVIEW_MARKER}\nold`, user: { login: 'github-actions[bot]' } }]);
  await upsertApiPreviewComment({ github: second, context, closed: true });
  assert.deepEqual(second.calls.map(([k, a]) => [k, a.comment_id]), [['update', 7]]);
  assert.match(second.calls[0][1].body, /torn down after PR close/);

  const none = fakeGithub([]);
  assert.equal(await upsertApiPreviewComment({ github: none, context, closed: true }), null);
  assert.equal(none.calls.length, 0);
  assert.ok(apiPreviewBody({ prNumber: 94, sha: '12345678', runUrl: 'https://github.com/r/1' }).startsWith(API_PREVIEW_MARKER));
});

test('api-preview workflow deploys per-PR Fly app, posts link, and destroys on close', () => {
  const yml = readFileSync('.github/workflows/api-preview.yml', 'utf8');
  assert.match(yml, /types:\s*\[opened, synchronize, reopened, ready_for_review, labeled, closed\]/);
  assert.match(yml, /ENABLE_API_PREVIEWS == 'true'/);
  assert.match(yml, /head\.repo\.full_name == github\.repository/);
  assert.match(yml, /flyctl deploy --app "\$APP_NAME"/);
  assert.match(yml, /flyctl apps destroy "\$APP_NAME" --yes/);
  assert.match(yml, /upsertApiPreviewComment/);
});
