import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p) => readFileSync(`apps/web/src/${p}`, "utf8");

test("globals.css enforces 44px touch targets, focus rings and reduced-motion parity", () => {
  const css = read("app/globals.css");
  for (const re of [/prefers-color-scheme:\s*dark/, /prefers-reduced-motion:\s*reduce/, /:focus-visible/, /min-height:\s*44px/, /min-width:\s*44px/]) {
    assert.match(css, re);
  }
});

test("CookieBanner declines by default and exposes accessible controls", () => {
  const banner = read("components/CookieBanner.tsx");
  for (const re of [/useState<CookieConsent>\(DEFAULT_CONSENT\)/, /role="region" aria-label="Cookie choices"/, /Decline optional/, /Accept analytics/, /declineAll\(\)/, /aria-live="polite"/]) {
    assert.match(banner, re);
  }
});

test("legal route generates all four static pages, handles 404s and mounts CookieChoices", () => {
  const page = read("app/legal/[slug]/page.tsx");
  assert.match(page, /generateStaticParams/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /doc\.slug === 'cookies' \? <CookieChoices \/>/);
});

test("@rift/web typechecks and builds all legal routes cleanly", { timeout: 120_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
  execFileSync("npm", ["run", "build", "--workspace", "@rift/web"], { stdio: "pipe" });
});
