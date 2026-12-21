import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareSpaFallback } from "../../scripts/ci/prepare-spa-fallback.mjs";

const HTML = "<!doctype html><html><head><meta charset=\"utf-8\"></head><body><div id=\"root\"></div></body></html>";

test("prepareSpaFallback writes 404.html for PR previews and adds PR subpath redirect on root", () => {
  const dir = mkdtempSync(join(tmpdir(), "rift-spa-"));
  try {
    writeFileSync(join(dir, "index.html"), HTML);
    prepareSpaFallback({ distDir: dir, isRoot: false });
    const prIndex = readFileSync(join(dir, "index.html"), "utf8");
    const pr404 = readFileSync(join(dir, "404.html"), "utf8");
    assert.equal(pr404, prIndex);
    assert.match(prIndex, /history\.replaceState/);
    assert.doesNotMatch(pr404, /location\.replace/);

    prepareSpaFallback({ distDir: dir, isRoot: true });
    const rootIndex = readFileSync(join(dir, "index.html"), "utf8");
    const root404 = readFileSync(join(dir, "404.html"), "utf8");
    assert.equal(rootIndex, prIndex);
    assert.match(root404, /location\.replace/);
    assert.match(root404, /pr-\\d\+/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("preview.yml generates 404.html for both main root and PR preview exports", () => {
  const yml = readFileSync(".github/workflows/preview.yml", "utf8");
  assert.match(yml, /node scripts\/ci\/prepare-spa-fallback\.mjs apps\/mobile\/dist --root/);
  assert.match(yml, /node scripts\/ci\/prepare-spa-fallback\.mjs apps\/mobile\/dist\n/);
});
