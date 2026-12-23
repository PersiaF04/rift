// Removes pr-<number>/ from the gh-pages branch when a PR closes (called by preview.yml).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function previewDirName(number) {
  const n = Number(number);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid PR number: ${number}`);
  return `pr-${n}`;
}

const defaultGit = (args, cwd) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString('utf8');

/** One fetch, rm, commit and push on a fresh gh-pages worktree; null when the push lost a race and can be retried. */
function attemptRemoval({ number, dir, cwd, git, exists, makeTempDir, removeTempDir }, isLastAttempt) {
  git(['fetch', '--depth=1', 'origin', 'gh-pages'], cwd);
  const work = makeTempDir();
  try {
    git(['worktree', 'add', '--detach', work, 'FETCH_HEAD'], cwd);
    if (!exists(join(work, dir))) return { removed: false, reason: 'not-found' };
    git(['rm', '-rf', '--', dir], work);
    git(['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', `chore: remove web preview for closed PR #${number}`], work);
    try {
      git(['push', 'origin', 'HEAD:gh-pages'], work);
      return { removed: true, dir };
    } catch (err) {
      if (isLastAttempt) throw err;
      return null;
    }
  } finally {
    try { git(['worktree', 'remove', '--force', work], cwd); } catch { /* worktree already gone; removeTempDir cleans up */ }
    removeTempDir(work);
  }
}

export function removePreviewDir({
  number, cwd = process.cwd(), maxAttempts = 3, git = defaultGit, exists = existsSync,
  makeTempDir = () => mkdtempSync(join(tmpdir(), 'rift-gh-pages-')),
  removeTempDir = (dir) => rmSync(dir, { recursive: true, force: true }),
}) {
  const dir = previewDirName(number);
  if (!git(['ls-remote', '--heads', 'origin', 'gh-pages'], cwd).trim()) return { removed: false, reason: 'no-gh-pages' };
  const opts = { number, dir, cwd, git, exists, makeTempDir, removeTempDir };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const result = attemptRemoval(opts, attempt === maxAttempts);
    if (result) return result;
  }
}
