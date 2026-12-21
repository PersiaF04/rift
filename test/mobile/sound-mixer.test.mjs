import { test } from "node:test";
import assert from "node:assert/strict";

import { signatureCues, soundCatalog } from "../../apps/mobile/src/sound/catalog.ts";
import { renderWav } from "../../apps/mobile/src/sound/synth.ts";
import { createMixer, defaultMixLevels } from "../../apps/mobile/src/sound/mixer.ts";
import { createFeedback } from "../../apps/mobile/src/system-window/feedback.ts";

test("every signature moment and window cue has a licence record and valid gain", () => {
  for (const cue of signatureCues) assert.ok(soundCatalog[cue], `missing ${cue}`);
  for (const [cue, spec] of Object.entries(soundCatalog)) {
    assert.equal(spec.cue, cue);
    assert.ok(spec.gain > 0 && spec.gain <= 1, `${cue} gain`);
    assert.ok(spec.licence.author.trim() && spec.licence.spdx.trim() && spec.licence.source.trim(), `${cue} licence`);
    assert.ok(spec.tones.length > 0, `${cue} tones`);
  }
});

test("every meaningful sound has a caption, and every signature moment is meaningful", () => {
  for (const cue of signatureCues) assert.equal(soundCatalog[cue].meaningful, true, cue);
  for (const spec of Object.values(soundCatalog)) {
    if (spec.meaningful) assert.ok(spec.caption.trim().length > 0, spec.cue);
  }
});

test("original synth renders a valid non-silent 16-bit PCM WAV for every cue", () => {
  const tag = (buf, i) => String.fromCharCode(...buf.slice(i, i + 4));
  for (const spec of Object.values(soundCatalog)) {
    const wav = renderWav(spec, 8000);
    assert.equal(tag(wav, 0), "RIFF", spec.cue);
    assert.equal(tag(wav, 8), "WAVE", spec.cue);
    assert.equal(tag(wav, 36), "data", spec.cue);
    assert.ok(wav.slice(44).some((b) => b !== 0), `${spec.cue} is silent`);
  }
});

test("mix levels scale output gain, clamp to 0..1, and keep UI quieter than signature", () => {
  assert.ok(defaultMixLevels.ui < defaultMixLevels.signature);
  const played = [];
  const mixer = createMixer({ output: { play: (cue, gain) => played.push([cue, gain]) } });
  mixer.play("rank.up");
  mixer.play("window.enter");
  assert.ok(Math.abs(played[0][1] - 0.95) < 1e-6);
  assert.ok(Math.abs(played[1][1] - 0.6 * 0.45) < 1e-6);
  assert.deepEqual(mixer.setLevels({ master: 2, signature: 0.5, ui: -1 }), { master: 1, signature: 0.5, ui: 0 });
  assert.equal(mixer.play("window.enter").played, false);
  assert.ok(Math.abs(mixer.play("rift.open").gain - 0.4) < 1e-6);
});

test("mute respects system and player state while still emitting captions for meaningful sounds", () => {
  let systemMuted = true;
  const played = [], captions = [];
  const mixer = createMixer({
    output: { play: (cue, gain) => played.push([cue, gain]) },
    system: { isMuted: () => systemMuted },
    onCaption: (c) => captions.push(c),
  });
  assert.equal(mixer.isMuted(), true);
  assert.equal(mixer.play("proof.seal").played, false);
  systemMuted = false;
  mixer.setMuted(true);
  assert.equal(mixer.play("rank.up").played, false);
  assert.deepEqual(played, []);
  assert.deepEqual(captions, [{ cue: "proof.seal", text: "Proof sealed" }, { cue: "rank.up", text: "Rank up" }]);
});

test("mixer plugs directly into system-window feedback as a SoundPort", () => {
  const played = [];
  createFeedback({ sound: createMixer({ output: { play: (cue, gain) => played.push([cue, gain]) } }) }).onPhase("enter");
  assert.equal(played[0][0], "window.enter");
});
