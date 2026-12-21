import { test } from "node:test";
import assert from "node:assert/strict";

import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";

const fast = () => Promise.resolve();

test("reviewSpotCheck confirms once, rejects already-confirmed items, and replays by idempotency key", async () => {
  const p = createReplayProvider({ sleep: fast });
  const r1 = await p.reviewSpotCheck("proof-floors", "confirm", "k-c1");
  const r2 = await p.reviewSpotCheck("proof-floors", "question", "k-c1");
  assert.equal(r1.ok, true);
  assert.deepEqual(r1, r2);
  assert.equal(r1.value.spotChecks.find((c) => c.proofId === "proof-floors").confirmedBy, "Persia");

  const already = await p.reviewSpotCheck("proof-dishes", "confirm", "k-c2");
  assert.equal(already.ok, false);
  assert.equal(already.error.kind, "invalid");
  assert.match(already.error.message, /Already confirmed by Jo/);

  const missing = await p.reviewSpotCheck("proof-nope", "confirm", "k-c3");
  assert.equal(missing.ok, false);
  assert.equal(missing.error.kind, "not_found");
});

test("reviewSpotCheck records questions and honours offline/error scenarios", async () => {
  const p = createReplayProvider({ sleep: fast });
  const q = await p.reviewSpotCheck("proof-floors", "question", "k-q1");
  assert.equal(q.ok, true);
  assert.equal(q.value.spotChecks.find((c) => c.proofId === "proof-floors").questionedBy, "Persia");

  const offline = createReplayProvider({ scenario: "offline", sleep: fast });
  const off = await offline.reviewSpotCheck("proof-floors", "confirm", "k-off");
  assert.deepEqual(off, { ok: false, error: { kind: "offline" } });

  const race = createReplayProvider({ sleep: () => new Promise((r) => setTimeout(r, 10)) });
  const [a, b] = await Promise.all([
    race.reviewSpotCheck("proof-floors", "confirm", "k-r1"),
    race.reviewSpotCheck("proof-floors", "question", "k-r2"),
  ]);
  assert.equal([a.ok, b.ok].filter(Boolean).length, 1);
});
