// Posts or updates the Cloudflare Pages preview comment on a PR.
export const MARKER = '<!-- rift-cf-preview -->';
const AUTHOR = 'github-actions[bot]';

function normalizeHttpsUrl(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid preview URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`Preview URL must use https: ${trimmed}`);
  return parsed.toString().replace(/\/$/, '');
}

export function pickPreviewUrl({ aliasUrl, deploymentUrl }) {
  const primary = normalizeHttpsUrl(aliasUrl) || normalizeHttpsUrl(deploymentUrl);
  if (!primary) throw new Error('Missing Cloudflare Pages preview URL');
  return primary;
}

export function cfPreviewBody({ previewUrl, deploymentUrl, apiUrl, runUrl, sha }) {
  const primary = normalizeHttpsUrl(previewUrl);
  const immutable = normalizeHttpsUrl(deploymentUrl);
  const lines = [
    MARKER,
    `**Cloudflare Pages preview** (Expo web export of \`apps/mobile\`, commit ${sha.slice(0, 7)})`,
    '',
    `Open the web preview: ${primary}`,
  ];
  if (immutable && immutable !== primary) lines.push(`Immutable deployment: ${immutable}`);
  if (apiUrl) lines.push(`API base: \`${apiUrl}\``);
  lines.push(
    '',
    `Deployed by [this workflow run](${runUrl}).`,
    'This is the web build, not a native build: camera, haptics and other native modules are not exercised.',
  );
  return lines.join('\n');
}

async function findPreviewComment(github, owner, repo, issue_number) {
  const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number, per_page: 100 });
  return comments.find((c) => c.user?.login === AUTHOR && c.body?.includes(MARKER));
}

export async function upsertCfPreviewComment({ github, context, aliasUrl, deploymentUrl, apiUrl }) {
  const { owner, repo } = context.repo;
  const { number, head } = context.payload.pull_request;
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  const previewUrl = pickPreviewUrl({ aliasUrl, deploymentUrl });
  const body = cfPreviewBody({ previewUrl, deploymentUrl, apiUrl, runUrl, sha: head.sha });
  const existing = await findPreviewComment(github, owner, repo, number);
  if (existing) await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
  else await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
  return body;
}
