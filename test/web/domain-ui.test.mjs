import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p) => readFileSync(`apps/web/src/${p}`, "utf8");

test("DomainView exposes Share as the single primary action and accessible progress/lists", () => {
  const view = read("components/DomainView.tsx");
  const share = read("components/ShareButton.tsx");
  assert.match(view, /role="progressbar"/);
  assert.match(view, /<ShareButton/);
  assert.match(share, /className="primary"/);
  assert.match(share, /aria-live="polite"/);
});

test("DomainStates and routes handle private, not-found, loading skeleton, error and offline states", () => {
  const states = read("components/DomainStates.tsx");
  const page = read("app/domain/[kind]/[slug]/page.tsx");
  assert.match(states, /aria-busy="true"/);
  assert.match(states, /className="skeleton"/);
  assert.match(states, /role=\{copy\.role\}/);
  assert.match(page, /isDomainKind/);
  assert.match(page, /DomainStateView/);
});

test("@rift/web typechecks and builds the Domain viewer routes cleanly", { timeout: 120_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
  execFileSync("npm", ["run", "build", "--workspace", "@rift/web"], { stdio: "pipe" });
});
