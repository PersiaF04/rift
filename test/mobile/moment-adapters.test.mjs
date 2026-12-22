import { test } from "node:test";
import assert from "node:assert/strict";

import { createMomentHaptics, createMomentSound, momentSfxCue } from "../../apps/mobile/src/moments/adapters.ts";
import { createMomentFeedback } from "../../apps/mobile/src/moments/playback.ts";
import { proofSealSpec, rankUpSpec, riftOpeningSpec } from "../../apps/mobile/src/moments/specs.ts";
import { createSfxController, SFX_CUES } from "../../apps/mobile/src/sound/sfx.ts";

const specs = [false, true].flatMap((r) => [riftOpeningSpec("desk", r), proofSealSpec(40, r), rankUpSpec("E", "D", r)]);

test("every sound cue in every moment maps to a shipped original SFX file", () => {
  for (const spec of specs) for (const f of spec.frames) {
    if (f.sound) assert.ok(SFX_CUES.includes(momentSfxCue[f.sound]), `${spec.kind}:${f.id}`);
  }
});

test("moment sound plays through the SFX controller without its tap haptic and honours the player's mute", async () => {
  const played = []; let tapHaptics = 0;
  const sfx = createSfxController({ loadPlayer: (cue) => ({ play: () => played.push(cue) }), haptic: () => { tapHaptics++; } });
  await sfx.preload();
  sfx.unlock();
  const sound = createMomentSound(sfx);
  sound.play("seal.impact");
  sound.play("rank.reveal");
  assert.deepEqual(played, ["proof-accepted", "rank-up"]);
  assert.equal(tapHaptics, 0);
  await sfx.setMuted(true);
  sound.play("rift.crack");
  assert.deepEqual(played, ["proof-accepted", "rank-up"]);
});

test("moment sound never throws when playback fails", () => {
  const sound = createMomentSound({ play: () => { throw new Error("audio session lost"); } });
  assert.doesNotThrow(() => sound.play("rift.anchor"));
});

test("haptic patterns map to impact styles and the success notification", () => {
  const calls = [];
  const haptics = createMomentHaptics({ impact: (s) => { calls.push(["impact", s]); }, success: () => { calls.push(["success"]); } });
  for (const p of ["light", "medium", "heavy", "success"]) haptics.trigger(p);
  assert.deepEqual(calls, [["impact", "light"], ["impact", "medium"], ["impact", "heavy"], ["success"]]);
});

test("haptics are a no-op without a driver and swallow sync and async driver failures", async () => {
  assert.doesNotThrow(() => createMomentHaptics(null).trigger("heavy"));
  const failing = createMomentHaptics({ impact: () => { throw new Error("no motor"); }, success: () => Promise.reject(new Error("denied")) });
  assert.doesNotThrow(() => failing.trigger("light"));
  assert.doesNotThrow(() => failing.trigger("success"));
  await new Promise((r) => setImmediate(r));
});

test("a full proof seal drives adapters frame by frame; system mute silences sound but keeps haptics", () => {
  const played = [], felt = [];
  const sound = createMomentSound({ play: (c) => { played.push(c); return true; } });
  const haptics = createMomentHaptics({ impact: (s) => { felt.push(s); }, success: () => { felt.push("success"); } });
  const seal = proofSealSpec(40, false);
  for (const f of seal.frames) createMomentFeedback({ sound, haptics }).onFrame(f);
  assert.ok(played.length > 0 && felt.length > 0);
  played.length = 0; felt.length = 0;
  for (const f of seal.frames) createMomentFeedback({ sound, haptics, systemMuted: true }).onFrame(f);
  assert.deepEqual(played, []);
  assert.ok(felt.length > 0);
});
