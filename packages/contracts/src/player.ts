import { z } from "zod";
import { IsoDateTimeSchema, PlayerIdSchema } from "./ids.ts";

/** Hunter-style ranks, lowest to highest. */
export const RankSchema = z.enum(["E", "D", "C", "B", "A", "S"]);
export type Rank = z.infer<typeof RankSchema>;

export const PlayerSchema = z.strictObject({
  id: PlayerIdSchema,
  displayName: z.string().trim().min(1).max(40),
  rank: RankSchema,
  /** Lifetime XP; the server is the only writer (packages/rules). */
  xp: z.number().int().nonnegative(),
  createdAt: IsoDateTimeSchema,
});
export type Player = z.infer<typeof PlayerSchema>;
