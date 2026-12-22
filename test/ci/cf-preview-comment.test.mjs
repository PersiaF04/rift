import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MARKER,
  cfPreviewBody,
  pickPreviewUrl,
  upsertCfPreviewComment,
} from '../../scripts/ci/cf-preview-comment.mjs';

const context = {
  repo: { owner: 'PersiaF04', repo: 'rift' },
  payload: { pull_request: { number: 12, head: { sha: 'abcdef1234567' } } },
  serverUrl: 'https://github.com',
  runId: 99,
};

function fakeGithub(comments = []) {
  const calls = [];
  const rest = {
    issues: {
      listComments: 'listComments',
      createComment: async (args) => calls.push(['create', args]),
      updateComment: async (args) => calls.push(['update', args]),
    },
  };
  return { calls, rest, paginate: async (method) => (method === 'listComments' ? comments : []) };
}

test('apps/mobile/public/_redirects configures Cloudflare Pages SPA fallback', () => {
  const redirects = readFileSync('apps/mobile/public/_redirects', 'utf8').trim();
  assert.equal(redirects, '/* /index.html 200');
});

test('pickPreviewUrl prefers alias URL, falls back to deployment URL, and validates https', () => {
  assert.equal(
    pickPreviewUrl({ aliasUrl: 'https://pr-12.rift.pages.dev/', deploymentUrl: 'https://a1b2.rift.pages.dev' }),
    'https://pr-12.rift.pages.dev',
  );
  assert.equal(
    pickPreviewUrl({ aliasUrl: '', deploymentUrl: 'https://a1b2.rift.pages.dev' }),
    'https://a1b2.rift.pages.dev',
  );
  assert.throws(() => pickPreviewUrl({ aliasUrl: '', deploymentUrl: '' }), /Missing Cloudflare Pages preview URL/);
  assert.throws(() => pickPreviewUrl({ aliasUrl: 'http://pr-12.rift.pages.dev' }), /must use https/);
  assert.throws(() => pickPreviewUrl({ aliasUrl: 'not-a-url' }), /Invalid preview URL/);
});

test('cfPreviewBody formats marker, preview link, immutable link, API base and run link', () => {
  const body = cfPreviewBody({
    previewUrl: 'https://pr-12.rift.pages.dev',
    deploymentUrl: 'https://a1b2.rift.pages.dev',
    apiUrl: 'https://rift-staging-api.fly.dev',
    runUrl: 'https://github.com/PersiaF04/rift/actions/runs/99',
    sha: 'abcdef1234567',
  });
  assert.ok(body.startsWith(MARKER));
  assert.match(body, /Open the web preview: https:\/\/pr-12\.rift\.pages\.dev/);
  assert.match(body, /Immutable deployment: https:\/\/a1b2\.rift\.pages\.dev/);
  assert.match(body, /API base: `https:\/\/rift-staging-api\.fly\.dev`/);
  assert.match(body, /commit abcdef1/);
  assert.match(body, /actions\/runs\/99/);
});

test('upsertCfPreviewComment creates on first run and updates existing bot comment', async () => {
  const first = fakeGithub([{ id: 3, body: `${MARKER} quoted`, user: { login: 'someone' } }]);
  await upsertCfPreviewComment({
    github: first,
    context,
    aliasUrl: 'https://pr-12.rift.pages.dev',
    deploymentUrl: 'https://a1b2.rift.pages.dev',
    apiUrl: 'https://rift-staging-api.fly.dev',
  });
  assert.equal(first.calls.length, 1);
  assert.equal(first.calls[0][0], 'create');
  assert.equal(first.calls[0][1].issue_number, 12);

  const second = fakeGithub([{ id: 9, body: `${MARKER}\nold`, user: { login: 'github-actions[bot]' } }]);
  await upsertCfPreviewComment({
    github: second,
    context,
    aliasUrl: '',
    deploymentUrl: 'https://a1b2.rift.pages.dev',
    apiUrl: 'https://rift-staging-api.fly.dev',
  });
  assert.deepEqual(second.calls.map(([kind, args]) => [kind, args.comment_id]), [['update', 9]]);
  assert.doesNotMatch(second.calls[0][1].body, /Immutable deployment:/);
});
