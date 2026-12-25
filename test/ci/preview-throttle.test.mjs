import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COOLDOWN_MS, shouldPublishPreview } from "../../scripts/ci/preview-throttle.mjs";

const NOW = Date.parse("2026-12-21T15:00:00Z");
const base = { owner: "PersiaF04", repo: "rift", number: 9, now: NOW };

function fakeGithub({ commits = [], status } = {}) {
  const calls = [];
  const listCommits = async (args) => {
    calls.push(args);
    if (status) throw Object.assign(new Error("err"), { status });
    return { data: commits };
  };
  return { calls, rest: { repos: { listCommits } } };
}

test("allows publish when gh-pages is absent or the PR was never published", async () => {
  const missing = fakeGithub({ status: 404 });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: missing }), { allow: true, reason: "no-gh-pages" });
  assert.deepEqual(missing.calls[0], { owner: "PersiaF04", repo: "rift", sha: "gh-pages", path: "pr-9", per_page: 1 });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: fakeGithub() }), { allow: true, reason: "never-published" });
});

test("throttles within 10 min and allows after cooldown or a removal commit", async () => {
  assert.equal(COOLDOWN_MS, 600_000);
  const recent = fakeGithub({ commits: [{ commit: { message: "chore: web preview for PR #9", committer: { date: "2026-12-21T14:55:00Z" } } }] });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: recent }), { allow: false, reason: "throttled", ageMs: 300_000, retryAfterMs: 300_000 });

  const elapsed = fakeGithub({ commits: [{ commit: { message: "chore: web preview for PR #9", committer: { date: "2026-12-21T14:50:00Z" } } }] });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: elapsed }), { allow: true, reason: "cooldown-elapsed", ageMs: 600_000 });

  const removed = fakeGithub({ commits: [{ commit: { message: "chore: remove web preview for closed PR #9", committer: { date: "2026-12-21T14:59:00Z" } } }] });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: removed }), { allow: true, reason: "last-was-removal" });
});

test("rethrows non-404 GitHub API errors", async () => {
  await assert.rejects(shouldPublishPreview({ ...base, github: fakeGithub({ status: 500 }) }));
});

test("preview.yml no longer publishes to gh-pages and retains maestro-e2e", () => {
  const yml = readFileSync(".github/workflows/preview.yml", "utf8");
  assert.match(yml, /maestro-e2e:/);
  assert.doesNotMatch(yml, /peaceiris\/actions-gh-pages|gh-pages|main-preview:|web-preview:|cleanup-preview:/);
});

test("falls back to the author date, allows an undated commit and rethrows non-404 errors", async () => {
  const at = (date) => ({ commit: { message: "chore: publish", author: { date } } });
  const authored = fakeGithub({ commits: [at("2026-12-21T14:58:00Z")] });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: authored }), { allow: false, reason: "throttled", ageMs: 120_000, retryAfterMs: COOLDOWN_MS - 120_000 });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: fakeGithub({ commits: [{ commit: { message: "x" } }] }) }), { allow: true, reason: "unknown-timestamp" });
  assert.deepEqual(await shouldPublishPreview({ ...base, github: fakeGithub({ commits: [{}] }) }), { allow: true, reason: "unknown-timestamp" });
  await assert.rejects(shouldPublishPreview({ ...base, github: fakeGithub({ status: 500 }) }), (e) => e.status === 500);
  const github = fakeGithub();
  await shouldPublishPreview({ ...base, github });
  assert.deepEqual(github.calls, [{ owner: "PersiaF04", repo: "rift", sha: "gh-pages", path: "pr-9", per_page: 1 }]);
});
