import { test } from "node:test";
import assert from "node:assert/strict";

import { notificationKinds, validateNotificationSettings } from "../../apps/mobile/src/notifications/deepLinks.ts";
import {
  MAX_WEEKLY_CAP,
  MIN_WEEKLY_CAP,
  afterSave,
  defaultNotificationSettings,
  saveStatusKey,
  shiftHour,
  shiftWeeklyCap,
} from "../../apps/mobile/src/notifications/settings.ts";

test("defaultNotificationSettings enables every E11.R2 kind with valid quiet hours and weekly cap", () => {
  const s = defaultNotificationSettings();
  for (const { kind } of notificationKinds) assert.equal(s.kinds[kind], true);
  assert.equal(s.quietHours.enabled, true);
  assert.equal(s.smartSend, true);
  assert.equal(validateNotificationSettings(s), null);
});

test("shiftHour wraps around 24-hour boundaries and shiftWeeklyCap clamps within bounds", () => {
  assert.equal(shiftHour(0, -1), 23);
  assert.equal(shiftHour(23, 1), 0);
  assert.equal(shiftHour(22, -2), 20);
  assert.equal(shiftWeeklyCap(MIN_WEEKLY_CAP, -1), MIN_WEEKLY_CAP);
  assert.equal(shiftWeeklyCap(MAX_WEEKLY_CAP, 1), MAX_WEEKLY_CAP);
  assert.equal(shiftWeeklyCap(14, 1), 15);
});

test("saveStatusKey maps idle, saving, saved, offline and retryable errors to i18n keys", () => {
  assert.equal(saveStatusKey({ kind: "idle" }), null);
  assert.equal(saveStatusKey({ kind: "saving" }), "keeper.saving");
  assert.equal(saveStatusKey(afterSave({ ok: true, value: defaultNotificationSettings() })), "notify.saved");
  assert.equal(saveStatusKey(afterSave({ ok: false, error: { kind: "offline" } })), "notify.offline");
  assert.equal(saveStatusKey(afterSave({ ok: false, error: { kind: "unavailable" } })), "notify.saveFailed");
});
