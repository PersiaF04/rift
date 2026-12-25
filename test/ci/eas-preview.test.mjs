import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EAS_MARKER, checkEasPreviewEnv, easPreviewBody, extractEasBuildUrls,
  upsertEasPreviewComment, validateEasPreviewConfig,
} from '../../scripts/ci/eas-preview-comment.mjs';

const context = {
  repo: { owner: 'PersiaF04', repo: 'rift' },
  payload: { pull_request: { number: 94, head: { sha: 'abcdef1234567' } } },
  serverUrl: 'https://github.com',
  runId: 77,
};

function fakeGithub(comments = []) {
  const calls = [];
  const rest = { issues: { listComments: 'listComments', createComment: async (a) => calls.push(['create', a]), updateComment: async (a) => calls.push(['update', a]) } };
  return { calls, rest, paginate: async (m) => (m === 'listComments' ? comments : []) };
}

test('committed eas.json passes EAS preview profile validation and rejects invalid settings', () => {
  assert.deepEqual(validateEasPreviewConfig({ easConfig: JSON.parse(readFileSync('apps/mobile/eas.json', 'utf8')) }), { ok: true, errors: [] });
  const bad = { build: { preview: { distribution: 'store', channel: 'beta', android: { buildType: 'app-bundle' }, ios: { simulator: false } } } };
  assert.equal(validateEasPreviewConfig({ easConfig: bad }).errors.length, 5);
});

test('preview profile must carry an https API URL matching the web preview fallback', () => {
  const eas = JSON.parse(readFileSync('apps/mobile/eas.json', 'utf8'));
  for (const url of [undefined, 'http://api.example.com']) {
    const cfg = structuredClone(eas);
    cfg.build.preview.env = url ? { EXPO_PUBLIC_API_URL: url } : {};
    const { errors } = validateEasPreviewConfig({ easConfig: cfg });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /EXPO_PUBLIC_API_URL/);
  }
  const cf = readFileSync('.github/workflows/cloudflare-pages.yml', 'utf8');
  assert.ok(cf.includes(`|| '${eas.build.preview.env.EXPO_PUBLIC_API_URL}'`));
});

test('EAS comment shows the API base only when given', async () => {
  const base = { buildUrl: 'https://expo.dev/a.apk', detailsUrl: '', runUrl: 'https://github.com/r/1', sha: '12345678' };
  assert.doesNotMatch(easPreviewBody(base), /API base/);
  assert.match(easPreviewBody({ ...base, apiUrl: 'https://api.example.com/' }), /API base: https:\/\/api\.example\.com$/m);
  const gh = fakeGithub();
  await upsertEasPreviewComment({ github: gh, context, buildUrl: base.buildUrl, apiUrl: 'https://api.example.com' });
  assert.match(gh.calls[0][1].body, /API base: https:\/\/api\.example\.com/);
});

test('checkEasPreviewEnv requires EXPO_TOKEN and EAS_PROJECT_ID', () => {
  assert.deepEqual(checkEasPreviewEnv({ env: {} }), { ok: false, missing: ['EXPO_TOKEN', 'EAS_PROJECT_ID'] });
  assert.deepEqual(checkEasPreviewEnv({ env: { EXPO_TOKEN: 'tok', EAS_PROJECT_ID: ' ' } }), { ok: false, missing: ['EAS_PROJECT_ID'] });
  assert.deepEqual(checkEasPreviewEnv({ env: { EXPO_TOKEN: 'tok', EAS_PROJECT_ID: 'proj' } }), { ok: true, missing: [] });
});

test('extractEasBuildUrls parses eas build JSON output and enforces https', () => {
  const ok = extractEasBuildUrls(JSON.stringify([{ artifacts: { buildUrl: 'https://expo.dev/artifacts/eas/abc.apk/' }, buildDetailsPageUrl: 'https://expo.dev/builds/123' }]));
  assert.deepEqual(ok, { buildUrl: 'https://expo.dev/artifacts/eas/abc.apk', detailsUrl: 'https://expo.dev/builds/123' });
  assert.throws(() => extractEasBuildUrls('[{"artifacts":{"buildUrl":"http://expo.dev/a.apk"}}]'), /must use https/);
  assert.throws(() => extractEasBuildUrls('[{}]'), /Missing EAS build URL/);
  assert.deepEqual(extractEasBuildUrls(JSON.stringify({ artifacts: { applicationArchiveUrl: ' https://expo.dev/a.ipa ' } })), { buildUrl: 'https://expo.dev/a.ipa', detailsUrl: '' });
  assert.deepEqual(extractEasBuildUrls(JSON.stringify([{ artifacts: null, buildDetailsPageUrl: 'https://expo.dev/builds/9' }])), { buildUrl: 'https://expo.dev/builds/9', detailsUrl: 'https://expo.dev/builds/9' });
  assert.equal(extractEasBuildUrls(JSON.stringify([{ artifacts: { buildUrl: 'https://expo.dev/b.apk', applicationArchiveUrl: 'https://expo.dev/a.ipa' } }])).buildUrl, 'https://expo.dev/b.apk');
});

test('upsertEasPreviewComment creates once and updates existing bot comment', async () => {
  const first = fakeGithub([{ id: 1, body: `${EAS_MARKER} quote`, user: { login: 'human' } }]);
  await upsertEasPreviewComment({ github: first, context, buildUrl: 'https://expo.dev/a.apk', detailsUrl: 'https://expo.dev/builds/1' });
  assert.equal(first.calls[0][0], 'create');
  assert.match(first.calls[0][1].body, /Installable build: https:\/\/expo\.dev\/a\.apk/);

  const second = fakeGithub([{ id: 5, body: `${EAS_MARKER}\nold`, user: { login: 'github-actions[bot]' } }]);
  await upsertEasPreviewComment({ github: second, context, buildUrl: 'https://expo.dev/b.apk', detailsUrl: '' });
  assert.deepEqual(second.calls.map(([k, a]) => [k, a.comment_id]), [['update', 5]]);
  assert.doesNotMatch(second.calls[0][1].body, /EAS build details:/);
  assert.ok(easPreviewBody({ buildUrl: 'https://expo.dev/a.apk', detailsUrl: '', runUrl: 'https://github.com/r/1', sha: '12345678' }).startsWith(EAS_MARKER));
});

test('preview workflow runs EAS preview preflight, builds preview profile, and posts PR comment', () => {
  const yml = readFileSync('.github/workflows/preview.yml', 'utf8');
  assert.match(yml, /pull-requests:\s*write/);
  assert.match(yml, /head\.repo\.full_name == github\.repository/);
  assert.match(yml, /node scripts\/ci\/eas-preview-comment\.mjs/);
  assert.match(yml, /eas build --platform android --profile preview --non-interactive --json/);
  assert.match(yml, /upsertEasPreviewComment/);
  assert.match(yml, /detailsUrl: process\.env\.EAS_DETAILS_URL, apiUrl/);
  assert.match(yml, /EAS_PROJECT_ID: \$\{\{ secrets\.EAS_PROJECT_ID \}\}\n\s+run: \|\n\s+\(cd apps\/mobile && eas build/);
});
