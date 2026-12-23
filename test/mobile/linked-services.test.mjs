import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { afterConnect, afterDisconnect, previewServices, primaryServiceId, serviceView } from "../../apps/mobile/src/services/linked.ts";
import { createReplayLinkedServices, previewLinkedState, primaryTarget, serviceRowView, toLinkedState } from "../../apps/mobile/src/services/linkedServices.ts";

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

const instant = () => Promise.resolve();
const key = (n) => createKeyFactory(() => `00000000-0000-4000-8000-0000000000${n}`)();

test("auth_failed and revoked states render as alerts, protect past awards, and offer recovery", () => {
  const failed = serviceRowView({ id: "github", name: "GitHub", scope: "Public commits", status: "auth_failed" });
  const revoked = serviceRowView({ id: "github", name: "GitHub", scope: "Public commits", status: "revoked" });
  assert.deepEqual([failed.statusLabel, failed.isAlert, failed.actionLabel], ["Auth failed", true, "Retry"]);
  assert.deepEqual([revoked.statusLabel, revoked.isAlert, revoked.actionLabel], ["Access revoked", true, "Reconnect"]);
  assert.match(failed.note, /Past awards are safe/);
  assert.match(revoked.note, /Past awards are safe/);
});

test("primaryTarget prioritises broken links over disconnected ones, and returns null when all connected", () => {
  const broken = primaryTarget([
    { id: "reading", name: "Reading import", scope: "CSV", status: "disconnected" },
    { id: "github", name: "GitHub", scope: "Commits", status: "revoked" },
  ]);
  assert.deepEqual({ id: broken.id, label: broken.label }, { id: "github", label: "Reconnect" });
  assert.equal(primaryTarget([{ id: "github", name: "GitHub", scope: "Commits", status: "connected" }]), null);
});

test("replay port connects, disconnects idempotently, and reaches every designed state", async () => {
  const port = createReplayLinkedServices({ scenario: "normal", sleep: instant });
  const k1 = key("47");
  const off = await port.disconnect("github", k1);
  assert.equal(off.ok && off.value.status, "disconnected");
  assert.deepEqual(await port.disconnect("github", k1), off);
  const on = await port.connect("github", key("48"));
  assert.equal(on.ok && on.value.status, "connected");
  assert.equal(toLinkedState(await createReplayLinkedServices({ scenario: "empty", sleep: instant }).list()).kind, "empty");
  assert.equal(toLinkedState(await createReplayLinkedServices({ scenario: "error", sleep: instant }).list()).kind, "error");
  assert.equal(toLinkedState(await createReplayLinkedServices({ scenario: "offline", sleep: instant }).list()).kind, "offline");
  assert.equal(previewLinkedState("auth_failed").data[0].status, "auth_failed");
  assert.equal(previewLinkedState("revoked").data[0].status, "revoked");
});

test("LinkedServicesScreen lists services in one SystemPanel with alert badges in the danger colour", async () => {
  const { readFileSync } = await import("node:fs");
  const screen = readFileSync("apps/mobile/src/screens/LinkedServicesScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel kicker=\{t\('linked\.kicker'\)\}>/);
  assert.match(en, /'linked\.kicker':\s*'KEEPER \/\/ LINKS'/);
  assert.match(screen, /<ServiceRow key=\{s\.id\} service=\{s\} primary=\{s\.id === primaryId\}/);
  assert.match(screen, /const tone = v\.alert \? color\.danger : color\.textMuted;/);
  assert.doesNotMatch(screen, /<Text variant="title">/, "the nav header already names the screen");
  assert.doesNotMatch(screen, /S28 \/\//, "no internal screen codes in the UI");
});
