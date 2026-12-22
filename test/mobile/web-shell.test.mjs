import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { SCREEN_BODY_TEST_ID, SCREEN_TEST_ID, WEB_SHELL_ID, WEB_SHELL_MAX_WIDTH, webBodyScrollCss, webShellFrame } from "../../apps/mobile/src/ui/webShellLayout.ts";

test("web shell caps wide viewports to a centred phone column (~430px) and stays full-width on phones", () => {
  assert.equal(WEB_SHELL_MAX_WIDTH, 430);
  assert.deepEqual(webShellFrame(390), { framed: false, maxWidth: 430, width: 390 });
  assert.deepEqual(webShellFrame(430), { framed: false, maxWidth: 430, width: 430 });
  assert.deepEqual(webShellFrame(1280), { framed: true, maxWidth: 430, width: 430 });
});

test("web body scroll CSS unlocks document scrolling and removes inner scroll boxes", () => {
  const css = webBodyScrollCss();
  assert.match(css, /overflow-y:\s*auto\s*!important/);
  assert.match(css, new RegExp(`#${WEB_SHELL_ID}\\b`));
  assert.match(css, new RegExp(`data-testid="${SCREEN_TEST_ID}"`));
  assert.match(css, new RegExp(`data-testid="${SCREEN_BODY_TEST_ID}"`));
  assert.match(css, /overflow:\s*visible\s*!important/);
  const shell = readFileSync("apps/mobile/src/ui/WebShell.tsx", "utf8");
  assert.match(shell, /webBodyScrollCss\(\)/);
  assert.doesNotMatch(shell, /overflow:\s*'hidden'/);
});

test("App wraps RootNavigator in WebShell", () => {
  const app = readFileSync("apps/mobile/App.tsx", "utf8");
  assert.match(app, /<WebShell>[\s\S]*<RootNavigator \/>[\s\S]*<\/WebShell>/);
});
