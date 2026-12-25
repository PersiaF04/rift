import { test } from "node:test";
import assert from "node:assert/strict";

import { createSfxController, SFX_CUES, SFX_MUTE_KEY } from "../../apps/mobile/src/sound/sfx.ts";

const makeStorage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => { data.set(k, v); } };
};

test("preload runs once, configures silent mode, and tolerates missing sound files", async () => {
  let loads = 0, configured = 0;
  const ctrl = createSfxController({
    configureAudio: async () => { configured++; },
    loadPlayer: (cue) => { loads++; return cue === "rank-up" ? null : { play() {}, seekTo() {} }; },
  });
  await ctrl.preload();
  await ctrl.preload();
  assert.equal(configured, 1);
  assert.equal(loads, SFX_CUES.length);
  ctrl.unlock();
  assert.equal(ctrl.play("rank-up"), false);
  assert.equal(ctrl.play("button-tap"), true);
});

test("no playback occurs before a user action; unlocks on gesture and fires light haptic", async () => {
  const played = []; let haptics = 0;
  const ctrl = createSfxController({
    loadPlayer: (cue) => ({ play: () => played.push(cue), seekTo() {} }),
    haptic: () => { haptics++; },
  });
  await ctrl.preload();
  assert.equal(ctrl.play("system-open"), false);
  assert.equal(ctrl.play("button-tap", { userGesture: true }), true);
  assert.equal(ctrl.play("rift-open"), true);
  assert.deepEqual(played, ["button-tap", "rift-open"]);
  assert.equal(haptics, 2);
});

test("mute suppresses playback, persists to storage, and restores on preload", async () => {
  const storage = makeStorage(), played = [];
  const ctrl = createSfxController({ loadPlayer: (cue) => ({ play: () => played.push(cue) }), storage });
  await ctrl.preload(); ctrl.unlock(); await ctrl.setMuted(true);
  assert.equal(storage.data.get(SFX_MUTE_KEY), "1");
  assert.equal(ctrl.play("proof-accepted"), false);
  const restored = createSfxController({ loadPlayer: (cue) => ({ play: () => played.push(cue) }), storage });
  await restored.preload(); restored.unlock();
  assert.equal(restored.isMuted(), true);
  assert.equal(restored.play("proof-accepted"), false);
  assert.deepEqual(played, []);
});

test("a second preload waits for the first, so a cue played after it is loaded and respects mute", async () => {
  let release; const played = [];
  const gate = new Promise((r) => { release = r; });
  const ctrl = createSfxController({
    configureAudio: () => gate, loadPlayer: (cue) => ({ play: () => played.push(cue) }), storage: makeStorage(),
  });
  void ctrl.preload();
  const cue = ctrl.preload().then(() => { ctrl.unlock(); return ctrl.play("system-open"); });
  assert.deepEqual(played, []);
  release();
  assert.equal(await cue, true);
  assert.deepEqual(played, ["system-open"]);
});

test("play restarts the cue from 0, survives a throwing haptic or player, and reports false for a missing cue", async () => {
  const seeks = [], played = [];
  const sfx = createSfxController({
    loadPlayer: (cue) => (cue === "rank-up" ? null
      : cue === "stat-up" ? { play() { throw new Error("decoder"); } }
      : { play: () => played.push(cue), seekTo: (s) => { seeks.push(s); } }),
    haptic: () => { throw new Error("no taptic engine"); },
  });
  await sfx.preload();
  assert.equal(sfx.play("button-tap", { userGesture: true }), true, "a throwing haptic never blocks the sound");
  assert.deepEqual([seeks, played], [[0], ["button-tap"]]);
  assert.equal(sfx.play("stat-up"), false, "a throwing player reports false instead of throwing");
  assert.equal(sfx.play("rank-up"), false, "a cue whose file failed to load reports false");
});
