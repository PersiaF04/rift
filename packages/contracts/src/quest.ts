import { z } from "zod";
import { QuestIdSchema } from "./ids.ts";

/** Camera proof pays full XP only for task types that pass the verification gate; others use the housemate. */
export const VerificationSchema = z.enum(["camera", "housemate"]);
export type Verification = z.infer<typeof VerificationSchema>;

/** A Rift: one chore as a quest. */
export const QuestSchema = z.strictObject({
  id: QuestIdSchema,
  title: z.string().trim().min(1).max(80),
  taskType: z.string().min(1).max(40),
  room: z.string().min(1).max(40),
  /** Effort weight used for fair rotation. */
  effort: z.number().int().min(1).max(10),
  verification: VerificationSchema,
});
export type Quest = z.infer<typeof QuestSchema>;
