import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

test("globals.css enforces neutral tokens, dark mode, 44px touch targets, focus rings and reduced motion", () => {
  const css = readFileSync("apps/web/src/app/globals.css", "utf8");
  for (const re of [/prefers-color-scheme:\s*dark/, /prefers-reduced-motion:\s*reduce/, /:focus-visible/, /min-height:\s*44px/, /min-width:\s*44px/]) {
    assert.match(css, re);
  }
});

test("@rift/web typechecks cleanly", { timeout: 60_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
});
