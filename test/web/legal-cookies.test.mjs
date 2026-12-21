import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

import {
  CONSENT_KEY, DEFAULT_CONSENT, acceptAll, analyticsAllowed, declineAll,
  dismissBanner, loadConsent, parseConsent, persistConsent, saveChoice, shouldShowBanner,
} from "../../apps/web/src/legal/cookies.ts";
import { LEGAL_DOCS, LEGAL_SLUGS, getLegalDoc } from "../../apps/web/src/legal/pages.ts";

const fixedNow = () => "2026-12-21T12:00:00.000Z";
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

test("the web app is a Next.js TypeScript workspace that typechecks", { timeout: 120_000 }, () => {
  const pkg = JSON.parse(readFileSync("apps/web/package.json", "utf8"));
  assert.equal(pkg.name, "@rift/web");
  assert.equal(pkg.scripts.typecheck, "tsc --noEmit");
  for (const dep of ["next", "react", "react-dom"]) assert.ok(pkg.dependencies[dep], `${dep} is missing`);
  execFileSync("npm", ["run", "typecheck", "--workspace", "@rift/web"], { stdio: "pipe" });
});

test("cookie consent declines optional cookies by default and shows the banner until decided", () => {
  assert.equal(analyticsAllowed(DEFAULT_CONSENT), false);
  assert.equal(DEFAULT_CONSENT.necessary, true);
  assert.equal(shouldShowBanner(DEFAULT_CONSENT), true);
  assert.equal(analyticsAllowed(dismissBanner(fixedNow)), false);
  assert.equal(shouldShowBanner(dismissBanner(fixedNow)), false);
});

test("declineAll, acceptAll and saveChoice record explicit decisions and round-trip through storage", () => {
  const s = memStorage();
  assert.equal(persistConsent(s, declineAll(fixedNow)), true);
  assert.deepEqual(loadConsent(s), { decided: true, necessary: true, analytics: false, updatedAt: fixedNow() });
  persistConsent(s, acceptAll(fixedNow));
  assert.equal(analyticsAllowed(loadConsent(s)), true);
  assert.equal(shouldShowBanner(loadConsent(s)), false);
  persistConsent(s, saveChoice(false, fixedNow));
  assert.equal(analyticsAllowed(loadConsent(s)), false);
});

test("corrupt, missing or throwing storage fails closed to declined default", () => {
  assert.deepEqual(parseConsent(null), DEFAULT_CONSENT);
  assert.deepEqual(parseConsent("{not-json"), DEFAULT_CONSENT);
  assert.deepEqual(parseConsent(JSON.stringify({ decided: "yes", analytics: true })), DEFAULT_CONSENT);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.deepEqual(loadConsent(null), DEFAULT_CONSENT);
  assert.deepEqual(loadConsent(broken), DEFAULT_CONSENT);
  assert.equal(persistConsent(broken, declineAll(fixedNow)), false);
  assert.equal(persistConsent(null, declineAll(fixedNow)), false);
  assert.equal(CONSENT_KEY, "rift.cookie-consent.v1");
});

test("all four E13.R5 legal documents exist and reject unknown or inherited slugs", () => {
  assert.deepEqual(LEGAL_SLUGS, ["terms", "privacy", "cookies", "data-inventory"]);
  for (const doc of LEGAL_DOCS) { assert.ok(doc.title && doc.summary && doc.sections.length >= 2); assert.equal(getLegalDoc(doc.slug), doc); }
  assert.equal(getLegalDoc("unknown"), null);
  assert.equal(getLegalDoc("__proto__"), null);
  const inv = getLegalDoc("data-inventory").sections.map((s) => s.body).join(" ");
  assert.match(inv, /on device/i); assert.match(inv, /zero-retention/i); assert.match(inv, /30 days/i);
});
