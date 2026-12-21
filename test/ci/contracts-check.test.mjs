import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkContractChange, parseSemver } from "../../scripts/ci/contracts-check.mjs";

const PLAYER_V1 = `export const PlayerSchema = z.strictObject({\n  id: z.string(),\n  name: z.string(),\n});\n`;

test("parseSemver accepts MAJOR.MINOR.PATCH and rejects invalid strings", () => {
  assert.deepEqual(parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3 });
  assert.equal(parseSemver("1.2"), null);
  assert.equal(parseSemver("v1.0.0"), null);
  assert.equal(parseSemver(null), null);
});

test("passes when contracts are absent or first introduced with valid semver", () => {
  assert.equal(checkContractChange({}).kind, "absent");
  assert.equal(checkContractChange({ headVersion: "0.1.0", headFiles: { "a.ts": PLAYER_V1 } }).ok, true);
  assert.equal(checkContractChange({ headVersion: "bad" }).ok, false);
});

test("breaking changes without a major bump fail CI check", () => {
  const removed = checkContractChange({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": "" } });
  assert.equal(removed.ok, false);
  assert.match(removed.reasons[0], /major version bump/);
  const changedType = PLAYER_V1.replace("z.string()", "z.number()");
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": changedType } }).ok, false);
  const reqField = PLAYER_V1.replace("name: z.string(),", "name: z.string(),\n  email: z.string(),");
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": reqField } }).ok, false);
});

test("breaking changes with a major bump pass", () => {
  const res = checkContractChange({ baseVersion: "1.2.0", headVersion: "2.0.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": "" } });
  assert.equal(res.ok, true);
  assert.equal(res.kind, "breaking");
});

test("additive changes require at least a minor bump", () => {
  const optField = PLAYER_V1.replace("name: z.string(),", "name: z.string(),\n  nickname: z.string().optional(),");
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.0.1", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": optField } }).ok, false);
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": optField } }).ok, true);
  const addedExport = `${PLAYER_V1}\nexport const ExtraSchema = z.string();\n`;
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.0.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": addedExport } }).ok, false);
  assert.equal(checkContractChange({ baseVersion: "1.0.0", headVersion: "1.1.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": addedExport } }).ok, true);
});

test("comment-only edits do not require a version bump", () => {
  const res = checkContractChange({ baseVersion: "1.0.0", headVersion: "1.0.0", baseFiles: { "p.ts": PLAYER_V1 }, headFiles: { "p.ts": `// doc\n${PLAYER_V1}` } });
  assert.equal(res.ok, true);
  assert.equal(res.kind, "unchanged");
});

test("PR template carries the consumer-ok checklist and CI runs contracts-check", () => {
  const tpl = readFileSync(".github/pull_request_template.md", "utf8");
  assert.match(tpl, /ok for apps/);
  assert.match(tpl, /ok for workers/);
  assert.match(tpl, /packages\/contracts\/package\.json/);
  assert.match(tpl, /previous contract version/);
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /fetch-depth:\s*0/);
  assert.match(ci, /node scripts\/ci\/contracts-check\.mjs/);
  assert.match(ci, /test\/contracts\/\*\.test\.mjs/);
});
