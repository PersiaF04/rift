import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { en } from "../../apps/mobile/src/i18n/en.ts";

// Static lint for E16.R4 (#91): no hard-coded user-facing strings left in mobile components,
// and every i18n key referenced in mobile source exists in the English catalog.
const root = "apps/mobile/src";
const walk = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(dir, e.name), ext) : ext.some((x) => e.name.endsWith(x)) ? [join(dir, e.name)] : []);

const tsxFiles = Object.fromEntries(walk(root, [".tsx"]).map((f) => [relative(root, f), readFileSync(f, "utf8")]));
const allFiles = Object.fromEntries(walk(root, [".ts", ".tsx"]).map((f) => [relative(root, f), readFileSync(f, "utf8")]));

const stripComments = (code) => code.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("no hard-coded JSX text literals or user-facing string props remain in .tsx files", () => {
  const userProps = /\b(label|title|kicker|accessibilityLabel|placeholder|name)=["']([^"']*[A-Za-z][^"']*)["']/g;
  const jsxText = />([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g;
  for (const [file, raw] of Object.entries(tsxFiles)) {
    const code = stripComments(raw);
    for (const m of code.matchAll(userProps)) {
      assert.fail(`${file}: hard-coded ${m[1]}="${m[2]}" — move to i18n/en.ts`);
    }
    for (const m of code.matchAll(jsxText)) {
      assert.fail(`${file}: hard-coded JSX text "${m[1].trim()}" — move to i18n/en.ts`);
    }
  }
});

test("every t() and plural() key used in mobile source exists in the English catalog", () => {
  for (const [file, raw] of Object.entries(allFiles)) {
    if (file.startsWith("i18n/")) continue;
    for (const m of stripComments(raw).matchAll(/\b(?:t|plural)\(\s*['"]([^'"]+)['"]/g)) {
      assert.ok(Object.hasOwn(en, m[1]), `${file}: unknown i18n key "${m[1]}"`);
    }
  }
});

test("English catalog has no empty strings or empty plural forms", () => {
  for (const [key, val] of Object.entries(en)) {
    if (typeof val === "string") assert.ok(val.trim().length > 0, `empty i18n string: ${key}`);
    else {
      assert.ok(typeof val.other === "string" && val.other.trim().length > 0, `empty plural other: ${key}`);
      for (const [form, text] of Object.entries(val)) assert.ok(text.trim().length > 0, `empty plural ${key}.${form}`);
    }
  }
});
