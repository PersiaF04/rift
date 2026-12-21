// Gates per-PR gh-pages publishes to at most once per 10 min (called by preview.yml).
import { previewDirName } from './preview-cleanup.mjs';

export const COOLDOWN_MS = 10 * 60 * 1000;

export async function shouldPublishPreview({ github, owner, repo, number, now = Date.now(), cooldownMs = COOLDOWN_MS }) {
  const path = previewDirName(number);
  let data;
  try {
    ({ data } = await github.rest.repos.listCommits({ owner, repo, sha: 'gh-pages', path, per_page: 1 }));
  } catch (error) {
    if (error.status === 404) return { allow: true, reason: 'no-gh-pages' };
    throw error;
  }
  if (!data?.length) return { allow: true, reason: 'never-published' };
  const latest = data[0];
  if (latest.commit?.message?.startsWith('chore: remove web preview')) return { allow: true, reason: 'last-was-removal' };
  const ts = Date.parse(latest.commit?.committer?.date || latest.commit?.author?.date || '');
  if (Number.isNaN(ts)) return { allow: true, reason: 'unknown-timestamp' };
  const ageMs = now - ts;
  return ageMs < cooldownMs
    ? { allow: false, reason: 'throttled', ageMs, retryAfterMs: cooldownMs - ageMs }
    : { allow: true, reason: 'cooldown-elapsed', ageMs };
}
