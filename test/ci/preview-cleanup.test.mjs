import { test } from "node:test";
import assert from "node:assert/strict";
import { previewDirName, removePreviewDir } from "../../scripts/ci/preview-cleanup.mjs";

const opts = (overrides) => ({
  number: 12, cwd: "/repo", makeTempDir: () => "/tmp/work", removeTempDir: () => {}, ...overrides,
});

test("previewDirName accepts positive integers and rejects anything else", () => {
  assert.equal(previewDirName(42), "pr-42");
  assert.equal(previewDirName("7"), "pr-7");
  for (const bad of [0, -1, 1.5, "", "../etc", "42;rm"]) assert.throws(() => previewDirName(bad), /Invalid PR number/);
});

test("removePreviewDir returns no-gh-pages when the branch is absent", () => {
  const calls = [];
  const res = removePreviewDir(opts({ git: (args) => { calls.push(args[0]); return ""; } }));
  assert.deepEqual(res, { removed: false, reason: "no-gh-pages" });
  assert.deepEqual(calls, ["ls-remote"]);
});

test("removePreviewDir removes pr-<n> or returns not-found, always cleaning up the worktree", () => {
  let cleaned = 0;
  const missing = removePreviewDir(opts({
    git: () => "abc\trefs/heads/gh-pages\n", exists: () => false, removeTempDir: () => { cleaned++; },
  }));
  assert.deepEqual(missing, { removed: false, reason: "not-found" });

  const calls = [];
  const ok = removePreviewDir(opts({
    git: (args) => { calls.push(args[0]); return "abc\trefs/heads/gh-pages\n"; },
    exists: (p) => p === "/tmp/work/pr-12", removeTempDir: () => { cleaned++; },
  }));
  assert.deepEqual(ok, { removed: true, dir: "pr-12" });
  assert.deepEqual(calls, ["ls-remote", "fetch", "worktree", "rm", "-c", "push", "worktree"]);
  assert.equal(cleaned, 2);
});

test("removePreviewDir retries on a non-fast-forward push and throws after maxAttempts", () => {
  let pushes = 0;
  const ok = removePreviewDir(opts({
    exists: () => true,
    git: (args) => {
      if (args[0] === "push" && ++pushes === 1) throw new Error("non-fast-forward");
      return "abc\trefs/heads/gh-pages\n";
    },
  }));
  assert.deepEqual(ok, { removed: true, dir: "pr-12" });
  assert.equal(pushes, 2);

  assert.throws(() => removePreviewDir(opts({
    maxAttempts: 2, exists: () => true,
    git: (args) => {
      if (args[0] === "push") throw new Error("rejected");
      return "abc\trefs/heads/gh-pages\n";
    },
  })), /rejected/);
});
