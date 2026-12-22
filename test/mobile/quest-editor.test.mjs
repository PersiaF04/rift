import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { MAX_TITLE, draftFor, proofKindsFor, validateQuest, withKind } from "../../apps/mobile/src/quests/editor.ts";
import { route, copyFor } from "../../apps/mobile/src/navigation/routes.ts";
import { matchVoiceCommand } from "../../apps/mobile/src/voice/commands.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const kinds = ["chore", "coding", "reading"];

test("titles are trimmed and bounded", () => {
  const d = draftFor("chore");
  assert.deepEqual(validateQuest({ ...d, title: "" }), { ok: false, errors: { title: "title_required" } });
  assert.equal(validateQuest({ ...d, title: "   " }).errors.title, "title_required");
  assert.equal(validateQuest({ ...d, title: "a".repeat(MAX_TITLE + 1) }).errors.title, "title_too_long");
  assert.equal(validateQuest({ ...d, title: "a".repeat(MAX_TITLE) }).ok, true);
  assert.equal(validateQuest({ ...d, title: "  Wipe  " }).value.title, "Wipe");
});

test("camera is never offered and a kind change drops a stale proof kind", () => {
  for (const k of kinds) assert.ok(!proofKindsFor(k).includes("camera"), k);
  const moved = withKind({ ...draftFor("reading"), proofKind: "recall" }, "chore");
  assert.equal(moved.proofKind, "housemate");
  assert.equal(validateQuest({ ...draftFor("chore"), title: "x", proofKind: "camera" }).errors.proofKind, "proof_kind_not_allowed");
  assert.equal(validateQuest({ ...draftFor("chore"), title: "x", proofKind: "recall" }).ok, false);
});

test("every kind's default draft saves through addQuest and a retried key returns the same Rift", async () => {
  const provider = createReplayProvider({ scenario: "normal", sleep: async () => {} });
  for (const k of kinds) {
    const v = validateQuest({ ...draftFor(k), title: `Mine ${k}` });
    assert.equal(v.ok, true);
    const key = randomUUID();
    const first = await provider.addQuest(v.value, key);
    assert.deepEqual(await provider.addQuest(v.value, key), first);
  }
});

test("S27 route has a Save quest primary, state copy and a voice command", () => {
  const r = route("QuestEditor");
  assert.equal(r.id, "S27");
  assert.equal(r.primary.label, "Save quest");
  assert.equal(r.primary.next, "Home");
  assert.ok(copyFor("QuestEditor").loading);
  assert.equal(matchVoiceCommand("QuestEditor", "save quest", 0.95).kind, "execute");
});
