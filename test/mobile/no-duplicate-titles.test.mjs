import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { onboarding } from "../../apps/mobile/src/navigation/onboarding.ts";
import { routes } from "../../apps/mobile/src/navigation/routes.ts";

const rootNav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
const stubScreen = readFileSync("apps/mobile/src/screens/StubScreen.tsx", "utf8");

function resolveScreenFiles() {
  const imports = new Map();
  for (const m of rootNav.matchAll(/import\s+\{([^}]+)\}\s+from\s+'(\.\.\/screens\/[^']+)'/g)) {
    for (const name of m[1].split(",").map((s) => s.trim()).filter(Boolean)) {
      imports.set(name, m[2].replace(/^\.\.\//, "apps/mobile/src/"));
    }
  }
  const mapBlock = rootNav.match(/const screens:[^{]+\{([^}]+)\}/)?.[1] ?? "";
  const routeFiles = new Map();
  for (const m of mapBlock.matchAll(/(\w+):\s*(\w+)/g)) {
    routeFiles.set(m[1], imports.get(m[2]));
  }
  return routeFiles;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("StubScreen does not repeat screen.title as an in-body heading", () => {
  assert.doesNotMatch(stubScreen, /screen\.title/);
  assert.match(stubScreen, /<SystemPanel\b[^>]*title=\{step\?\.heading\}/);
});

test("onboarding step headings never repeat their route navigation header title", () => {
  const byName = new Map(routes.map((r) => [r.name, r.title]));
  for (const step of onboarding) {
    assert.notEqual(step.heading, byName.get(step.route), `${step.route} repeats nav title`);
  }
});

test("no registered screen repeats its navigation header title verbatim in the body", () => {
  const routeFiles = resolveScreenFiles();
  for (const r of routes) {
    const file = routeFiles.get(r.name) ?? "apps/mobile/src/screens/StubScreen.tsx";
    const src = readFileSync(file, "utf8");
    const t = escapeRe(r.title);
    assert.doesNotMatch(
      src,
      new RegExp(`<Text\\s+variant="title"[^>]*>\\s*(?:\\{screen\\.title\\}|${t})\\s*</Text>`),
      `${r.name} (${file}) repeats nav title "${r.title}" in <Text variant="title">`,
    );
    assert.doesNotMatch(
      src,
      new RegExp(`<SystemPanel\\b[^>]*\\btitle="${t}"`),
      `${r.name} (${file}) repeats nav title "${r.title}" in <SystemPanel title>`,
    );
  }
});
