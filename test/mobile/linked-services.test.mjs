import { test } from "node:test";
import assert from "node:assert/strict";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { copyFor, route } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLinkedServices, previewLinkedState, primaryTarget, serviceRowView, toLinkedState } from "../../apps/mobile/src/services/linkedServices.ts";

const instant = () => Promise.resolve();
const key = (n) => createKeyFactory(() => `00000000-0000-4000-8000-0000000000${n}`)();

test("S28 route matches screens.md copy and Connect primary action", () => {
  assert.equal(route("LinkedServices").id, "S28");
  assert.equal(route("LinkedServices").primary.label, "Connect");
  const copy = copyFor("LinkedServices");
  assert.deepEqual([copy.empty.title, copy.loading, copy.error.title, copy.error.action], ["None linked", "Connecting", "Auth failed", "Retry"]);
});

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
