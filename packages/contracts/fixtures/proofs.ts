import { AppealRequestSchema, ProofSchema, ProofSubmissionSchema, VerdictSchema, XpAwardSchema } from "../src/index.ts";
import { players, quests } from "./household.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const common = (n: number) => ({ id: uuid(400 + n), questId: quests[0]!.id, playerId: players[0]!.id, submittedAt: "2026-12-07T18:00:00Z" });
const verdict = (n: number, outcome: "approve" | "reject") =>
  VerdictSchema.parse({ proofId: uuid(400 + n), source: "cloud", outcome, reason: outcome === "approve" ? "Desk is clear" : "Desk still cluttered", decidedAt: "2026-12-07T18:00:05Z" });

export const idempotencyKey = uuid(500);
export const nonce = "nonce-0123456789abcdef";

export const cameraSubmission = ProofSubmissionSchema.parse({
  kind: "camera", idempotencyKey, nonce, questId: quests[0]!.id,
  attestation: "attest-token", redaction: { verdict: "passed", regionCount: 1 }, beforeFrame: "frames/before-1", afterFrame: "frames/after-1",
});
export const housemateSubmission = ProofSubmissionSchema.parse({
  kind: "housemate", idempotencyKey: uuid(501), nonce, questId: quests[1]!.id,
  confirmerId: players[1]!.id, confirmed: true,
});

export const pendingProof = ProofSchema.parse({ state: "pending", ...common(1) });
export const approvedProof = ProofSchema.parse({
  state: "approved", ...common(2), verdict: verdict(2, "approve"),
  award: XpAwardSchema.parse({ proofId: uuid(402), amount: 40, reason: "Rift cleared", idempotencyKey, rankBefore: "E", rankAfter: "E" }),
});
export const rejectedProof = ProofSchema.parse({ state: "rejected", ...common(3), verdict: verdict(3, "reject"), reasonCode: "unchanged" });
export const appealedProof = ProofSchema.parse({ state: "appealed", ...common(4), priorVerdict: verdict(4, "reject") });
export const appealRequest = AppealRequestSchema.parse({ proofId: uuid(404) });
