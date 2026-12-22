import { test } from "node:test";
import assert from "node:assert/strict";

import { toastMotion } from "../../apps/mobile/src/ui/overlayMotion.ts";
import { describeToast } from "../../apps/mobile/src/ui/toast.ts";

test("toast full motion slides on enter and dismiss, reduced motion cross-fades only", () => {
  const enter = toastMotion("enter", false);
  assert.equal(enter.from.opacity, 0);
  assert.ok(enter.from.translateY > 0);
  assert.deepEqual(enter.to, { opacity: 1, translateY: 0 });
  assert.ok(toastMotion("dismiss", false).to.translateY > 0);

  for (const phase of ["enter", "dismiss"]) {
    const spec = toastMotion(phase, true);
    assert.equal(spec.from.translateY, 0, phase);
    assert.equal(spec.to.translateY, 0, phase);
  }
});

test("info toast uses polite live region and Notice badge", () => {
  const view = describeToast("Rift sealed. +25 XP.");
  assert.deepEqual(view, {
    badge: "Notice",
    liveRegion: "polite",
    role: "text",
    borderWeight: "thin",
    announcement: "Notice. Rift sealed. +25 XP.",
  });
});

test("error toast escalates to assertive live region, alert role and thick border", () => {
  const view = describeToast("Upload paused.", "error");
  assert.deepEqual(view, {
    badge: "Alert",
    liveRegion: "assertive",
    role: "alert",
    borderWeight: "thick",
    announcement: "Alert. Upload paused.",
  });
});
