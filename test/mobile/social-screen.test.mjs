import { test } from "node:test";
import assert from "node:assert/strict";

import { copyFor, route } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario = "normal") => createReplayProvider({ scenario, sleep: async () => {} });

test("S20 route defines one primary action and designed empty, loading, error and offline copy", () => {
  const r = route("Friends");
  assert.equal(r.id, "S20");
  assert.equal(r.primary.label, "Challenge to a duel");
  const copy = copyFor("Friends");
  assert.equal(copy.empty.title, "Invite friends");
  assert.equal(copy.empty.action, "Invite friends");
  assert.match(copy.loading, /friends/i);
  assert.match(copy.offline.body, /back online/i);
});

test("S20 loader covers ready, empty, error and offline states", async () => {
  const ready = await loadScreen("Friends", replay("normal"));
  assert.equal(ready.kind, "ready");
  assert.equal(ready.data.lines[0], "#1 Sam, 160 XP");
  assert.ok(ready.data.lines.some((l) => l.includes("Persia (you)")));
  assert.ok(ready.data.lines.some((l) => l.startsWith("Active duel with Ali")));
  assert.deepEqual(await loadScreen("Friends", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("Friends", replay("offline")), { kind: "offline" });
  assert.deepEqual(await loadScreen("Friends", replay("error")), { kind: "error", retryable: true });
});
