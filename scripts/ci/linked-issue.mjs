// Every PR links its issue (#583): pure rules plus a thin GitHub REST adapter.
const CLOSE_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? +#(\d+)/gi;
const PART_RE = /\bpart +of +#(\d+)/gi;

const nums = (body, re) => [...new Set([...(body ?? '').matchAll(re)].map((m) => Number(m[1])))];

export function parseLinks(body) {
  return { closes: nums(body, CLOSE_RE), partOf: nums(body, PART_RE) };
}

export const HOW_TO_FIX = 'Add a line to the PR body naming the issue this PR is for:\n'
  + '  Closes #N    (Fixes/Resolves also work) when this PR finishes open issue #N\n'
  + '  Part of #N   when this PR is one slice of a stack; the last PR of the stack must say Closes #N';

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
  return { ok: true, message: `Linked: closes ${closes.map((n) => `#${n}`).join(' ') || '-'}; part of ${partOf.map((n) => `#${n}`).join(' ') || '-'}` };
}

export function githubIssues({ repo, token, fetchImpl = fetch }) {
  const call = async (path, init = {}) => {
    const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' };
    const res = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, { ...init, headers });
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`GitHub API ${res.status} on ${path}`);
    return res;
  };
  const send = (path, method, payload) => call(path, { method, body: JSON.stringify(payload) });
  return {
    state: async (n) => {
      const res = await call(`/issues/${n}`);
      if (!res.ok) return 'missing';
      const issue = await res.json();
      return issue.pull_request ? 'pull' : issue.state;
    },
    close: async (n, pr) => {
      await send(`/issues/${n}/comments`, 'POST', { body: `Closed by #${pr} (merged).` });
      await send(`/issues/${n}`, 'PATCH', { state: 'closed', state_reason: 'completed' });
    },
  };
}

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
  if (process.argv[2] === 'close') console.log(`Closed: ${(await closeLinked(BODY, PR, gh)).join(', ') || 'none'}`);
  else {
    const { ok, message } = await checkLinks(BODY, (n) => gh.state(n));
    console.log(message);
    if (!ok) console.log(`::error title=linked-issue::${message.replaceAll('\n', '%0A')}`);
    process.exitCode = ok ? 0 : 1;
  }
}
