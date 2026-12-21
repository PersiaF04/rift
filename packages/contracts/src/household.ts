import { z } from "zod";
import { HouseholdIdSchema, PlayerIdSchema } from "./ids.ts";

export const HouseholdRoleSchema = z.enum(["owner", "member"]);
export type HouseholdRole = z.infer<typeof HouseholdRoleSchema>;

export const HouseholdMemberSchema = z.strictObject({
  playerId: PlayerIdSchema,
  role: HouseholdRoleSchema,
});
export type HouseholdMember = z.infer<typeof HouseholdMemberSchema>;

export const HouseholdSchema = z.strictObject({
  id: HouseholdIdSchema,
  name: z.string().trim().min(1).max(60),
  members: z.array(HouseholdMemberSchema).min(1).max(8),
});
export type Household = z.infer<typeof HouseholdSchema>;
