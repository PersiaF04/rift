// Preflight check, app naming and sticky PR comment for Fly.io API previews (issue #94).
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const API_PREVIEW_MARKER = '<!-- rift-api-preview -->';
const AUTHOR = 'github-actions[bot]';

export function apiPreviewAppName(prNumber) {
  const n = Number(prNumber);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid PR number: ${prNumber}`);
  return `rift-pr-${n}-api`;
}

export const apiPreviewUrl = (prNumber) => `https://${apiPreviewAppName(prNumber)}.fly.dev`;

export function checkApiPreviewEnv({ env = {}, requireDb = true } = {}) {
  const keys = requireDb ? ['FLY_API_TOKEN', 'DATABASE_URL', 'REDIS_URL'] : ['FLY_API_TOKEN'];
  const missing = keys.filter((key) => !env[key]?.trim());
  return { ok: missing.length === 0, missing };
}

export function apiPreviewBody({ prNumber, sha, runUrl, closed = false }) {
  const app = apiPreviewAppName(prNumber);
  const url = apiPreviewUrl(prNumber);
  if (closed) {
    return [API_PREVIEW_MARKER, `**API preview** (\`${app}\`) torn down after PR close.`, '', `Cleaned up by [this workflow run](${runUrl}).`].join('\n');
  }
  return [
    API_PREVIEW_MARKER,
    `**API preview** (\`${app}\`, commit ${sha.slice(0, 7)})`,
    '',
    `API base URL: ${url}`,
    `Readiness check: ${url}/readyz`,
    '',
    `Deployed by [this workflow run](${runUrl}).`,
  ].join('\n');
}

export async function upsertApiPreviewComment({ github, context, closed = false }) {
  const { owner, repo } = context.repo;
  const { number, head } = context.payload.pull_request;
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number: number, per_page: 100 });
  const existing = comments.find((c) => c.user?.login === AUTHOR && c.body?.includes(API_PREVIEW_MARKER));
  if (closed && !existing) return null;
  const body = apiPreviewBody({ prNumber: number, sha: head.sha, runUrl, closed });
  if (existing) await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
  else await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
  return body;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cleanup = process.argv[2] === '--cleanup';
  const app = apiPreviewAppName(process.env.PR_NUMBER);
  const env = checkApiPreviewEnv({ env: process.env, requireDb: !cleanup });
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `ready=${env.ok}\napp_name=${app}\n`);
  if (!env.ok) console.log(`Skipping API preview ${cleanup ? 'cleanup' : 'deploy'}: missing secrets ${env.missing.join(', ')}`);
}
