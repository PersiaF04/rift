import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { headerSpec } from "../../apps/mobile/src/ui/systemHeader.ts";
import { space } from "../../apps/mobile/src/theme/tokens.ts";

test("headerSpec resolves route title, back visibility, and safe-area padding", () => {
  const welcome = headerSpec({ routeName: "Welcome", canGoBack: false, insets: { top: 0, left: 0, right: 0 } });
  assert.deepEqual(welcome, { title: "Welcome", showBack: false, paddingTop: space[2], paddingLeft: space[4], paddingRight: space[4] });

  const tutorial = headerSpec({ routeName: "Tutorial", title: "Tutorial Rift", canGoBack: true, insets: { top: 47, left: 8, right: 12 } });
  assert.deepEqual(tutorial, { title: "Tutorial Rift", showBack: true, paddingTop: 47, paddingLeft: space[4] + 8, paddingRight: space[4] + 12 });
});

test("RootNavigator hides stock headers everywhere and renders SystemHeader via screenLayout", () => {
  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  assert.match(nav, /headerShown:\s*false/);
  assert.match(nav, /screenLayout=/);
  assert.match(nav, /<SystemHeader\b/);
});
