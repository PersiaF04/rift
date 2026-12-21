import { z } from "zod";
import { HouseholdIdSchema, IsoDateTimeSchema, PlayerIdSchema, QuestIdSchema, RotaIdSchema } from "./ids.ts";

const slotBase = {
  questId: QuestIdSchema,
  /** ISO calendar date (YYYY-MM-DD) the chore is due. */
  day: z.iso.date(),
  /** Effort snapshot taken when the week is generated so fair rotation stays stable if the quest changes. */
  effort: z.number().int().min(1).max(10),
  spotCheck: z.boolean(),
};

export const RotaSlotSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), ...slotBase }),
  z.strictObject({ status: z.literal("claimed"), assigneeId: PlayerIdSchema, ...slotBase }),
  z.strictObject({ status: z.literal("done"), assigneeId: PlayerIdSchema, completedAt: IsoDateTimeSchema, ...slotBase }),
]);
export type RotaSlot = z.infer<typeof RotaSlotSchema>;

export const RotaWeekSchema = z.strictObject({
  id: RotaIdSchema,
  householdId: HouseholdIdSchema,
  /** Monday of the week, ISO date. */
  weekStart: z.iso.date(),
  slots: z.array(RotaSlotSchema).refine(
    (slots) => new Set(slots.map((s) => `${s.questId}:${s.day}`)).size === slots.length,
    "duplicate (questId, day) slot in rota week",
  ),
});
export type RotaWeek = z.infer<typeof RotaWeekSchema>;

/** Actions on a rota slot; swaps need the other player's acceptance server-side. */
export const RotaActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("claim"), rotaId: RotaIdSchema, questId: QuestIdSchema, day: z.iso.date() }),
  z.strictObject({ type: z.literal("swap"), rotaId: RotaIdSchema, questId: QuestIdSchema, day: z.iso.date(), withPlayerId: PlayerIdSchema }),
  z.strictObject({ type: z.literal("spot-check"), rotaId: RotaIdSchema, questId: QuestIdSchema, day: z.iso.date(), confirmed: z.boolean() }),
]);
export type RotaAction = z.infer<typeof RotaActionSchema>;
