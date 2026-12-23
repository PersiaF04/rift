import { z } from "zod";
import { IdempotencyKeySchema, IsoDateTimeSchema, PlayerIdSchema, ProofIdSchema, QuestIdSchema, ServerNonceSchema } from "./ids.ts";
import { VerdictSchema } from "./verdict.ts";
import { XpAwardSchema } from "./xp.ts";

const submissionBase = {
  idempotencyKey: IdempotencyKeySchema,
  nonce: ServerNonceSchema,
  questId: QuestIdSchema,
};

/** Reference to a redacted frame already uploaded; frames never leave the phone unredacted. */
const FrameRefSchema = z.string().min(1).max(512);

/** The phone's statement that on-device redaction passed on these frames; intake refuses a camera proof without one. */
export const RedactionReceiptSchema = z.strictObject({
  verdict: z.literal("passed"),
  regionCount: z.number().int().min(0).max(64),
  beforeSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  afterSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
export type RedactionReceipt = z.infer<typeof RedactionReceiptSchema>;

export const NonceIssueResponseSchema = z.strictObject({
  nonce: ServerNonceSchema,
  expiresAt: IsoDateTimeSchema,
});
export type NonceIssueResponse = z.infer<typeof NonceIssueResponseSchema>;

export const ProofSubmissionSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("camera"),
    ...submissionBase,
    /** App Attest / Play Integrity token bound to the nonce. */
    attestation: z.string().min(1),
    redaction: RedactionReceiptSchema,
    beforeFrame: FrameRefSchema,
    afterFrame: FrameRefSchema,
  }),
  z.strictObject({
    kind: z.literal("housemate"),
    ...submissionBase,
    confirmerId: PlayerIdSchema,
    confirmed: z.boolean(),
  }),
]);
export type ProofSubmission = z.infer<typeof ProofSubmissionSchema>;

const proofBase = {
  id: ProofIdSchema,
  questId: QuestIdSchema,
  playerId: PlayerIdSchema,
  submittedAt: IsoDateTimeSchema,
};

export const ProofSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("pending"), ...proofBase }),
  z.strictObject({ state: z.literal("approved"), ...proofBase, verdict: VerdictSchema, award: XpAwardSchema }),
  z.strictObject({
    state: z.literal("rejected"),
    ...proofBase,
    verdict: VerdictSchema,
    reasonCode: z.enum(["not_visible", "wrong_task", "unchanged", "housemate_declined"]),
  }),
  z.strictObject({
    state: z.literal("appealed"),
    ...proofBase,
    priorVerdict: VerdictSchema,
    reason: z.string().min(1).max(280).optional(),
  }),
]);
export type Proof = z.infer<typeof ProofSchema>;
export type ProofState = Proof["state"];

/** One tap: only the proof id is required. */
export const AppealRequestSchema = z.strictObject({
  proofId: ProofIdSchema,
  reason: z.string().min(1).max(280).optional(),
});
export type AppealRequest = z.infer<typeof AppealRequestSchema>;
