// Gates per-PR gh-pages publishes to at most once per 10 min (called by preview.yml).
import { previewDirName } from './preview-cleanup.mjs';

export const COOLDOWN_MS = 10 * 60 * 1000;

/** The newest gh-pages commit touching the preview dir, or the allow decision when there is none. */
async function latestPublish({ github, owner, repo, path }) {
  let data;
  try {
    ({ data } = await github.rest.repos.listCommits({ owner, repo, sha: 'gh-pages', path, per_page: 1 }));
  } catch (error) {
    if (error.status === 404) return { decision: { allow: true, reason: 'no-gh-pages' } };
    throw error;
  }
  return data?.length ? { commit: data[0].commit } : { decision: { allow: true, reason: 'never-published' } };
}

const commitTime = (commit) => Date.parse(commit?.committer?.date || commit?.author?.date || '');

export async function shouldPublishPreview({ github, owner, repo, number, now = Date.now(), cooldownMs = COOLDOWN_MS }) {
  const latest = await latestPublish({ github, owner, repo, path: previewDirName(number) });
  if (latest.decision) return latest.decision;
  if (latest.commit?.message?.startsWith('chore: remove web preview')) return { allow: true, reason: 'last-was-removal' };
  const ts = commitTime(latest.commit);
  if (Number.isNaN(ts)) return { allow: true, reason: 'unknown-timestamp' };
  const ageMs = now - ts;
  return ageMs < cooldownMs
    ? { allow: false, reason: 'throttled', ageMs, retryAfterMs: cooldownMs - ageMs }
    : { allow: true, reason: 'cooldown-elapsed', ageMs };
}
