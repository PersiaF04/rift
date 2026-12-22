import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p) => readFileSync(`apps/web/src/${p}`, "utf8");

test("globals.css enforces token roles, 44px touch targets, safe areas, zoom reflow and reduced motion", () => {
  const css = read("app/globals.css");
  for (const re of [/prefers-color-scheme:\s*dark/, /prefers-reduced-motion:\s*reduce/, /:focus-visible/, /--touch:\s*44px/, /safe-area-inset-bottom/, /max-height:\s*500px/]) assert.match(css, re);
  for (const f of ["app/layout.tsx", "components/CookieBanner.tsx", "app/legal/[slug]/page.tsx"]) assert.doesNotMatch(read(f), /\bstyle=\{\{/, f);
});

test("CookieBanner declines by default, guards blocked storage and hides on /legal/cookies", () => {
  const banner = read("components/CookieBanner.tsx");
  for (const re of [/useState<CookieConsent>\(DEFAULT_CONSENT\)/, /role="region" aria-label="Cookie choices"/, /Decline optional/, /Accept analytics/, /declineAll\(\)/, /aria-live="polite"/, /pathname === '\/legal\/cookies'/, /browser storage is unavailable/]) assert.match(banner, re);
});

test("legal route generates all four static pages, handles 404s and mounts CookieChoices", () => {
  const page = read("app/legal/[slug]/page.tsx");
  assert.match(page, /generateStaticParams/); assert.match(page, /notFound\(\)/); assert.match(page, /doc\.slug === 'cookies' \? <CookieChoices \/>/);
});

test("@rift/web typechecks and builds all legal routes cleanly", { timeout: 120_000 }, () => {
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
  execFileSync("npm", ["run", "build", "--workspace", "@rift/web"], { stdio: "pipe" });
});
