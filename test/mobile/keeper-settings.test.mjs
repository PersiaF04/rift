import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createMemoryStorage, formatHour, isQuietHour, saveKeeperSettings, stepHour, syncKeeperSettings, toneCopy, validateQuietHours } from "../../apps/mobile/src/keeper/settings.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("quiet hours validate bounds and wrap cleanly across midnight", () => {
  const overnight = { enabled: true, startHour: 22, endHour: 7 };
  assert.equal(validateQuietHours(overnight), null);
  assert.deepEqual([23, 6, 7].map((h) => isQuietHour(overnight, h)), [true, true, false]);
  assert.equal(isQuietHour({ enabled: true, startHour: 13, endHour: 15 }, 14), true);
  assert.equal(isQuietHour({ enabled: false, startHour: 22, endHour: 7 }, 23), false);
  assert.match(validateQuietHours({ enabled: true, startHour: 22, endHour: 22 }), /differ/);
  assert.match(validateQuietHours({ enabled: true, startHour: 24, endHour: 7 }), /00:00 to 23:00/);
  assert.deepEqual([formatHour(stepHour(0, -1)), formatHour(stepHour(23, 1))], ["23:00", "00:00"]);
  assert.ok(toneCopy.strict.sample && toneCopy.encouraging.sample);
});

test("settings persist locally, sync to provider, and replay idempotently", async () => {
  const provider = replay("normal"), storage = createMemoryStorage(), key = randomUUID();
  const next = { tone: "encouraging", quietHours: { enabled: true, startHour: 21, endHour: 6 } };
  const saved = await saveKeeperSettings(next, provider, storage, key);
  assert.equal(saved.ok && saved.synced && saved.settings.tone === "encouraging", true);
  assert.deepEqual(await provider.saveKeeperSettings({ tone: "strict", quietHours: next.quietHours }, key), { ok: true, value: saved.settings });
  const reloaded = await syncKeeperSettings(provider, storage);
  assert.equal(reloaded.ok && reloaded.synced, true);
  assert.deepEqual(reloaded.settings.quietHours, next.quietHours);
});

test("offline saves persist locally and sync with the original idempotency key when back online", async () => {
  const storage = createMemoryStorage(), key = randomUUID(), seenKeys = [], online = replay("normal");
  const next = { tone: "encouraging", quietHours: { enabled: false, startHour: 22, endHour: 7 } };
  assert.equal((await saveKeeperSettings(next, replay("offline"), storage, key)).synced, false);
  const tracked = { ...online, saveKeeperSettings: (s, k) => (seenKeys.push(k), online.saveKeeperSettings(s, k)) };
  assert.equal((await syncKeeperSettings(tracked, storage)).synced, true);
  assert.deepEqual(seenKeys, [key]);
  assert.equal((await online.getKeeperSettings()).value.tone, "encouraging");
  assert.equal((await saveKeeperSettings({ tone: "strict", quietHours: { enabled: true, startHour: 9, endHour: 9 } }, online, storage, randomUUID())).ok, false);
});
