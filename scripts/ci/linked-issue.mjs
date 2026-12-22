// Every PR links its issue (#583). Pure rules plus a thin GitHub REST adapter.
const CLOSE_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? +#(\d+)/gi;
const PART_RE = /\bpart +of +#(\d+)/gi;

const nums = (body, re) => [...new Set([...(body ?? '').matchAll(re)].map((m) => Number(m[1])))];

export function parseLinks(body) {
  return { closes: nums(body, CLOSE_RE), partOf: nums(body, PART_RE) };
}

export const HOW_TO_FIX = [
  "Add a line to the PR body naming the issue this PR is for:",
  "  Closes #N    (Fixes/Resolves also work) when this PR finishes open issue #N",
  "  Part of #N   when this PR is one slice of a stack; the last PR of the stack must say Closes #N",
].join('\n');

// issueState(n) resolves to 'open', 'closed', 'pull' (a PR number) or 'missing'.
export async function checkLinks(body, issueState) {
  const { closes, partOf } = parseLinks(body);
  if (closes.length === 0 && partOf.length === 0) return { ok: false, message: `This PR does not link an issue.\n${HOW_TO_FIX}` };
  const bad = [];
  for (const n of [...closes, ...partOf]) {
    const state = await issueState(n);
    if (state !== 'open') bad.push(`#${n} is ${state === 'pull' ? 'a pull request, not an issue' : state === 'closed' ? 'already closed' : 'not an issue in this repo'}`);
  }
  if (bad.length) return { ok: false, message: `Linked issue check failed: ${bad.join('; ')}.\n${HOW_TO_FIX}` };
  return { ok: true, message: `Linked: ${[...closes.map((n) => `closes #${n}`), ...partOf.map((n) => `part of #${n}`)].join(', ')}` };
}

export function githubIssues({ repo, token, fetchImpl = fetch }) {
  const call = (path, init = {}) => fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
    ...init, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', ...init.headers },
  });
  return {
    async state(n) {
      const res = await call(`/issues/${n}`);
      if (res.status === 404 || res.status === 410) return 'missing';
      if (!res.ok) throw new Error(`GitHub API ${res.status} reading issue #${n}`);
      const issue = await res.json();
      return issue.pull_request ? 'pull' : issue.state;
    },
    async close(n, pr) {
      await call(`/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ body: `Closed by #${pr} (merged).` }) });
      await call(`/issues/${n}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) });
    },
  };
}

// GitHub only acts on "Closes #N" for merges into the default branch; this closes them for stacked merges too.
export async function closeLinked(body, pr, gh) {
  const closed = [];
  for (const n of parseLinks(body).closes) {
    if ((await gh.state(n)) === 'open') { await gh.close(n, pr); closed.push(n); }
  }
  return closed;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { BODY, GH_TOKEN, REPO, PR } = process.env;
  const gh = githubIssues({ repo: REPO, token: GH_TOKEN });
  if (process.argv[2] === 'close') {
    console.log(`Closed: ${(await closeLinked(BODY, PR, gh)).map((n) => `#${n}`).join(' ') || 'none'}`);
  } else {
    const { ok, message } = await checkLinks(BODY, (n) => gh.state(n));
    console.log(message);
    if (!ok) console.log(`::error title=linked-issue::${message.replaceAll('\n', '%0A')}`);
    process.exitCode = ok ? 0 : 1;
  }
}
