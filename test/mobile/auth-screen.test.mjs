import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pathFor } from "../../apps/mobile/src/navigation/linking.ts";
import { route } from "../../apps/mobile/src/navigation/routes.ts";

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
