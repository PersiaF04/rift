import { test } from "node:test";
import assert from "node:assert/strict";

import { createMemoryBoardStorage, formatBoardAge, keyValueBoardStorage, loadBoardWithCache, parseCachedBoard, savedBoardStatus } from "../../apps/mobile/src/quests/boardCache.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });

test("last loaded board persists across restarts and serves offline with saved-on-phone status and age", async () => {
  const disk = new Map();
  const kv = { getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => void disk.set(k, v) };
  const online = await loadScreen("Home", replay("normal"), undefined, undefined, keyValueBoardStorage(kv));
  assert.equal(online.kind, "ready");
  assert.equal(online.data.cached, undefined);
  const offline = await loadScreen("Home", replay("offline"), undefined, undefined, keyValueBoardStorage(kv));
  assert.equal(offline.kind, "ready");
  assert.equal(offline.data.cached, true);
  assert.equal(offline.data.rifts[0].id, online.data.rifts[0].id);
  assert.match(savedBoardStatus(offline.data.savedAt, Date.parse(offline.data.savedAt) + 5 * 60_000), /^Saved on this phone · 5 minutes ago$/);
});

test("with no saved board, offline S10 shows the offline state", async () => {
  assert.deepEqual(await loadScreen("Home", replay("offline"), undefined, undefined, createMemoryBoardStorage()), { kind: "offline" });
});

test("the top Rift of a cached board opens while offline", async () => {
  const storage = createMemoryBoardStorage();
  const online = await loadScreen("Home", replay("normal"), undefined, undefined, storage);
  const topId = online.data.rifts[0].id;
  const byId = await loadScreen("RiftWindow", replay("offline"), undefined, { riftId: topId }, storage);
  assert.deepEqual([byId.kind, byId.data.riftId, byId.data.lines[0]], ["ready", topId, online.data.rifts[0].title]);
  const top = await loadScreen("RiftWindow", replay("offline"), undefined, undefined, storage);
  assert.deepEqual([top.kind, top.data.riftId], ["ready", topId]);
});

test("corrupt or unreadable caches are ignored and never crash", async () => {
  const bad = ["{broken", "null", "[]", JSON.stringify({ board: { rifts: [], asOf: "2026-01-01" }, savedAt: "bad" }),
    JSON.stringify({ board: { rifts: [{ id: 123 }], asOf: "2026-01-01" }, savedAt: "2026-01-01T00:00:00Z" })];
  for (const raw of bad) {
    assert.equal(parseCachedBoard(raw), null);
    const s = createMemoryBoardStorage();
    await s.set(raw);
    assert.deepEqual(await loadScreen("Home", replay("offline"), undefined, undefined, s), { kind: "offline" });
  }
  const failing = { get: async () => { throw new Error("disk"); }, set: async () => { throw new Error("disk"); } };
  assert.equal((await loadBoardWithCache(replay("normal"), failing)).ok, true);
  assert.deepEqual(await loadScreen("Home", replay("offline"), undefined, undefined, failing), { kind: "offline" });
});

test("formatBoardAge formats just now, minutes, hours and days", () => {
  const base = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(formatBoardAge("2026-12-23T00:00:00Z", base + 15_000), "just now");
  assert.equal(formatBoardAge("2026-12-23T00:00:00Z", base + 60_000), "1 minute ago");
  assert.equal(formatBoardAge("2026-12-23T00:00:00Z", base + 2 * 3_600_000), "2 hours ago");
  assert.equal(formatBoardAge("2026-12-23T00:00:00Z", base + 3 * 86_400_000), "3 days ago");
});
