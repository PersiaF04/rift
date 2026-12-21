import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync('.github/workflows/cloudflare-pages.yml', 'utf8');

test('cloudflare-pages workflow triggers on main pushes and PR updates, guarding fork PRs', () => {
  assert.match(workflow, /push:\n\s+branches:\s*\[main\]/);
  assert.match(workflow, /pull_request:\n\s+types:\s*\[opened, synchronize, reopened, ready_for_review\]/);
  assert.match(workflow, /head\.repo\.full_name == github\.repository/);
  assert.match(workflow, /pull-requests:\s*write/);
});

test('cloudflare-pages pins cloudflare/wrangler-action to a 40-char commit SHA and uses only CF secrets', () => {
  const uses = [...workflow.matchAll(/uses:\s*cloudflare\/wrangler-action@([^\s#]+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 2);
  for (const ref of uses) assert.match(ref, /^[0-9a-f]{40}$/);

  const secrets = [...new Set([...workflow.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(secrets, ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']);
  assert.doesNotMatch(workflow, /cfut_|cfat_/i);
});

test('cloudflare-pages exports Expo web at root by default (configurable EXPO_BASE_URL) with staging API URL', () => {
  assert.match(workflow, /npx expo export --platform web --output-dir dist/);
  assert.match(workflow, /EXPO_BASE_URL:\s*\$\{\{\s*vars\.CF_EXPO_BASE_URL \|\| ''\s*\}\}/);
  assert.match(workflow, /STAGING_API_URL:\s*\$\{\{\s*vars\.STAGING_API_URL \|\| 'https:\/\/rift-staging-api\.fly\.dev'\s*\}\}/);
  assert.match(workflow, /EXPO_PUBLIC_API_URL:\s*\$\{\{\s*env\.STAGING_API_URL\s*\}\}/);
  assert.match(workflow, /test -f apps\/mobile\/dist\/_redirects/);
});

test('cloudflare-pages creates project rift, deploys main/PR branches, and comments preview URL on PRs', () => {
  assert.match(workflow, /pages project create rift --production-branch=main/);
  assert.match(workflow, /pages deploy apps\/mobile\/dist/);
  assert.match(workflow, /--project-name=rift/);
  assert.match(workflow, /format\('pr-\{0\}', github\.event\.pull_request\.number\) \|\| 'main'/);
  assert.match(workflow, /steps\.deploy\.outputs\.pages-deployment-alias-url/);
  assert.match(workflow, /steps\.deploy\.outputs\.deployment-url/);
  assert.match(workflow, /scripts\/ci\/cf-preview-comment\.mjs/);
});
