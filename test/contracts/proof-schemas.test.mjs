import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";

const ok = (s, v) => assert.ok(s.safeParse(v).success, JSON.stringify(s.safeParse(v).error?.issues));
const bad = (s, v) => assert.equal(s.safeParse(v).success, false);
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));
const uuid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const nonce = "nonce_1234567890abcdef";
const ts = "2026-12-07T18:00:00Z";

const verdict = { proofId: uuid(5), source: "cloud", outcome: "approve", reason: "clear change", decidedAt: ts };
const award = { proofId: uuid(5), amount: 25, reason: "kitchen tidy", idempotencyKey: uuid(6), rankBefore: "E", rankAfter: "E" };
const proofBase = { id: uuid(5), questId: uuid(3), playerId: uuid(1), submittedAt: ts };

test("verdict and xp award schemas validate valid and invalid payloads", () => {
  ok(c.VerdictSchema, verdict);
  ok(c.VerdictSchema, { ...verdict, source: "on-device", outcome: "abstain" });
  ok(c.VerdictSchema, { ...verdict, source: "housemate", outcome: "reject" });
  bad(c.VerdictSchema, { ...verdict, source: "magic" });
  bad(c.VerdictSchema, { ...verdict, outcome: "maybe" });
  bad(c.VerdictSchema, { ...verdict, reason: "" });
  bad(c.VerdictSchema, { ...verdict, extra: 1 });

  ok(c.XpAwardSchema, award);
  ok(c.XpAwardSchema, { ...award, amount: 0 });
  bad(c.XpAwardSchema, { ...award, amount: -5 });
  bad(c.XpAwardSchema, { ...award, amount: 1.5 });
  bad(c.XpAwardSchema, { ...award, idempotencyKey: "not-a-uuid" });
  bad(c.XpAwardSchema, { ...award, rankAfter: "Z" });
  bad(c.XpAwardSchema, { ...award, extra: 1 });
});

test("proof submissions require client idempotency key, server nonce and kind-specific fields", () => {
  const camera = {
    kind: "camera",
    idempotencyKey: uuid(6),
    nonce,
    questId: uuid(3),
    attestation: "app-attest-token",
    redaction: true,
    beforeFrame: "frames/before.webp",
    afterFrame: "frames/after.webp",
  };
  ok(c.ProofSubmissionSchema, camera);
  for (const k of ["idempotencyKey", "nonce", "questId", "attestation", "redaction", "beforeFrame", "afterFrame"]) {
    bad(c.ProofSubmissionSchema, without(camera, k));
  }
  bad(c.ProofSubmissionSchema, { ...camera, idempotencyKey: "bad" });
  bad(c.ProofSubmissionSchema, { ...camera, nonce: "short" });
  bad(c.ProofSubmissionSchema, { ...camera, redaction: false });
  bad(c.ProofSubmissionSchema, { ...camera, kind: "telepathy" });

  const housemate = { kind: "housemate", idempotencyKey: uuid(7), nonce, questId: uuid(3), confirmerId: uuid(2), confirmed: true };
  ok(c.ProofSubmissionSchema, housemate);
  for (const k of ["idempotencyKey", "nonce", "confirmerId", "confirmed"]) {
    bad(c.ProofSubmissionSchema, without(housemate, k));
  }
  bad(c.ProofSubmissionSchema, { ...housemate, beforeFrame: "frames/x.webp" });
});

test("proof lifecycle states, nonce issue response and one-tap appeal", () => {
  ok(c.ProofSchema, { state: "pending", ...proofBase });
  ok(c.ProofSchema, { state: "approved", ...proofBase, verdict, award });
  ok(c.ProofSchema, { state: "rejected", ...proofBase, verdict: { ...verdict, outcome: "reject" }, reasonCode: "unchanged" });
  ok(c.ProofSchema, { state: "appealed", ...proofBase, priorVerdict: { ...verdict, outcome: "reject" } });
  ok(c.ProofSchema, { state: "appealed", ...proofBase, priorVerdict: { ...verdict, outcome: "reject" }, reason: "cleaned after photo" });

  bad(c.ProofSchema, { state: "approved", ...proofBase, verdict });
  bad(c.ProofSchema, { state: "approved", ...proofBase, award });
  bad(c.ProofSchema, { state: "rejected", ...proofBase, verdict, reasonCode: "bad_code" });
  bad(c.ProofSchema, { state: "appealed", ...proofBase });
  bad(c.ProofSchema, { state: "limbo", ...proofBase });

  ok(c.NonceIssueResponseSchema, { nonce, expiresAt: ts });
  bad(c.NonceIssueResponseSchema, { nonce: "short", expiresAt: ts });
  bad(c.NonceIssueResponseSchema, { nonce });

  ok(c.AppealRequestSchema, { proofId: uuid(5) });
  ok(c.AppealRequestSchema, { proofId: uuid(5), reason: "second look" });
  bad(c.AppealRequestSchema, {});
  bad(c.AppealRequestSchema, { proofId: uuid(5), reason: "" });
});
