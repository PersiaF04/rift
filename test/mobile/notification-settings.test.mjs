import { test } from "node:test";
import assert from "node:assert/strict";

import { NOTIFICATION_KINDS } from "../../apps/mobile/src/notifications/deepLinks.ts";
import {
  MAX_WEEKLY_CAP,
  MIN_WEEKLY_CAP,
  afterSave,
  defaultNotificationSettings,
  saveStatusNote,
  validateNotificationSettings,
} from "../../apps/mobile/src/notifications/settings.ts";

test("defaultNotificationSettings enables every E11.R2 kind with valid quiet hours and weekly cap", () => {
  const s = defaultNotificationSettings();
  for (const kind of NOTIFICATION_KINDS) assert.equal(s.kinds[kind], true);
  assert.equal(s.quietHours.enabled, true);
  assert.equal(s.smartSendTime, true);
  assert.equal(validateNotificationSettings(s), null);
});

test("validateNotificationSettings rejects bad HH:MM quiet hours, equal bounds and out-of-range caps", () => {
  const base = defaultNotificationSettings();
  assert.match(validateNotificationSettings({ ...base, quietHours: { enabled: true, start: "25:00", end: "08:00" } }), /HH:MM/);
  assert.match(validateNotificationSettings({ ...base, quietHours: { enabled: true, start: "08:00", end: "08:00" } }), /differ/);
  assert.equal(validateNotificationSettings({ ...base, quietHours: { enabled: false, start: "bad", end: "bad" } }), null);
  assert.match(validateNotificationSettings({ ...base, weeklyCap: MIN_WEEKLY_CAP - 1 }), /Weekly cap/);
  assert.match(validateNotificationSettings({ ...base, weeklyCap: MAX_WEEKLY_CAP + 1 }), /Weekly cap/);
  assert.match(validateNotificationSettings({ ...base, weeklyCap: 3.5 }), /Weekly cap/);
});

test("saveStatusNote handles idle, saving, saved, offline and retryable errors", () => {
  assert.equal(saveStatusNote({ kind: "idle" }), null);
  assert.match(saveStatusNote({ kind: "saving" }), /Saving/);
  assert.match(saveStatusNote(afterSave({ ok: true, value: defaultNotificationSettings() })), /saved/i);
  assert.match(saveStatusNote(afterSave({ ok: false, error: { kind: "offline" } })), /offline/i);
  assert.match(saveStatusNote(afterSave({ ok: false, error: { kind: "unavailable" } })), /Try again/);
});
