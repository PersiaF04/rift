import { test } from "node:test";
import assert from "node:assert/strict";

import { sheetMotion } from "../../apps/mobile/src/ui/overlayMotion.ts";

test("sheet full motion rises in on enter and slides down on dismiss", () => {
  const enter = sheetMotion("enter", false);
  assert.equal(enter.from.opacity, 0);
  assert.ok(enter.from.translateY > 0);
  assert.deepEqual(enter.to, { opacity: 1, translateY: 0 });

  const dismiss = sheetMotion("dismiss", false);
  assert.deepEqual(dismiss.from, { opacity: 1, translateY: 0 });
  assert.equal(dismiss.to.opacity, 0);
  assert.ok(dismiss.to.translateY > 0);
});

test("sheet reduced motion never translates and cross-fades only", () => {
  for (const phase of ["enter", "dismiss"]) {
    const spec = sheetMotion(phase, true);
    assert.equal(spec.from.translateY, 0, phase);
    assert.equal(spec.to.translateY, 0, phase);
  }
  assert.equal(sheetMotion("enter", true).from.opacity, 0);
  assert.equal(sheetMotion("enter", true).to.opacity, 1);
  assert.equal(sheetMotion("dismiss", true).from.opacity, 1);
  assert.equal(sheetMotion("dismiss", true).to.opacity, 0);
});
