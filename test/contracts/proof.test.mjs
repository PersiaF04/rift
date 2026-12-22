import { test } from "node:test";
import assert from "node:assert/strict";
import { ProofSchema, ProofSubmissionSchema, AppealRequestSchema, NonceIssueResponseSchema } from "../../packages/contracts/src/index.ts";
import * as f from "../../packages/contracts/fixtures/index.ts";

const bad = (schema, v) => assert.equal(schema.safeParse(v).success, false);
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));

test("camera submission requires key, nonce, attestation and frames", () => {
  for (const k of ["idempotencyKey", "nonce", "attestation", "beforeFrame", "afterFrame", "redaction"]) {
    bad(ProofSubmissionSchema, without(f.cameraSubmission, k));
  }
  bad(ProofSubmissionSchema, { ...f.cameraSubmission, nonce: "short" });
  bad(ProofSubmissionSchema, { ...f.cameraSubmission, idempotencyKey: "not-a-uuid" });
  bad(ProofSubmissionSchema, { ...f.cameraSubmission, redaction: false });
});

test("housemate submission: no frames, needs confirmerId", () => {
  assert.ok(ProofSubmissionSchema.safeParse(f.housemateSubmission).success);
  bad(ProofSubmissionSchema, without(f.housemateSubmission, "confirmerId"));
  bad(ProofSubmissionSchema, { ...f.housemateSubmission, beforeFrame: "x" });
});

test("unknown kind and state fail", () => {
  bad(ProofSubmissionSchema, { ...f.cameraSubmission, kind: "telepathy" });
  bad(ProofSchema, { ...f.pendingProof, state: "limbo" });
});

test("states require their evidence", () => {
  bad(ProofSchema, without(f.approvedProof, "verdict"));
  bad(ProofSchema, without(f.approvedProof, "award"));
  bad(ProofSchema, without(f.rejectedProof, "reasonCode"));
  bad(ProofSchema, without(f.appealedProof, "priorVerdict"));
});

test("one-tap appeal is valid", () => {
  assert.ok(ProofSchema.safeParse(f.appealedProof).success);
  assert.ok(AppealRequestSchema.safeParse({ proofId: f.appealedProof.id }).success);
  bad(AppealRequestSchema, {});
});

test("nonce issue response", () => {
  assert.ok(NonceIssueResponseSchema.safeParse({ nonce: f.nonce, expiresAt: "2026-12-07T18:05:00Z" }).success);
  bad(NonceIssueResponseSchema, { nonce: f.nonce });
});
