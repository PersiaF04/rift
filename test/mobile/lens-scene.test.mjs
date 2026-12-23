import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { blockOpacity, mosaics } from "../../apps/mobile/src/onboarding/scene.ts";
import { onboarding } from "../../apps/mobile/src/navigation/onboarding.ts";

test("the scene blurs exactly what the step 3 copy promises", () => {
  assert.deepEqual(mosaics.map((m) => m.subject), ["face", "screen", "papers"]);
  for (const { subject } of mosaics) assert.match(onboarding[2].body, new RegExp(subject, "i"));
});

test("every mosaic stays inside the viewfinder with room for its label above", () => {
  for (const m of mosaics) {
    assert.ok(m.left >= 0 && m.left + m.width <= 100, m.subject);
    assert.ok(m.top >= 10 && m.top + m.height <= 100, m.subject);
  }
});

test("block shades are stable, visible and uneven in both directions", () => {
  for (const line of [[0, 1, 2, 3].map((i) => blockOpacity(i, 2)), [0, 1, 2, 3].map((i) => blockOpacity(2, i))]) {
    assert.ok(new Set(line).size > 1);
    for (const o of line) assert.ok(o > 0 && o < 1);
  }
});

test("step 3 shows the Lens scene", () => {
  assert.match(readFileSync("apps/mobile/src/screens/WelcomeScreen.tsx", "utf8"), /<LensScene \/>/);
});
