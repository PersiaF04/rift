import { test } from "node:test";
import assert from "node:assert/strict";
import { afterConnect, afterDisconnect, previewServices, primaryServiceId, serviceView } from "../../apps/mobile/src/services/linked.ts";

const gh = { id: "github", name: "GitHub", status: "disconnected" };

test("service statuses map to plain badges, notes and actions", () => {
  assert.deepEqual(serviceView(gh), { badge: "Not linked", note: "Connect to verify quests from this service.", action: "Connect", intent: "connect" });
  assert.equal(serviceView({ ...gh, status: "connecting" }).busy, true);
  const on = serviceView({ ...gh, status: "connected", handle: "persia" });
  assert.deepEqual([on.badge, on.action], ["Connected", "Disconnect"]);
  assert.match(on.note, /persia.*Past XP stays/);
});

test("auth failed and revoked are designed alert states with retry and reconnect", () => {
  const failed = serviceView({ ...gh, status: "auth_failed" });
  const revoked = serviceView({ ...gh, status: "revoked" });
  assert.deepEqual([failed.badge, failed.alert, failed.action], ["Auth failed", true, "Retry"]);
  assert.deepEqual([revoked.badge, revoked.alert, revoked.action], ["Access revoked", true, "Reconnect"]);
  assert.match(revoked.note, /Past XP is safe/);
});

test("connect and disconnect handle success, offline and outage errors", () => {
  const ok = afterConnect(gh, { ok: true, value: { ...gh, status: "connected", handle: "persia" } });
  assert.equal(ok.status, "connected");
  assert.match(afterConnect(gh, { ok: false, error: { kind: "offline" } }).note, /offline/);
  assert.equal(afterConnect(gh, { ok: false, error: { kind: "unavailable" } }).status, "auth_failed");
  const err = afterDisconnect(ok, { ok: false, error: { kind: "unavailable" } });
  assert.deepEqual([err.status, /Couldn't disconnect/.test(err.note)], ["connected", true]);
});

test("only the first service needing connection takes the primary button, and previews work", () => {
  const list = [{ ...gh, status: "connected" }, { id: "b", name: "B", status: "revoked" }, { id: "c", name: "C", status: "auth_failed" }];
  assert.equal(primaryServiceId(list), "b");
  assert.equal(primaryServiceId([{ ...gh, status: "connected" }]), undefined);
  assert.deepEqual(["revoked", "auth_failed", "other"].map((p) => previewServices([gh], p)[0].status), ["revoked", "auth_failed", "disconnected"]);
});
