import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { WEB_SHELL_MAX_WIDTH, webShellFrame } from "../../apps/mobile/src/ui/webShellLayout.ts";

test("web shell caps wide viewports to a centred phone column (~430px) and stays full-width on phones", () => {
  assert.equal(WEB_SHELL_MAX_WIDTH, 430);
  assert.deepEqual(webShellFrame(390), { framed: false, maxWidth: 430, width: 390 });
  assert.deepEqual(webShellFrame(430), { framed: false, maxWidth: 430, width: 430 });
  assert.deepEqual(webShellFrame(1280), { framed: true, maxWidth: 430, width: 430 });
});

test("App wraps RootNavigator in WebShell", () => {
  const app = readFileSync("apps/mobile/App.tsx", "utf8");
  assert.match(app, /<WebShell>[\s\S]*<RootNavigator \/>[\s\S]*<\/WebShell>/);
});
