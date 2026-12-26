import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { detectTimezone, energyOptionSpec, energyPattern, energyPatterns, rankAvatarSpec, ranks, saveFailureNote, showsProfileForm, validateHandle, validateTimezone } from "../../apps/mobile/src/profile/profile.ts";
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
  const ready = await loadScreen("ProfileSetup", replay("normal"));
  assert.deepEqual(ready.data.lines, ["@persia", "Europe/London", "morning"]);
  assert.equal(showsProfileForm(ready), true);
  const empty = await loadScreen("ProfileSetup", replay("empty"));
  assert.equal(empty.kind, "empty");
  assert.equal(showsProfileForm(empty), true);
  for (const s of ["offline", "error"]) {
    const state = await loadScreen("ProfileSetup", replay(s));
    assert.equal(state.kind, s);
    assert.equal(showsProfileForm(state), false);
  }
  assert.equal(showsProfileForm({ kind: "loading" }), false);
});

test("empty ProfileSetup state allows creating and saving a first profile", async () => {
  const replay = createReplayProvider({ scenario: "empty", sleep: async () => {} });
  const state = await loadScreen("ProfileSetup", replay);
  assert.equal(showsProfileForm(state), true);
  const handle = validateHandle("first_player");
  const tz = validateTimezone(detectTimezone());
  assert.equal(handle.ok && tz.ok, true);
  const key = createKeyFactory(() => "22222222-2222-4222-8222-222222222222")();
  const saved = await replay.saveProfile({ handle: handle.value, timezone: tz.value, energyPattern: "evening" }, key);
  assert.equal(saved.ok, true);
  assert.equal(saved.value.handle, "first_player");
  assert.equal(saved.value.rank, "E");
  const reopened = await loadScreen("ProfileSetup", replay);
  assert.equal(reopened.kind, "ready");
  assert.deepEqual(reopened.data.lines, ["@first_player", tz.value, "evening"]);
});

test("the picked energy pattern is marked by edge and marker, never the primary button's fill, and never shifts", () => {
  for (const scheme of ["light", "dark"]) {
    const [on, off] = [energyOptionSpec(true, scheme), energyOptionSpec(false, scheme)];
    assert.equal(on.box.backgroundColor, off.box.backgroundColor);
    assert.notEqual(on.box.backgroundColor, on.box.borderColor);
    assert.ok(on.box.borderWidth > off.box.borderWidth);
    assert.equal(on.box.borderWidth + on.box.padding, off.box.borderWidth + off.box.padding);
    assert.equal(on.marker.backgroundColor, on.box.borderColor);
    assert.equal(off.marker.backgroundColor, "transparent");
  }
});

test("ProfileSetupScreen frames the form in one System panel with Save profile as the only button", () => {
  const src = readFileSync("apps/mobile/src/screens/ProfileSetupScreen.tsx", "utf8");
  assert.match(src, /<SystemPanel kicker=\{t\('profile\.kicker'\)\}/);
  assert.equal(src.match(/<Button\b/g).length, 1);
  assert.doesNotMatch(src, /color\.action/);
});

test("ProfileSetup's energy picker is the shared ChoiceGroup radio group with hints, not a hand-rolled row", () => {
  const src = readFileSync("apps/mobile/src/screens/ProfileSetupScreen.tsx", "utf8");
  assert.equal(src.match(/<ChoiceGroup\b/g)?.length, 1);
  assert.match(src, /<ChoiceGroup label=\{t\('profile\.energy'\)\}[\s\S]*?hintFor=\{[\s\S]*?\/>/);
  assert.doesNotMatch(src, /accessibilityRole="radio/, "radio semantics live in ui/ChoiceGroup.tsx only");
  const group = readFileSync("apps/mobile/src/ui/ChoiceGroup.tsx", "utf8");
  assert.match(group, /const spec = choiceSpec\(on, scheme\)/, "hinted rows keep the no-shift picked style pinned above");
  for (const p of energyPatterns) assert.equal(energyPattern(p.id), p, "every option gets its own label and hint");
});

test("saveFailureNote says a taken handle is taken and invites a retry for anything else", () => {
  assert.equal(saveFailureNote({ kind: "invalid", message: "another player has that handle", code: "handle_taken" }), "That handle is taken. Try another.");
  for (const error of [{ kind: "invalid", message: "x", code: "invalid_profile" }, { kind: "invalid", message: "handle_taken" }, { kind: "offline" }, { kind: "unavailable" }]) {
    assert.equal(saveFailureNote(error), "That didn't save. Try again.", JSON.stringify(error));
  }
});
