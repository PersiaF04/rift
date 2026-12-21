import { z } from "zod";

/** Branded UUID ids so a PlayerId can't be passed where a HouseholdId is expected. */
const id = <B extends string>(_brand: B) => z.uuid().brand<B>();

export const PlayerIdSchema = id("PlayerId");
export type PlayerId = z.infer<typeof PlayerIdSchema>;
export const HouseholdIdSchema = id("HouseholdId");
export type HouseholdId = z.infer<typeof HouseholdIdSchema>;
export const RotaIdSchema = id("RotaId");
export type RotaId = z.infer<typeof RotaIdSchema>;
export const QuestIdSchema = id("QuestId");
export type QuestId = z.infer<typeof QuestIdSchema>;
export const ProofIdSchema = id("ProofId");
export type ProofId = z.infer<typeof ProofIdSchema>;

/** Client-generated UUID created where the action starts; the server enforces uniqueness. */
export const IdempotencyKeySchema = z.uuid().brand<"IdempotencyKey">();
export type IdempotencyKey = z.infer<typeof IdempotencyKeySchema>;

/**
 * Server-issued nonce bound to one proof capture. Expiry and single use are
 * enforced by the server, not by this schema (out of scope: storage).
 */
export const ServerNonceSchema = z.string().min(16).max(256).brand<"ServerNonce">();
export type ServerNonce = z.infer<typeof ServerNonceSchema>;

export const IsoDateTimeSchema = z.iso.datetime();
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;
