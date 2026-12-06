import { z } from "zod";

const base = {
  message: z.string().min(1),
  details: z.record(z.string(), z.unknown()).optional(),
};
const retry = z.number().int().positive();
const plain = <C extends string>(code: C) =>
  z.strictObject({ code: z.literal(code), retryAfterSeconds: retry.optional(), ...base });

/** 429 carries Retry-After (SRE 21), so `rate_limited` requires retryAfterSeconds. */
export const ApiErrorSchema = z.discriminatedUnion("code", [
  z.strictObject({ code: z.literal("rate_limited"), retryAfterSeconds: retry, ...base }),
  plain("idempotency_conflict"),
  plain("nonce_invalid"),
  plain("nonce_expired"),
  plain("validation_failed"),
  plain("not_found"),
  plain("vendor_unavailable"),
]);
export type ApiError = z.infer<typeof ApiErrorSchema>;
