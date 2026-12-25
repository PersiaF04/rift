// Preflight check, URL extractor and sticky PR comment for EAS native previews (issue #94).
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const EAS_MARKER = '<!-- rift-eas-preview -->';
const AUTHOR = 'github-actions[bot]';
const get = (obj, path) => path.reduce((cur, k) => (cur == null ? undefined : cur[k]), obj);

function normalizeHttpsUrl(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return '';
  let parsed;
  try { parsed = new URL(trimmed); } catch { throw new Error(`Invalid EAS URL: ${trimmed}`); }
  if (parsed.protocol !== 'https:') throw new Error(`EAS URL must use https: ${trimmed}`);
  return parsed.toString().replace(/\/$/, '');
}

export function validateEasPreviewConfig({ easConfig }) {
  const checks = [
    [get(easConfig, ['build', 'preview', 'distribution']) === 'internal', 'build.preview.distribution must be "internal"'],
    [get(easConfig, ['build', 'preview', 'channel']) === 'preview', 'build.preview.channel must be "preview"'],
    [get(easConfig, ['build', 'preview', 'android', 'buildType']) === 'apk', 'build.preview.android.buildType must be "apk"'],
    [get(easConfig, ['build', 'preview', 'ios', 'simulator']) === true, 'build.preview.ios.simulator must be true'],
    [/^https:\/\/[^/\s]+/.test(get(easConfig, ['build', 'preview', 'env', 'EXPO_PUBLIC_API_URL']) ?? ''), 'build.preview.env.EXPO_PUBLIC_API_URL must be an https URL (the app throws at startup without it)'],
  ];
  const errors = checks.filter(([ok]) => !ok).map(([, msg]) => `eas.json: ${msg}`);
  return { ok: errors.length === 0, errors };
}

export function checkEasPreviewEnv({ env = {} } = {}) {
  const missing = ['EXPO_TOKEN', 'EAS_PROJECT_ID'].filter((key) => !env[key]?.trim());
  return { ok: missing.length === 0, missing };
}

/** The installable artifact URL of one `eas build --json` entry, or '' when it has none. */
function artifactUrl(entry) {
  const artifacts = entry?.artifacts;
  return artifacts?.buildUrl || artifacts?.applicationArchiveUrl || '';
}

export function extractEasBuildUrls(jsonText) {
  const parsed = JSON.parse(jsonText);
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  const buildUrl = normalizeHttpsUrl(artifactUrl(entry));
  const detailsUrl = normalizeHttpsUrl(entry?.buildDetailsPageUrl || '');
  if (!buildUrl && !detailsUrl) throw new Error('Missing EAS build URL in eas build JSON output');
  return { buildUrl: buildUrl || detailsUrl, detailsUrl };
}

export function easPreviewBody({ buildUrl, detailsUrl, platform = 'android', runUrl, sha, apiUrl }) {
  const primary = normalizeHttpsUrl(buildUrl);
  const details = normalizeHttpsUrl(detailsUrl);
  const api = normalizeHttpsUrl(apiUrl);
  const lines = [EAS_MARKER, `**EAS native preview** (\`${platform}\`, profile \`preview\`, commit ${sha.slice(0, 7)})`, '', `Installable build: ${primary}`];
  if (details && details !== primary) lines.push(`EAS build details: ${details}`);
  if (api) lines.push(`API base: ${api}`);
  lines.push('', `Built by [this workflow run](${runUrl}).`);
  return lines.join('\n');
}

export async function upsertEasPreviewComment({ github, context, buildUrl, detailsUrl, platform = 'android', apiUrl }) {
  const { owner, repo } = context.repo;
  const { number, head } = context.payload.pull_request;
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  const body = easPreviewBody({ buildUrl, detailsUrl, platform, runUrl, sha: head.sha, apiUrl });
  const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number: number, per_page: 100 });
  const existing = comments.find((c) => c.user?.login === AUTHOR && c.body?.includes(EAS_MARKER));
  if (existing) await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
  else await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
  return body;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === '--extract') {
    const { buildUrl, detailsUrl } = extractEasBuildUrls(readFileSync(process.argv[3], 'utf8'));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build_url=${buildUrl}\ndetails_url=${detailsUrl}\n`);
  } else {
    const cfg = validateEasPreviewConfig({ easConfig: JSON.parse(readFileSync('apps/mobile/eas.json', 'utf8')) });
    if (!cfg.ok) { cfg.errors.forEach((e) => console.error(`config: ${e}`)); process.exit(1); }
    const env = checkEasPreviewEnv({ env: process.env });
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `ready=${env.ok}\n`);
    if (!env.ok) console.log(`Skipping EAS native preview build: missing secrets ${env.missing.join(', ')}`);
  }
}
