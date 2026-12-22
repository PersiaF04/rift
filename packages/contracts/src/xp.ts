import { z } from "zod";
import { IdempotencyKeySchema, ProofIdSchema } from "./ids.ts";
import { RankSchema } from "./player.ts";

/** A result only; rules inputs and the XP math live in packages/rules. */
export const XpAwardSchema = z.strictObject({
  proofId: ProofIdSchema,
  amount: z.number().int().nonnegative(),
  reason: z.string().min(1).max(140),
  /** Echo of the submission's idempotency key. */
  idempotencyKey: IdempotencyKeySchema,
  rankBefore: RankSchema,
  rankAfter: RankSchema,
});
export type XpAward = z.infer<typeof XpAwardSchema>;
