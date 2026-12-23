import { test } from "node:test";
import assert from "node:assert/strict";

import { CONFIRM_PRIMARY, primaryRoutes, voicePhrasesFor } from "../../apps/mobile/src/voice/commands.ts";
import { confirmed, routeVoice } from "../../apps/mobile/src/voice/route.ts";

const heard = (transcript, confidence = 0.95) => ({ kind: "heard", transcript, confidence });

test("confidence under 0.7 is noisy and never acts", () => {
  for (const r of primaryRoutes()) {
    const d = routeVoice(r, heard(voicePhrasesFor(r)[0], 0.69));
    assert.equal(d.kind, "noisy", r);
  }
  assert.equal(routeVoice("Home", { kind: "noisy", confidence: 0.2 }).kind, "noisy");
});

test("0.7 to 0.85 asks to confirm; clear audio executes a reversible action", () => {
  assert.equal(routeVoice("Home", heard("open rift", 0.75)).kind, "confirm");
  assert.equal(routeVoice("Home", heard("open rift", 0.9)).kind, "execute");
  assert.equal(routeVoice("Home", heard("help", 0.75)).kind, "execute");
});

test("CONFIRM_PRIMARY routes and appeal always ask, even at full confidence", () => {
  for (const r of CONFIRM_PRIMARY) {
    assert.equal(routeVoice(r, heard(voicePhrasesFor(r)[0], 1)).kind, "confirm", r);
  }
  const d = routeVoice("Result", heard("appeal", 1));
  assert.equal(d.kind, "confirm");
  assert.equal(d.command.kind, "appeal");
});

test("every primary route is reachable by voice and by its trigger phrases", () => {
  for (const r of primaryRoutes()) {
    for (const phrase of voicePhrasesFor(r)) {
      const d = routeVoice(r, heard(phrase, 0.9));
      assert.ok(["execute", "confirm"].includes(d.kind), `${r}: "${phrase}"`);
      assert.equal(d.command.kind, "primary");
    }
  }
  assert.equal(routeVoice("RiftWindow", heard("take this rift")).command.kind, "primary");
  assert.equal(routeVoice("Home", heard("stop listening")).command.kind, "stop");
});

test("unknown speech and non-heard outcomes get a designed reply", () => {
  assert.equal(routeVoice("Home", heard("banana")).kind, "unknown");
  assert.equal(routeVoice("Home", { kind: "timeout" }).kind, "retry");
  assert.equal(routeVoice("Home", { kind: "offline" }).reason, "offline");
  assert.equal(routeVoice("Home", { kind: "interrupted" }).reason, "interrupted");
});

test("only a clear yes confirms; no, unclear, noisy and timeout decline", () => {
  assert.equal(confirmed(heard("yes")), true);
  assert.equal(confirmed(heard("yes", 0.75)), false);
  assert.equal(confirmed(heard("no")), false);
  assert.equal(confirmed(heard("maybe")), false);
  assert.equal(confirmed({ kind: "noisy", confidence: 0.3 }), false);
  assert.equal(confirmed({ kind: "timeout" }), false);
});

test("trigger-only phrases resolve to the same commands, and stop or repeat never ask to confirm", () => {
  assert.deepEqual(routeVoice("Result", heard("whats the verdict", 0.75)), { kind: "execute", command: { kind: "repeat" } });
  const pause = routeVoice("Home", heard("pause voice", 0.75));
  assert.equal(pause.kind, "execute");
  assert.equal(pause.command.kind, "stop");
  const appeal = routeVoice("Result", heard("appeal", 0.95));
  assert.equal(appeal.kind, "confirm");
  assert.equal(appeal.command.kind, "appeal");
  assert.match(appeal.prompt, /Did you say Appeal\?/);
  assert.equal(routeVoice("Result", heard("appeal and read result", 0.95)).kind, "unknown");
});
