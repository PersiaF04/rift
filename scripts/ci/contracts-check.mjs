// Enforces docs/prd/protocols.md: contract version field and semver compatibility in CI.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const EXPORT_DECL = /^export\s+(?:const|let|var|type|interface|enum|function|class)\s+([A-Za-z0-9_$]+)/;
const OPTIONAL_LINE = /\?\s*:|\.optional\s*\(/;

export function parseSemver(version) {
  const m = typeof version === "string" ? SEMVER.exec(version.trim()) : null;
  return m ? { major: +m[1], minor: +m[2], patch: +m[3] } : null;
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const depthOf = (s) => [...s].reduce((d, c) => d + ("{([".includes(c) ? 1 : "})]".includes(c) ? -1 : 0), 0);

export function extractExports(files) {
  const symbols = new Map();
  for (const [file, raw] of Object.entries(files)) {
    const lines = stripComments(raw).split("\n").map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i += 1) {
      const decl = EXPORT_DECL.exec(lines[i]);
      if (decl) {
        const body = [lines[i]];
        let depth = depthOf(lines[i]);
        while (i + 1 < lines.length && (depth > 0 || !/[;}]$/.test(lines[i]))) depth += depthOf(lines[++i]), body.push(lines[i]);
        symbols.set(`${file}:${decl[1]}`, body);
      } else if (lines[i].startsWith("export ")) symbols.set(`${file}:${lines[i]}`, [lines[i]]);
    }
  }
  return symbols;
}

function isAdditiveBody(baseLines, headLines) {
  let bi = 0;
  const added = [];
  for (const line of headLines) bi < baseLines.length && line === baseLines[bi] ? bi++ : added.push(line);
  return bi === baseLines.length && added.length > 0 && added.every((l) => OPTIONAL_LINE.test(l));
}

export function classifyContractChange(baseFiles = {}, headFiles = {}) {
  const [base, head] = [extractExports(baseFiles), extractExports(headFiles)];
  const breaking = [], additive = [];
  for (const [key, baseLines] of base) {
    const headLines = head.get(key);
    if (!headLines) breaking.push(`removed ${key}`);
    else if (baseLines.join("\n") !== headLines.join("\n")) {
      if (isAdditiveBody(baseLines, headLines)) additive.push(`extended ${key}`);
      else breaking.push(`modified ${key}`);
    }
  }
  for (const key of head.keys()) if (!base.has(key)) additive.push(`added ${key}`);
  return { breaking, additive };
}

export function checkContractChange({ baseVersion = null, headVersion = null, baseFiles = {}, headFiles = {} }) {
  if (baseVersion === null && headVersion === null) return { ok: true, kind: "absent", reasons: [] };
  const head = parseSemver(headVersion);
  if (!head) return { ok: false, kind: "invalid", reasons: ["packages/contracts/package.json must declare a valid MAJOR.MINOR.PATCH version"] };
  if (baseVersion === null) return { ok: true, kind: "initial", reasons: [] };
  const base = parseSemver(baseVersion);
  if (!base) return { ok: false, kind: "invalid", reasons: [`base version "${baseVersion}" is not valid semver`] };
  const { breaking, additive } = classifyContractChange(baseFiles, headFiles);
  if (breaking.length > 0 && head.major <= base.major)
    return { ok: false, kind: "breaking", reasons: [`breaking contract change requires a major version bump (${baseVersion} -> ${headVersion}): ${breaking.join(", ")}`] };
  const hasMinorOrMajor = head.major > base.major || (head.major === base.major && head.minor > base.minor);
  if (breaking.length === 0 && additive.length > 0 && !hasMinorOrMajor)
    return { ok: false, kind: "additive", reasons: [`additive contract change requires at least a minor version bump (${baseVersion} -> ${headVersion}): ${additive.join(", ")}`] };
  return { ok: true, kind: breaking.length > 0 ? "breaking" : additive.length > 0 ? "additive" : "unchanged", reasons: [] };
}

const git = (args) => { try { return execFileSync("git", args, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }); } catch { return null; } };
const pkgVersion = (raw) => { if (raw === null) return null; try { return JSON.parse(raw).version ?? ""; } catch { return ""; } };
const gitSources = (ref) => Object.fromEntries((git(["ls-tree", "-r", "--name-only", ref, "--", "packages/contracts/src"]) ?? "").split("\n").filter((f) => f.endsWith(".ts")).map((p) => [p, git(["show", `${ref}:${p}`])]).filter(([, v]) => v !== null));
const diskSources = (root = "packages/contracts/src") => existsSync(root)
  ? Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(".ts")).map((e) => join(e.parentPath ?? e.path, e.name).replaceAll("\\", "/")).map((p) => [p, readFileSync(p, "utf8")]))
  : {};

export function runCli(baseRef = process.argv[2] || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "HEAD~1")) {
  const pkg = "packages/contracts/package.json";
  const baseVersion = pkgVersion(git(["show", `${baseRef}:${pkg}`]));
  const headVersion = pkgVersion(existsSync(pkg) ? readFileSync(pkg, "utf8") : null);
  const res = checkContractChange({ baseVersion, headVersion, baseFiles: baseVersion === null ? {} : gitSources(baseRef), headFiles: headVersion === null ? {} : diskSources() });
  if (!res.ok) { res.reasons.forEach((r) => console.error(`contracts-check: FAIL: ${r}`)); process.exitCode = 1; }
  else console.log(`contracts-check: ok (${res.kind})`);
  return res;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
