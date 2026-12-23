// Posts or updates the one preview comment on a PR (run by actions/github-script in preview.yml).
export const MARKER = '<!-- rift-preview -->';
const AUTHOR = 'github-actions[bot]';

export const pagesUrl = ({ owner, repo, number }) => `https://${owner.toLowerCase()}.github.io/${repo}/pr-${number}/`;

export function previewBody({ url, pagesEnabled, runUrl, sha }) {
  const link = pagesEnabled
    ? `Open the web preview: ${url}`
    : `GitHub Pages is not enabled yet, so ${url} will 404. Enable it once: Settings → Pages → Deploy from a branch → \`gh-pages\` / (root).`;
  return [
    MARKER,
    `**Web preview** (Expo web export of \`apps/mobile\`, commit ${sha.slice(0, 7)})`,
    '',
    link,
    '',
    `The same build is attached as the \`web-preview\` artifact on [this run](${runUrl}).`,
    'This is the web build, not a native build: camera, haptics and other native modules are not exercised. Native Android builds come from the EAS preview comment (preview.yml).',
  ].join('\n');
}

export function closedPreviewBody({ number, sha, pagesRebuildRequested = false }) {
  const detail = pagesRebuildRequested
    ? `The \`pr-${number}/\` preview directory was removed from \`gh-pages\` and a GitHub Pages rebuild was requested.`
    : `The \`pr-${number}/\` preview directory was removed from \`gh-pages\` (GitHub Pages is not enabled).`;
  return [MARKER, `**Web preview removed** (PR #${number} closed, commit ${sha.slice(0, 7)})`, '', `${detail} Reopen the PR to publish a fresh preview.`].join('\n');
}

async function isPagesEnabled(github, owner, repo) {
  try {
    await github.rest.repos.getPages({ owner, repo });
    return true;
  } catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
}

async function findPreviewComment(github, owner, repo, issue_number) {
  const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number, per_page: 100 });
  return comments.find((c) => c.user?.login === AUTHOR && c.body?.includes(MARKER));
}

export async function upsertPreviewComment({ github, context }) {
  const { owner, repo } = context.repo;
  const { number, head } = context.payload.pull_request;
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  const pagesEnabled = await isPagesEnabled(github, owner, repo);
  const body = previewBody({ url: pagesUrl({ owner, repo, number }), pagesEnabled, runUrl, sha: head.sha });
  const existing = await findPreviewComment(github, owner, repo, number);
  if (existing) await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
  else await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
  return body;
}

async function requestPagesBuild(github, owner, repo) {
  try {
    await github.rest.repos.requestPagesBuild({ owner, repo });
    return true;
  } catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
}

export async function markPreviewClosed({ github, context }) {
  const { owner, repo } = context.repo;
  const { number, head } = context.payload.pull_request;
  const pagesRebuildRequested = await requestPagesBuild(github, owner, repo);
  const existing = await findPreviewComment(github, owner, repo, number);
  if (!existing) return null;
  const body = closedPreviewBody({ number, sha: head.sha, pagesRebuildRequested });
  await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
  return body;
}
