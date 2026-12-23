// Executable contracts change protocol (docs/prd/protocols.md): version bump and compatibility check.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const OTHER_LANE_RE = /^(?:apps|services)\/|^packages\/(?!contracts\/)/;
const OPTIONAL_RE = /\.(?:optional|default|nullish)\s*\(/;
const OBJ_RE = /^const\s+\w+\s*=\s*z\.(?:strictObject|object)\(\{([\s\S]*)\}\)$/;
const ENUM_RE = /^const\s+\w+\s*=\s*z\.enum\(\[([\s\S]*)\]\)$/;
const UNION_RE = /^const\s+\w+\s*=\s*z\.discriminatedUnion\(([^,]+),\s*\[([\s\S]*)\]\)$/;

const norm = (s) => s.replace(/\s+/g, " ").trim();
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

export function parseSemver(raw) {
  const m = typeof raw === "string" ? SEMVER_RE.exec(raw.trim()) : null;
  return m ? { major: +m[1], minor: +m[2], patch: +m[3] } : null;
}
export function classifyBump(base, head) {
  if (!base || !head) return "invalid";
  if (head.major !== base.major) return head.major > base.major ? "major" : "downgrade";
  if (head.minor !== base.minor) return head.minor > base.minor ? "minor" : "downgrade";
  if (head.patch !== base.patch) return head.patch > base.patch ? "patch" : "downgrade";
  return "none";
}

const QUOTES = new Set(['"', "'", "`"]);
const OPENERS = new Set(["(", "{", "["]);
const CLOSERS = new Set([")", "}", "]"]);

/** Index of the quote that closes the string opened at i (backslash escapes skip a char), or src.length. */
function stringEnd(src, i) {
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === "\\") j++;
    else if (src[j] === src[i]) return j;
  }
  return src.length;
}

/** Visits every char outside string literals with the bracket depth before it and +1/-1/0 for opener/closer/other. */
function walkCode(src, visit) {
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (QUOTES.has(ch)) { i = stringEnd(src, i); continue; }
    const step = OPENERS.has(ch) ? 1 : CLOSERS.has(ch) ? -1 : 0;
    visit(ch, i, depth, step);
    depth += step;
  }
}

/** A newline ends a statement when the next line starts a declaration and this one is not an unfinished `=`. */
const isStatementBreak = (src, start, i) =>
  !/=\s*$/.test(src.slice(start, i)) && /^(?:export|const|type|interface|function)\b/.test(src.slice(i + 1).trimStart());

function splitTopLevel(src, sep = ",") {
  const parts = [];
  let start = 0;
  walkCode(src, (ch, i, depth, step) => {
    if (step !== 0 || depth !== 0) return;
    if (ch !== sep && !(sep === ";" && ch === "\n" && isStatementBreak(src, start, i))) return;
    const part = src.slice(start, i).trim(); if (part) parts.push(part); start = i + 1;
  });
  const tail = src.slice(start).trim();
  return tail ? [...parts, tail] : parts;
}

/** Records one top-level statement: a declaration, an `export *` re-export, or a named export list. */
function addStatement(map, file, stmt) {
  const m = /^(export\s+)?(const|type|interface|function)\s+(\w+)\b([\s\S]*)$/.exec(stmt);
  if (m) { map.set(`${file}:${m[1] ? "" : "internal:"}${m[3]}`, norm(`${m[2]} ${m[3]}${m[4]}`)); return; }
  const re = /^export\s+\*\s+from\s+["']([^"']+)["']$/.exec(stmt);
  if (re) { map.set(`${file}:*:${re[1]}`, norm(stmt)); return; }
  const named = /^export\s+(?:type\s+)?\{([^}]*)\}(?:\s+from\s+["']([^"']+)["'])?$/.exec(stmt);
  if (named) for (const s of splitTopLevel(named[1])) map.set(`${file}:export:${norm(s)}`, `${norm(s)}:${named[2] ?? ""}`);
}

export function extractDeclarations(files) {
  const map = new Map();
  for (const [file, raw] of Object.entries(files)) {
    for (const stmt of splitTopLevel(stripComments(raw), ";")) addStatement(map, file, stmt);
  }
  return map;
}
function isTopLevelOptional(expr) {
  let top = "";
  walkCode(expr, (ch, _i, depth, step) => { if ((step === -1 ? depth - 1 : depth) === 0) top += ch; });
  return OPTIONAL_RE.test(top);
}
function isAdditiveObject(baseBody, headBody) {
  const b = OBJ_RE.exec(baseBody), h = OBJ_RE.exec(headBody);
  if (!b || !h) return false;
  const fields = (s) => new Map(splitTopLevel(s).map((p) => { const i = p.indexOf(":"); return i < 0 ? [p, ""] : [norm(p.slice(0, i)), norm(p.slice(i + 1))]; }));
  const bf = fields(b[1]), hf = fields(h[1]);
  for (const [k, v] of bf) if (hf.get(k) !== v) return false;
  for (const [k, v] of hf) if (!bf.has(k) && !isTopLevelOptional(v)) return false;
  return hf.size > bf.size;
}
function isAdditiveList(baseBody, headBody, re) {
  const b = re.exec(baseBody), h = re.exec(headBody);
  if (!b || !h || (b[2] !== undefined && norm(b[1]) !== norm(h[1]))) return false;
  const bv = new Set(splitTopLevel(b[2] ?? b[1]).map(norm)), hv = new Set(splitTopLevel(h[2] ?? h[1]).map(norm));
  for (const v of bv) if (!hv.has(v)) return false;
  return hv.size > bv.size;
}

export function diffContracts(baseFiles, headFiles) {
  const base = extractDeclarations(baseFiles), head = extractDeclarations(headFiles);
  const breaking = [], additive = [];
  for (const [name, bVal] of base) {
    if (!head.has(name)) { breaking.push(`removed ${name}`); continue; }
    const hVal = head.get(name);
    if (bVal === hVal) continue;
    if (isAdditiveObject(bVal, hVal) || isAdditiveList(bVal, hVal, ENUM_RE) || isAdditiveList(bVal, hVal, UNION_RE)) additive.push(`extended ${name}`);
    else breaking.push(`changed ${name}`);
  }
  for (const name of head.keys()) if (!base.has(name)) additive.push(`added ${name}`);
  return { breaking, additive };
}

const requiredBumpFor = ({ breaking, additive }) => (breaking.length > 0 ? "major" : additive.length > 0 ? "minor" : "none");

/** A contracts PR must not also touch apps, services or other packages. */
function laneReason(changedFiles) {
  const otherLane = changedFiles.filter((f) => OTHER_LANE_RE.test(f));
  if (!changedFiles.some((f) => f.startsWith("packages/contracts/")) || otherLane.length === 0) return null;
  return `contracts PR must not mix other lanes (${otherLane.slice(0, 3).join(", ")})`;
}

/** Breaking changes need a major bump and additive ones at least a minor; downgrades are never valid. */
function bumpReason({ actualBump, requiredBump, baseVersion, headVersion, breaking, additive }) {
  const change = `${baseVersion} -> ${headVersion}`;
  if (actualBump === "downgrade" || actualBump === "invalid") return `invalid version change (${change})`;
  if (requiredBump === "major" && actualBump !== "major") return `breaking change requires a major version bump (${change}): ${breaking.join("; ")}`;
  const minorMet = actualBump === "minor" || actualBump === "major";
  if (requiredBump === "minor" && !minorMet) return `additive change requires at least a minor version bump (${change}): ${additive.join("; ")}`;
  return null;
}

export function checkContracts({ baseVersion, headVersion, baseExists = Boolean(baseVersion), headExists = Boolean(headVersion), baseFiles = {}, headFiles = {}, changedFiles = [] }) {
  if (!baseExists && !headExists) return { ok: true, requiredBump: "none", actualBump: "none", reasons: [] };
  const headVer = parseSemver(headVersion);
  if (!headVer) return { ok: false, requiredBump: "none", actualBump: "invalid", reasons: ["packages/contracts/package.json must declare a valid semver version"] };
  if (!baseExists) return { ok: true, requiredBump: "none", actualBump: "initial", reasons: [] };
  const actualBump = classifyBump(parseSemver(baseVersion), headVer);
  const diff = diffContracts(baseFiles, headFiles);
  const requiredBump = requiredBumpFor(diff);
  const reasons = [laneReason(changedFiles), bumpReason({ actualBump, requiredBump, baseVersion, headVersion, ...diff })].filter(Boolean);
  return { ok: reasons.length === 0, requiredBump, actualBump, reasons };
}

const defaultGit = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
function readContractsAt(ref, git, cwd) {
  let rawPkg, version = null, list = [];
  try { rawPkg = git(["show", `${ref}:packages/contracts/package.json`], cwd); } catch { return { exists: false, version: null, files: {} }; }
  try { version = JSON.parse(rawPkg).version ?? null; } catch { /* unparsable package.json: version stays null */ }
  try { list = git(["ls-tree", "-r", "--name-only", ref, "packages/contracts/src"], cwd).split("\n").filter((f) => f.endsWith(".ts")); } catch { /* no contracts src at this ref: no files */ }
  return { exists: true, version, files: Object.fromEntries(list.map((f) => [f.replace(/^packages\/contracts\/src\//, ""), git(["show", `${ref}:${f}`], cwd)])) };
}
export function runContractsCheck({ baseRef, cwd = process.cwd(), git = defaultGit } = {}) {
  const head = readContractsAt("HEAD", git, cwd);
  let hasBase = true;
  try { git(["rev-parse", "--verify", baseRef], cwd); } catch { hasBase = false; }
  if (!hasBase) return head.exists ? { ok: false, requiredBump: "none", actualBump: "invalid", reasons: [`cannot resolve base ref "${baseRef}" (use fetch-depth: 0)`] } : { ok: true, requiredBump: "none", actualBump: "none", reasons: [] };
  const base = readContractsAt(baseRef, git, cwd);
  const changedFiles = git(["diff", "--name-only", `${baseRef}...HEAD`], cwd).split("\n").filter(Boolean);
  return checkContracts({ baseVersion: base.version, headVersion: head.version, baseExists: base.exists, headExists: head.exists, baseFiles: base.files, headFiles: head.files, changedFiles });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const baseRef = process.env.CONTRACTS_BASE_REF || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "HEAD~1");
  const res = runContractsCheck({ baseRef });
  if (res.ok) console.log(`contracts-check: ok (required=${res.requiredBump}, actual=${res.actualBump})`);
  else { console.error(`contracts-check: FAILED\n- ${res.reasons.join("\n- ")}`); process.exitCode = 1; }
}
