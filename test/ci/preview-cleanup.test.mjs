import { test } from "node:test";
import assert from "node:assert/strict";
import { previewDirName, removePreviewDir } from "../../scripts/ci/preview-cleanup.mjs";

test("previewDirName accepts positive integers and rejects anything else", () => {
  assert.equal(previewDirName(42), "pr-42");
  assert.equal(previewDirName("7"), "pr-7");
  for (const bad of [0, -1, 1.5, "", "../etc", "42;rm"]) {
    assert.throws(() => previewDirName(bad), /Invalid PR number/);
  }
});

test("removePreviewDir returns no-gh-pages without fetching when the branch is absent", () => {
  const calls = [];
  const res = removePreviewDir({
    number: 12,
    cwd: "/repo",
    git: (args, cwd) => { calls.push([cwd, args]); return ""; },
  });
  assert.deepEqual(res, { removed: false, reason: "no-gh-pages" });
  assert.deepEqual(calls, [["/repo", ["ls-remote", "--heads", "origin", "gh-pages"]]]);
});

test("removePreviewDir cleans up the worktree when pr-<n> does not exist", () => {
  const calls = [];
  let removedTemp = null;
  const res = removePreviewDir({
    number: 12,
    cwd: "/repo",
    git: (args, cwd) => { calls.push([cwd, args[0]]); return "abc\trefs/heads/gh-pages\n"; },
    exists: () => false,
    makeTempDir: () => "/tmp/work",
    removeTempDir: (d) => { removedTemp = d; },
  });
  assert.deepEqual(res, { removed: false, reason: "not-found" });
  assert.deepEqual(calls, [["/repo", "ls-remote"], ["/repo", "fetch"], ["/repo", "worktree"], ["/repo", "worktree"]]);
  assert.equal(removedTemp, "/tmp/work");
});

test("removePreviewDir removes pr-<n>, commits, pushes, and removes the temp worktree", () => {
  const calls = [];
  let removedTemp = null;
  const res = removePreviewDir({
    number: 12,
    cwd: "/repo",
    git: (args, cwd) => { calls.push([cwd, args]); return "abc\trefs/heads/gh-pages\n"; },
    exists: (p) => p === "/tmp/work/pr-12",
    makeTempDir: () => "/tmp/work",
    removeTempDir: (d) => { removedTemp = d; },
  });
  assert.deepEqual(res, { removed: true, dir: "pr-12" });
  assert.deepEqual(calls.map(([cwd, a]) => [cwd, a[0]]), [
    ["/repo", "ls-remote"],
    ["/repo", "fetch"],
    ["/repo", "worktree"],
    ["/tmp/work", "rm"],
    ["/tmp/work", "-c"],
    ["/tmp/work", "push"],
    ["/repo", "worktree"],
  ]);
  assert.equal(removedTemp, "/tmp/work");
});
