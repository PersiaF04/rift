import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import { redact } from "../../apps/mobile/src/lens/redact.ts";
import { sealProof, submitProof } from "../../apps/mobile/src/lens/proof.ts";
import { destination, initialParams } from "../../apps/mobile/src/navigation/linking.ts";
import { initialRoute } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { recordings } from "../../apps/mobile/src/providers/replay/recordings.ts";
import { afterSend, appealView, initialAppeal, resultProofId } from "../../apps/mobile/src/result/verdict.ts";
import { loadScreen, readTutorialRift } from "../../apps/mobile/src/screens/load.ts";

const instant = async () => {};
const makeIdempotencyKey = createKeyFactory(randomUUID);

test("Player persona: walks onboarding into the tutorial Rift (even offline) and lands on Home", async () => {
  const path = [];
  let cur = { name: initialRoute, params: initialParams };
  while (cur && cur.name !== "Home") {
    path.push(`${cur.name}${cur.params?.page ? `:${cur.params.page}` : ""}`);
    cur = destination(cur.name, cur.params);
  }
  path.push(cur?.name);
  assert.deepEqual(path, ["Welcome:1", "Welcome:2", "CameraPriming", "Tutorial", "Home"]);

  const offline = createReplayProvider({ scenario: "offline", sleep: instant });
  const tut = await readTutorialRift(offline, createReplayProvider({ sleep: instant }));
  assert.equal(tut.ok, true);
  assert.match(tut.value.lines.join(" "), /Clear the desk.*Nothing is awarded until the server checks/);

  const home = await loadScreen("Home", createReplayProvider({ sleep: instant }), createReplayLens());
  assert.equal(home.kind, "ready");
  assert.ok(home.data.lines.some((l) => /Clear the desk.*sample/.test(l)));
});

test("Player persona: Lens redaction, before/after proof, idempotent submit, verdict and one-tap appeal", async () => {
  const provider = createReplayProvider({ sleep: instant });
  const lens = createReplayLens();
  const lensState = await loadScreen("Lens", provider, lens);
  assert.equal(lensState.kind, "ready");
  assert.ok(lensState.data.lines.some((l) => /Hidden on this phone: face/.test(l)));

  const before = await redact(await lens.capture(), lens.detect);
  const after = await redact(await lens.capture(), lens.detect);
  const nonce = await provider.getProofNonce("rift-desk");
  assert.equal(nonce.ok, true);
  const proof = await sealProof({ riftId: "rift-desk", nonce: nonce.value, before: before?.frame ?? null, after: after?.frame ?? null, now: new Date() });
  assert.ok(proof);

  const key = makeIdempotencyKey();
  const first = await submitProof(provider, proof, key);
  const retry = await submitProof(provider, proof, key);
  assert.equal(first.ok, true);
  assert.deepEqual(retry, first);

  const approved = await loadScreen("Result", provider, lens);
  assert.equal(approved.kind, "ready");
  assert.match(approved.data.lines[0], /Approved, 40 XP/);

  const rejected = createReplayProvider({ scenario: "rejected", sleep: instant });
  const verdict = await rejected.getVerdict(resultProofId);
  assert.equal(verdict.ok, true);
  assert.equal(appealView(initialAppeal(verdict.value)).action, "Appeal");
  const appealKey = makeIdempotencyKey();
  const sent = afterSend(await rejected.appeal(resultProofId, appealKey));
  assert.equal(appealView(sent).title, "Appeal sent");
  assert.deepEqual(await rejected.appeal(resultProofId, appealKey), { ok: true, value: { appealId: sent.appealId, proofId: resultProofId } });
});

test("Housemate persona: walks Household, RotaWeek, SpotCheck and Invite (including expired)", async () => {
  const provider = createReplayProvider({ sleep: instant });
  const lens = createReplayLens();
  const visited = [];
  let cur = { name: "Household", params: undefined };
  for (let i = 0; i < 3; i++) {
    const state = await loadScreen(cur.name, provider, lens);
    assert.equal(state.kind, "ready");
    visited.push({ name: cur.name, lines: state.data.lines });
    cur = destination(cur.name, cur.params);
  }
  assert.deepEqual(visited.map((v) => v.name), ["Household", "RotaWeek", "SpotCheck"]);
  assert.equal(cur.name, "Household");
  assert.ok(visited[1].lines.some((l) => /Sam claimed it first/.test(l)));
  assert.ok(visited[2].lines.some((l) => /confirm or question/.test(l)));

  const expiredHouse = { ...recordings, household: { ...recordings.household, invite: { ...recordings.household.invite, expired: true } } };
  const expired = await loadScreen("Invite", createReplayProvider({ recordings: expiredHouse, sleep: instant }), lens);
  assert.equal(expired.kind, "ready");
  assert.match(expired.data.lines[0], /invite has expired/i);
});

test("Player persona: walks the main Rift loop from Lens through signature moments to Home", async () => {
  const provider = createReplayProvider({ sleep: instant });
  const lens = createReplayLens();
  const visited = [];
  let cur = { name: "Lens", params: undefined };
  while (cur && cur.name !== "Home") {
    const state = await loadScreen(cur.name, provider, lens);
    assert.equal(state.kind, "ready", `${cur.name} failed to load`);
    visited.push(cur.name);
    cur = destination(cur.name, cur.params);
  }
  visited.push(cur?.name);
  assert.deepEqual(visited, ["Lens", "RiftWindow", "ActiveRift", "ProofCapture", "Judging", "Result", "RankUp", "Home"]);

  const nav = readFileSync("apps/mobile/src/navigation/RootNavigator.tsx", "utf8");
  for (const name of ["Welcome", "Tutorial", "RiftWindow", "ProofCapture", "Result", "RankUp", "Status", "Household", "Ledger", "Friends", "Privacy"]) {
    assert.match(nav, new RegExp(`\\b${name}:\\s*\\w+`), `RootNavigator missing real screen wiring for ${name}`);
  }
});

test("first-playable names its evidence commits and says where test counts were measured", () => {
  const doc = readFileSync("docs/first-playable.md", "utf8");
  const table = doc.split(/^### /m).find((s) => s.startsWith("Evidence commits\n")) ?? "";
  const commits = [...table.matchAll(/^\| [^|]+ \| `([0-9a-f]{7,40})` \| [^|]+ \|$/gm)].map((m) => m[1]);
  assert.ok(commits.length > 0, "the Evidence commits table lists at least one commit");
  for (const line of doc.split("\n").filter((l) => /\d+ tests:/.test(l))) {
    assert.match(line, /measured locally, not from CI/, `test count must say where it was measured: ${line}`);
  }
});

test("first-playable checklist stays not passed while items are unticked and names every blocker", () => {
  const doc = readFileSync("docs/first-playable.md", "utf8");
  const items = [...doc.matchAll(/^- \[( |x)\] (.+)$/gm)].map((m) => ({ checked: m[1] === "x", text: m[2] }));
  assert.ok(items.some((i) => !i.checked));
  assert.match(doc, /^Status:\s*\*\*not passed\.\*\*/m);
  for (const heading of ["Issue #16: done when", "BRIEF.md acceptance checks"]) {
    const section = doc.split(/^## /m).find((s) => s.startsWith(`${heading}\n`)) ?? "";
    for (const block of section.split(/^(?=- \[)/m).filter((b) => b.startsWith("- [ ]"))) {
      assert.match(block, /Blocked:/, `unticked item must name its blocker: ${block.split("\n")[0]}`);
    }
  }
});
