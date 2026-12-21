import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MARKER,
  closedPreviewBody,
  markPreviewClosed,
  pagesUrl,
  previewBody,
  upsertPreviewComment,
} from "../../scripts/ci/preview-comment.mjs";

const context = {
  repo: { owner: "PersiaF04", repo: "rift" },
  payload: { pull_request: { number: 7, head: { sha: "abcdef1234567" } } },
  serverUrl: "https://github.com",
  runId: 42,
};

function fakeGithub({ comments = [], pages = true } = {}) {
  const calls = [];
  const checkPages = async () => { if (pages !== true) throw Object.assign(new Error("x"), { status: pages }); };
  const rest = {
    repos: { getPages: checkPages, requestPagesBuild: async () => { await checkPages(); calls.push(["pagesBuild"]); } },
    issues: {
      listComments: "listComments",
      createComment: async (args) => calls.push(["create", args]),
      updateComment: async (args) => calls.push(["update", args]),
    },
  };
  return { calls, rest, paginate: async (method) => (method === "listComments" ? comments : []) };
}

test("the Pages URL is lower-cased owner, repo and PR number", () => {
  assert.equal(pagesUrl({ owner: "PersiaF04", repo: "rift", number: 7 }), "https://persiaf04.github.io/rift/pr-7/");
});

test("the body is labelled as a web build and links the run artifact", () => {
  const body = previewBody({ url: "https://u/", pagesEnabled: true, runUrl: "https://run", sha: "abcdef1234567" });
  assert.ok(body.startsWith(MARKER));
  assert.match(body, /Open the web preview: https:\/\/u\//);
  assert.match(body, /commit abcdef1/);
  assert.match(body, /not a native build/);
  assert.match(body, /\(https:\/\/run\)/);
});

test("with Pages off the body says the link will 404 and how to enable it", () => {
  const body = previewBody({ url: "https://u/", pagesEnabled: false, runUrl: "https://run", sha: "abcdef1" });
  assert.match(body, /will 404/);
  assert.match(body, /gh-pages/);
});

test("a first run creates the comment on the PR", async () => {
  const github = fakeGithub({ comments: [{ id: 1, body: "unrelated" }] });
  await upsertPreviewComment({ github, context });
  assert.equal(github.calls.length, 1);
  const [kind, args] = github.calls[0];
  assert.equal(kind, "create");
  assert.equal(args.issue_number, 7);
  assert.match(args.body, /https:\/\/persiaf04\.github\.io\/rift\/pr-7\//);
  assert.match(args.body, /actions\/runs\/42/);
});

test("a later run updates the marked comment instead of adding another", async () => {
  const github = fakeGithub({ comments: [{ id: 1, body: "hi" }, { id: 9, body: `${MARKER}\nold`, user: { login: "github-actions[bot]" } }] });
  await upsertPreviewComment({ github, context });
  assert.deepEqual(github.calls.map(([kind, args]) => [kind, args.comment_id]), [["update", 9]]);
});

test("Pages returning 404 still posts, labelled as not enabled", async () => {
  const github = fakeGithub({ pages: 404 });
  const body = await upsertPreviewComment({ github, context });
  assert.match(body, /not enabled yet/);
  assert.equal(github.calls[0][0], "create");
});

test("other Pages errors fail loudly instead of posting a wrong label", async () => {
  const github = fakeGithub({ pages: 500 });
  await assert.rejects(upsertPreviewComment({ github, context }));
  assert.equal(github.calls.length, 0);
});

test("a marker in someone else's comment is ignored, so the bot posts its own", async () => {
  const github = fakeGithub({ comments: [{ id: 3, body: `${MARKER} quoted`, user: { login: "someone" } }] });
  await upsertPreviewComment({ github, context });
  assert.equal(github.calls[0][0], "create");
});

test("closing a PR requests a Pages rebuild and updates the bot comment", async () => {
  const github = fakeGithub({ comments: [{ id: 9, body: `${MARKER}\nold`, user: { login: "github-actions[bot]" } }] });
  const body = await markPreviewClosed({ github, context });
  assert.equal(body, closedPreviewBody({ number: 7, sha: "abcdef1234567", pagesRebuildRequested: true }));
  assert.match(body, /rebuild was requested/);
  assert.deepEqual(github.calls.map(([kind, args]) => (args ? [kind, args.comment_id] : [kind])), [["pagesBuild"], ["update", 9]]);
});

test("closing a PR with Pages off and no bot comment no-ops without creating one", async () => {
  const github = fakeGithub({ pages: 404, comments: [{ id: 3, body: `${MARKER} quoted`, user: { login: "someone" } }] });
  assert.equal(await markPreviewClosed({ github, context }), null);
  assert.equal(github.calls.length, 0);
});
