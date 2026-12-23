import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  appealedProof,
  approvedProof,
  idempotencyKey,
  nonce,
  pendingProof,
  rejectedProof,
} from "../../packages/contracts/fixtures/index.ts";
import { createKeyFactory } from "../../apps/mobile/src/api/idempotency.ts";
import {
  parseContractError,
  parseContractIdempotencyKey,
  parseContractNonce,
  parseContractVerdict,
} from "../../apps/mobile/src/api/contracts.ts";

test("parseContractError maps every @rift/contracts error code and falls back on malformed payloads", () => {
  assert.deepEqual(
    parseContractError({ code: "rate_limited", retryAfterSeconds: 30, message: "Slow down" }),
    { kind: "rate_limited", retryAfterSeconds: 30 },
  );
  assert.deepEqual(parseContractError({ code: "not_found", message: "Missing" }), { kind: "not_found" });
  assert.deepEqual(parseContractError({ code: "vendor_unavailable", message: "Down" }), { kind: "unavailable" });
  assert.deepEqual(
    parseContractError({ code: "validation_failed", message: "Bad frame" }),
    { kind: "invalid", message: "Bad frame" },
  );
  assert.deepEqual(
    parseContractError({ code: "idempotency_conflict", message: "Duplicate" }),
    { kind: "invalid", message: "Duplicate" },
  );
  assert.deepEqual(parseContractError({ code: "unknown" }), { kind: "unavailable" });
});

test("parseContractNonce validates NonceIssueResponse and rejects malformed inputs", () => {
  assert.deepEqual(
    parseContractNonce({ nonce, expiresAt: "2026-12-21T22:10:00Z" }),
    { value: nonce, expiresAt: "2026-12-21T22:10:00Z" },
  );
  assert.equal(parseContractNonce({ nonce: "short", expiresAt: "not-a-date" }), null);
});

test("parseContractVerdict maps pending, approved, rank-up, rejected and appealed contract proofs", () => {
  assert.deepEqual(parseContractVerdict(pendingProof), {
    proofId: pendingProof.id,
    status: "pending_verification",
  });
  assert.deepEqual(parseContractVerdict(approvedProof), {
    proofId: approvedProof.id,
    status: "approved",
    xpAwarded: approvedProof.award.amount,
  });
  const rankedUp = { ...approvedProof, award: { ...approvedProof.award, rankBefore: "E", rankAfter: "D" } };
  assert.deepEqual(parseContractVerdict(rankedUp), {
    proofId: approvedProof.id,
    status: "approved",
    xpAwarded: approvedProof.award.amount,
    rankUp: "D",
  });
  assert.deepEqual(parseContractVerdict(rejectedProof), {
    proofId: rejectedProof.id,
    status: "rejected",
    reason: rejectedProof.verdict.reason,
    appealable: true,
  });
  assert.deepEqual(parseContractVerdict(appealedProof), {
    proofId: appealedProof.id,
    status: "rejected",
    reason: appealedProof.priorVerdict.reason,
    appealable: true,
    appealId: appealedProof.id,
  });
  assert.equal(parseContractVerdict({ state: "bogus" }), null);
});

test("parseContractIdempotencyKey accepts client v4 keys and contract fixture keys", () => {
  const nextKey = createKeyFactory(randomUUID);
  const generated = nextKey();
  assert.equal(parseContractIdempotencyKey(generated), generated);
  assert.equal(parseContractIdempotencyKey(idempotencyKey), idempotencyKey);
  assert.equal(parseContractIdempotencyKey("not-a-uuid"), null);
  assert.equal(parseContractIdempotencyKey("3b241101-e2bb-1255-8caf-4136c566a962"), null);
});
