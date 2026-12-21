import { z } from "zod";
import { IsoDateTimeSchema, ProofIdSchema } from "./ids.ts";

export const VerdictSourceSchema = z.enum(["on-device", "cloud", "housemate"]);
export type VerdictSource = z.infer<typeof VerdictSourceSchema>;

/**
 * `abstain` is "pending verification": a vendor failure or low confidence
 * never becomes a rejection (SRE 22).
 */
export const VerdictSchema = z.strictObject({
  proofId: ProofIdSchema,
  source: VerdictSourceSchema,
  outcome: z.enum(["approve", "reject", "abstain"]),
  reason: z.string().min(1).max(280),
  decidedAt: IsoDateTimeSchema,
});
export type Verdict = z.infer<typeof VerdictSchema>;
