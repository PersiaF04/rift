import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { detectTimezone, rankAvatarSpec, ranks, validateHandle, validateTimezone } from "../../apps/mobile/src/profile/profile.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test("handle validation trims, lowercases, and rejects invalid handles inline", () => {
  assert.deepEqual(validateHandle("  Persia_04 "), { ok: true, value: "persia_04" });
  assert.equal(validateHandle("   ").ok, false);
  assert.equal(validateHandle("ab").ok, false);
  assert.equal(validateHandle("a".repeat(21)).ok, false);
  assert.equal(validateHandle("9hero").ok, false);
  assert.equal(validateHandle("bad name").ok, false);
});

test("timezone detection and validation accept IANA zones and reject invalid values", () => {
  assert.equal(validateTimezone(detectTimezone()).ok, true);
  assert.deepEqual(validateTimezone(" Europe/London "), { ok: true, value: "Europe/London" });
  assert.equal(validateTimezone("Mars/Olympus").ok, false);
});

test("rank avatar renders every rank E–S with WCAG AA contrast in light and dark", () => {
  for (const scheme of ["light", "dark"]) {
    const specs = ranks.map((r) => rankAvatarSpec(r, scheme));
    assert.deepEqual(specs.map((s) => s.pips), [1, 2, 3, 4, 5, 6]);
    for (const s of specs) {
      assert.match(s.label, new RegExp(`Rank ${s.rank} avatar`));
      assert.ok(contrast(s.fg, s.bg) >= 4.5, `${scheme} ${s.rank} contrast`);
    }
  }
  assert.notEqual(rankAvatarSpec("E", "light").bg, rankAvatarSpec("E", "dark").bg);
});

test("replay provider loads profile scenarios and saves idempotently while keeping server rank", async () => {
  const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });
  const key = createKeyFactory(() => "11111111-1111-4111-8111-111111111111")();
  assert.deepEqual(await replay("empty").getProfile(), { ok: true, value: null });
  assert.equal((await replay("offline").getProfile()).ok, false);
  const p = replay("normal");
  const first = await p.saveProfile({ handle: "rift_runner", timezone: "UTC", energyPattern: "evening" }, key);
  const retry = await p.saveProfile({ handle: "other", timezone: "UTC", energyPattern: "night" }, key);
  assert.deepEqual(first, retry);
  assert.deepEqual(first.value, { handle: "rift_runner", rank: "E", timezone: "UTC", energyPattern: "evening" });
});

test("ProfileSetup loader reaches ready, empty, offline and error states", async () => {
  const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });
  assert.deepEqual((await loadScreen("ProfileSetup", replay("normal"))).data.lines, ["@persia", "Europe/London", "morning"]);
  for (const s of ["empty", "offline", "error"]) assert.equal((await loadScreen("ProfileSetup", replay(s))).kind, s);
});
