import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";

const ok = (s, v) => assert.ok(s.safeParse(v).success, JSON.stringify(s.safeParse(v).error?.issues));
const bad = (s, v) => assert.equal(s.safeParse(v).success, false);
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const nonce = "nonce-0123456789abcdef";

const verdict = { proofId: uuid(1), source: "cloud", outcome: "approve", reason: "Desk clear", decidedAt: "2026-12-07T18:00:05Z" };
const award = { proofId: uuid(1), amount: 40, reason: "Rift cleared", idempotencyKey: uuid(9), rankBefore: "E", rankAfter: "E" };
const cam = {
  kind: "camera", idempotencyKey: uuid(9), nonce, questId: uuid(2),
  attestation: "tok", redaction: { verdict: "passed", regionCount: 2 }, beforeFrame: "f/b", afterFrame: "f/a",
};
const hm = { kind: "housemate", idempotencyKey: uuid(10), nonce, questId: uuid(3), confirmerId: uuid(4), confirmed: true };
const base = { id: uuid(1), questId: uuid(2), playerId: uuid(5), submittedAt: "2026-12-07T18:00:00Z" };

test("VerdictSchema and XpAwardSchema validate outcomes and integer XP", () => {
  ok(c.VerdictSchema, verdict);
  ok(c.VerdictSchema, { ...verdict, outcome: "abstain", source: "on-device" });
  bad(c.VerdictSchema, { ...verdict, outcome: "retry" });
  ok(c.XpAwardSchema, award);
  bad(c.XpAwardSchema, { ...award, amount: -1 });
  bad(c.XpAwardSchema, { ...award, amount: 1.5 });
});

test("ProofSubmissionSchema enforces camera and housemate evidence", () => {
  ok(c.ProofSubmissionSchema, cam);
  for (const k of ["idempotencyKey", "nonce", "attestation", "beforeFrame", "afterFrame", "redaction"]) {
    bad(c.ProofSubmissionSchema, without(cam, k));
  }
  bad(c.ProofSubmissionSchema, { ...cam, nonce: "short" });
  bad(c.ProofSubmissionSchema, { ...cam, idempotencyKey: "bad" });
  bad(c.ProofSubmissionSchema, { ...cam, redaction: false });
  for (const redaction of [{ verdict: "failed", regionCount: 1 }, { verdict: "passed", regionCount: -1 }, { verdict: "passed", regionCount: 1, afterSha256: "nothex" }]) {
    bad(c.ProofSubmissionSchema, { ...cam, redaction });
  }
  ok(c.ProofSubmissionSchema, hm);
  bad(c.ProofSubmissionSchema, without(hm, "confirmerId"));
  bad(c.ProofSubmissionSchema, { ...hm, beforeFrame: "x" });
  bad(c.ProofSubmissionSchema, { ...cam, kind: "telepathy" });
});

test("ProofSchema, AppealRequestSchema and NonceIssueResponseSchema validate states", () => {
  ok(c.ProofSchema, { state: "pending", ...base });
  ok(c.ProofSchema, { state: "approved", ...base, verdict, award });
  bad(c.ProofSchema, { state: "approved", ...base, verdict });
  ok(c.ProofSchema, { state: "rejected", ...base, verdict: { ...verdict, outcome: "reject" }, reasonCode: "unchanged" });
  bad(c.ProofSchema, { state: "rejected", ...base, verdict });
  ok(c.ProofSchema, { state: "appealed", ...base, priorVerdict: verdict });
  bad(c.ProofSchema, { state: "appealed", ...base });
  bad(c.ProofSchema, { state: "limbo", ...base });
  ok(c.AppealRequestSchema, { proofId: uuid(1) });
  bad(c.AppealRequestSchema, {});
  ok(c.NonceIssueResponseSchema, { nonce, expiresAt: "2026-12-07T18:05:00Z" });
  bad(c.NonceIssueResponseSchema, { nonce });
});
