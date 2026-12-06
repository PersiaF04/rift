// Runs `npm run <script>` in every workspace that defines it, concurrently.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

function expandGlob(root, glob) {
  if (glob.includes("*") && !(glob.endsWith("/*") && !glob.slice(0, -2).includes("*"))) {
    throw new Error(`Unsupported workspace pattern: ${glob}`);
  }
  if (!glob.includes("*")) return [join(root, glob)];
  const base = join(root, glob.slice(0, -2));
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => join(base, e.name));
}

export function listWorkspaces(root) {
  const globs = readJson(join(root, "package.json")).workspaces ?? [];
  return globs
    .flatMap((g) => expandGlob(root, g))
    .filter((dir) => existsSync(join(dir, "package.json")))
    .map((dir) => {
      const pkg = readJson(join(dir, "package.json"));
      return { dir, name: pkg.name, scripts: pkg.scripts ?? {} };
    });
}

function prefixLines(stream, out, name) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk;
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const l of lines) out.write(`[${name}] ${l}\n`);
  });
  stream.on("end", () => buf && out.write(`[${name}] ${buf}\n`));
}

export async function runAll(root, script) {
  const targets = listWorkspaces(root).filter((w) => script in w.scripts);
  const results = await Promise.all(
    targets.map(
      (w) =>
        new Promise((done) => {
          const child = spawn("npm", ["run", script, "--if-present"], { cwd: w.dir, stdio: ["ignore", "pipe", "pipe"] });
          child.stdout.setEncoding("utf8");
          child.stderr.setEncoding("utf8");
          prefixLines(child.stdout, process.stdout, w.name);
          prefixLines(child.stderr, process.stderr, w.name);
          child.on("error", () => done({ name: w.name, ok: false }));
          child.on("close", (code) => done({ name: w.name, ok: code === 0 }));
        }),
    ),
  );
  return results.filter((r) => !r.ok).map((r) => r.name);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--root");
  const root = i >= 0 ? resolve(args.splice(i, 2)[1]) : process.cwd();
  const [script] = args;
  if (!script) {
    console.error("usage: run-workspaces.mjs <script> [--root <dir>]");
    process.exit(2);
  }
  const failed = await runAll(root, script);
  if (failed.length) {
    console.error(`${script} failed in: ${failed.join(", ")}`);
    process.exit(1);
  }
}
