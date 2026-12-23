import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { authPanelKeys } from "../../apps/mobile/src/auth/flow.ts";
import { en } from "../../apps/mobile/src/i18n/en.ts";
import { pathFor } from "../../apps/mobile/src/navigation/linking.ts";
import { route } from "../../apps/mobile/src/navigation/routes.ts";

test("authPanelKeys gives claim and sign-in their own kicker, title and intro, all in the catalog", () => {
  const claim = authPanelKeys("claim");
  const signIn = authPanelKeys("sign_in");
  assert.deepEqual([en[claim.kicker], en[claim.title]], ["KEEPER // SAVE PROGRESS", "Keep your rank on any phone"]);
  assert.deepEqual([en[signIn.kicker], en[signIn.title]], ["KEEPER // SIGN IN", "Return to your Rifts"]);
  assert.match(en[claim.intro], /^You cleared your first Rift/);
  assert.match(en[signIn.intro], /passkey first/);
});

test("AuthScreen frames the flow in one SystemPanel with failures as an alert strip inside it", () => {
  const screen = readFileSync("apps/mobile/src/screens/AuthScreen.tsx", "utf8");
  assert.equal(screen.match(/<SystemPanel\b/g)?.length, 1);
  assert.match(screen, /<SystemPanel kicker=\{t\(keys\.kicker\)\} title=\{t\(keys\.title\)\} accent=\{auth\.kind === 'done'\}>/);
  const notice = screen.slice(screen.indexOf("function AuthNotice"));
  assert.match(notice, /borderLeftColor: error \? color\.danger : color\.action/);
  assert.match(notice, /accessibilityRole=\{error \? 'alert' : 'text'\}/);
  assert.match(screen, /\{auth\.kind === 'done' \? \(\s*<PrimaryButton label=\{t\('auth\.continue'\)\}/, "Continue is the one primary once signed in");
  assert.doesNotMatch(screen, /'S\d+ \/\//, "no internal screen codes in a kicker");
});

test("SignIn and AccountClaim routes are registered with kebab-case deep links", () => {
  assert.equal(route("SignIn").primary.label, "Continue with a passkey");
  assert.equal(route("AccountClaim").primary.label, "Save with a passkey");
  assert.equal(pathFor("SignIn"), "sign-in");
  assert.equal(pathFor("AccountClaim"), "account-claim");
});

test("RootNavigator wires AuthScreen and ResultScreen gates the post-clear claim prompt", () => {
  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  assert.match(nav, /SignIn: AuthScreen/);
  assert.match(nav, /AccountClaim: AuthScreen/);
  const result = readFileSync("apps/mobile/src/screens/ResultScreen.tsx", "utf8");
  assert.match(result, /shouldPromptClaim/);
  assert.match(result, /AccountClaim/);
});
