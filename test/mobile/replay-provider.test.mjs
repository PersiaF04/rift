import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { selectProvider } from "../../apps/mobile/src/providers/select.ts";
import { houseChatNote } from "../../apps/mobile/src/screens/houseChatNote.ts";

const instant = () => Promise.resolve();
const replay = (scenario) => createReplayProvider({ scenario, sleep: instant });

test("replay serves the recorded board and status with no backend", async () => {
  const board = await replay().getQuestBoard();
  assert.ok(board.ok && board.value.rifts.length > 0);
  const status = await replay().getStatus();
  assert.ok(status.ok && status.value.rank === "E");
});

test("a retried proof with the same key returns the first receipt, a new key a new one", async () => {
  const provider = replay();
  const proof = { riftId: "rift-desk", kind: "camera" };
  const key = randomUUID();
  const first = await provider.submitProof(proof, key);
  const retry = await provider.submitProof(proof, key);
  assert.deepEqual(retry, first);
  const other = await provider.submitProof(proof, randomUUID());
  assert.notEqual(other.value.proofId, first.value.proofId);
});

test("scenarios reach the empty, error and offline states", async () => {
  const empty = await replay("empty").getQuestBoard();
  assert.deepEqual(empty.ok && empty.value.rifts, []);
  assert.deepEqual(await replay("error").getQuestBoard(), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(await replay("offline").getStatus(), { ok: false, error: { kind: "offline" } });
});

test("an unknown Rift is not_found", async () => {
  assert.deepEqual(await replay().getRift("nope"), { ok: false, error: { kind: "not_found" } });
});

test("RIFT_PROVIDERS defaults to http, keeps replay behind a flag, and rejects unknown values", () => {
  assert.equal(typeof selectProvider(undefined, undefined, { apiUrl: "https://api.staging.rift.example" }).getQuestBoard, "function");
  assert.throws(() => selectProvider(undefined, undefined), /EXPO_PUBLIC_API_URL/);
  assert.equal(typeof selectProvider("replay", "slow").getQuestBoard, "function");
  assert.throws(() => selectProvider("bogus", undefined), /available: http, replay/);
  assert.throws(() => selectProvider("replay", "chaos"), /RIFT_REPLAY_SCENARIO/);
});

test("the house-chat opt-in starts off, persists, and a retried tap applies once", async () => {
  const provider = replay();
  assert.equal((await provider.getHousehold()).value.chatOptIn, false);
  const key = randomUUID();
  assert.equal((await provider.setChatOptIn(true, key)).value.chatOptIn, true);
  await provider.setChatOptIn(false, randomUUID());
  assert.equal((await provider.setChatOptIn(true, key)).value.chatOptIn, true);
  assert.equal((await provider.getHousehold()).value.chatOptIn, false);
  assert.equal((await replay("empty").getHousehold()).value, null);
});

test("linking and unlinking a test chat updates household state and HouseholdScreen copy", async () => {
  const provider = replay();
  assert.match(houseChatNote({ on: true, failed: false, chatLink: null }), /once your house chat is linked/);
  const linked = await provider.linkHouseChat({ channel: "telegram", chatId: " tg-test " }, randomUUID());
  assert.deepEqual(linked.value.chatLink, { channel: "telegram", chatId: "tg-test", isTestChat: true });
  assert.equal(linked.value.chatOptIn, false);
  await provider.setChatOptIn(true, randomUUID());
  assert.match(houseChatNote({ on: true, failed: false, chatLink: linked.value.chatLink }), /linked Telegram test chat\. Never proof photos/);
  assert.equal((await provider.linkHouseChat({ channel: "whatsapp", chatId: "wa-1" }, randomUUID())).value.chatOptIn, false);
  const unlinked = await provider.unlinkHouseChat(randomUUID());
  assert.equal(unlinked.value.chatLink, null);
  assert.equal(unlinked.value.chatOptIn, false);
});

test("getRift honours the offline and error scenarios before looking the Rift up", async () => {
  assert.deepEqual(await replay("offline").getRift("no-such-rift"), { ok: false, error: { kind: "offline" } });
  assert.deepEqual(await replay("error").getRift("rift-desk"), { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual(await replay().getRift("no-such-rift"), { ok: false, error: { kind: "not_found" } });
});

test("a retried appeal with the same key returns the first receipt", async () => {
  const provider = replay("rejected");
  const key = randomUUID();
  const first = await provider.appeal("proof-replay", key);
  assert.deepEqual(await provider.appeal("proof-replay", key), first);
  const verdict = (await provider.getVerdict("proof-replay")).value;
  assert.equal(verdict.status, "rejected");
  assert.equal(verdict.appealId, first.value.appealId, "reopening Result shows the open appeal");
  assert.equal((await provider.appeal("proof-replay", randomUUID())).value.appealId, first.value.appealId);
  const appeals = (await provider.getAppeals()).value;
  assert.equal(appeals[0].appealId, first.value.appealId);
  assert.equal(appeals[0].status, "open");
  assert.deepEqual((await replay("empty").getAppeals()).value, []);
  assert.deepEqual(await replay("offline").getAppeals(), { ok: false, error: { kind: "offline" } });
});
test("claimSlot and swaps: conflicts, pending requests, recipient acceptance and idempotency", async () => {
  const provider = replay(), cKey = randomUUID(), sKey = randomUUID(), rKey = randomUUID();
  const conflict = await provider.claimSlot(2, randomUUID());
  assert.ok(conflict.ok && conflict.value.status === "conflict" && conflict.value.first.name === "Sam");
  const claimed = await provider.claimSlot(0, cKey);
  assert.ok(claimed.ok && claimed.value.status === "claimed");
  assert.deepEqual(await provider.claimSlot(0, cKey), claimed);
  assert.deepEqual([(await replay("offline").claimSlot(0, randomUUID())).error.kind, (await replay("empty").claimSlot(0, randomUUID())).error.kind, (await provider.claimSlot(9, randomUUID())).error.kind], ["offline", "not_found", "invalid"]);
  const req = await provider.requestSwap(4, "m-ali", sKey);
  assert.ok(req.ok && !req.value.claims.some((c) => c.day === 4) && req.value.swaps.some((s) => s.day === 4 && s.toMemberId === "m-ali" && s.status === "pending"));
  assert.deepEqual(await provider.requestSwap(4, "m-ali", sKey), req);
  assert.deepEqual([(await provider.requestSwap(0, "m-persia", randomUUID())).error.kind, (await provider.requestSwap(2, "m-ali", randomUUID())).error.kind], ["invalid", "invalid"]);
  assert.ok((await replay().respondSwap("swap-tue", false, randomUUID())).value.claims.every((c) => c.day !== 1));
  const accepted = await provider.respondSwap("swap-tue", true, rKey);
  assert.ok(accepted.ok && accepted.value.claims.some((c) => c.day === 1 && c.memberId === "m-persia"));
  assert.deepEqual(await provider.respondSwap("swap-tue", true, rKey), accepted);
  assert.equal((await provider.respondSwap("swap-tue", true, randomUUID())).error.kind, "invalid");
});

test("linked services connect and disconnect persist, replay by key, and reject unknown ids", async () => {
  const provider = replay();
  const key = randomUUID();
  const disc = await provider.disconnectService("github", key);
  assert.equal(disc.value.status, "disconnected");
  assert.deepEqual(await provider.disconnectService("github", key), disc);
  assert.equal((await provider.connectService("github", randomUUID())).value.status, "connected");
  assert.deepEqual(await provider.connectService("nope", randomUUID()), { ok: false, error: { kind: "not_found" } });
});
