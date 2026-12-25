import { test } from "node:test";
import assert from "node:assert/strict";

import { destination, linking, opener, parseScale, pathFor, resolveLinkPath, withRift } from "../../apps/mobile/src/navigation/linking.ts";
import { routes } from "../../apps/mobile/src/navigation/routes.ts";

test("every screen has a unique kebab-case deep link", () => {
  assert.equal(pathFor("CameraPriming"), "camera-priming");
  assert.equal(pathFor("Welcome"), "welcome");
  const paths = Object.values(linking.config.screens).map((s) => s.path);
  assert.equal(paths.length, routes.length);
  assert.equal(new Set(paths).size, paths.length);
});

test("onboarding walks welcome pages and camera priming into the tutorial Rift", () => {
  assert.deepEqual(destination("Welcome", { page: 1 }), { name: "Welcome", params: { page: 2 } });
  assert.deepEqual(destination("Welcome", { page: 2 }), { name: "CameraPriming", params: undefined });
  assert.deepEqual(destination("CameraPriming", undefined), { name: "Tutorial", params: undefined });
});

test("the first playable loop runs from Lens to Home and back to a Rift", () => {
  const seen = [];
  let at = "Lens";
  while (!seen.includes(at)) {
    seen.push(at);
    at = destination(at, undefined).name;
  }
  assert.deepEqual(seen, ["Lens", "RiftWindow", "ActiveRift", "ProofCapture", "Judging", "Result", "RankUp", "Home"]);
  assert.equal(at, "RiftWindow");
});

test("Status links into Rank Trial (S11 → S12)", () => {
  assert.deepEqual(destination("Status", undefined), { name: "RankTrial", params: undefined });
});

test("a /welcome?page=2 link parses page as a number so onboarding resumes there", () => {
  const page = linking.config.screens.Welcome.parse.page("2");
  assert.equal(page, 2);
  assert.deepEqual(destination("Welcome", { page }), { name: "CameraPriming", params: undefined });
});

test("resolveLinkPath routes shorthand notification paths to their exact screens", () => {
  assert.deepEqual(resolveLinkPath("/rift/rift-desk"), { routes: [{ name: "RiftWindow", params: { riftId: "rift-desk" } }] });
  assert.deepEqual(resolveLinkPath("/rift/rift-desk?state=offline"), { routes: [{ name: "RiftWindow", params: { riftId: "rift-desk", state: "offline" } }] });
  assert.deepEqual(resolveLinkPath("/proof/proof-replay"), { routes: [{ name: "Result", params: { proofId: "proof-replay" } }] });
  assert.deepEqual(resolveLinkPath("/ledger/2026-W49"), { routes: [{ name: "Ledger", params: { ledgerId: "2026-W49" } }] });
  assert.equal(resolveLinkPath("/welcome?page=2"), undefined);
});

test("parseScale clamps Dynamic Type preview scale to 1..3 and rejects bad input", () => {
  assert.equal(parseScale("2.5"), 2.5);
  assert.equal(parseScale("5"), 3);
  assert.equal(parseScale("0.5"), 1);
  assert.equal(parseScale("0"), undefined);
  assert.equal(parseScale("bad"), undefined);
  assert.equal(parseScale(undefined), undefined);
});

test("opener opens every route by name on the same navigation object", () => {
  const opened = [];
  const nav = { push: (name, params) => opened.push([name, params]), replace: (name) => opened.push([name]) };
  for (const r of routes) opener(nav).push(r.name, { page: 1 });
  opener(nav).replace("Home");
  assert.equal(opener(nav), nav);
  assert.deepEqual(opened.map(([n]) => n), [...routes.map((r) => r.name), "Home"]);
  assert.deepEqual(opened[0][1], { page: 1 });
});

test("withRift carries a loaded Rift into the primary action's params, and leaves the rest alone", () => {
  const next = { name: "ProofCapture", params: { noCamera: true } };
  assert.deepEqual(withRift(next, "rift-desk"), { name: "ProofCapture", params: { noCamera: true, riftId: "rift-desk" } });
  assert.deepEqual(withRift({ name: "RiftWindow", params: undefined }, "rift-desk"), { name: "RiftWindow", params: { riftId: "rift-desk" } });
  assert.equal(withRift(next, undefined), next);
  assert.equal(withRift(undefined, "rift-desk"), undefined);
  assert.deepEqual(next.params, { noCamera: true }, "the route table's params are not mutated");
});
