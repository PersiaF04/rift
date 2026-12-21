import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../../packages/contracts/src/index.ts";

const ok = (schema, v) => assert.ok(schema.safeParse(v).success, JSON.stringify(schema.safeParse(v).error?.issues));
const bad = (schema, v) => assert.equal(schema.safeParse(v).success, false);
const uuid = "00000000-0000-4000-8000-000000000001";

test("id, key, nonce and timestamp schemas validate bounds", () => {
  for (const s of [
    c.PlayerIdSchema,
    c.HouseholdIdSchema,
    c.RotaIdSchema,
    c.QuestIdSchema,
    c.ProofIdSchema,
    c.IdempotencyKeySchema,
  ]) {
    ok(s, uuid);
    bad(s, "not-a-uuid");
  }
  ok(c.ServerNonceSchema, "nonce-0123456789abcdef");
  bad(c.ServerNonceSchema, "short");
  bad(c.ServerNonceSchema, "x".repeat(257));
  ok(c.IsoDateTimeSchema, "2026-12-07T18:00:00Z");
  bad(c.IsoDateTimeSchema, "2026-12-07");
});

test("ApiErrorSchema: rate_limited requires retryAfterSeconds, rejects unknown codes and extra keys", () => {
  ok(c.ApiErrorSchema, { code: "rate_limited", message: "slow down", retryAfterSeconds: 30 });
  bad(c.ApiErrorSchema, { code: "rate_limited", message: "slow down" });
  bad(c.ApiErrorSchema, { code: "rate_limited", message: "slow down", retryAfterSeconds: 0 });
  for (const code of [
    "idempotency_conflict",
    "nonce_invalid",
    "nonce_expired",
    "validation_failed",
    "not_found",
    "vendor_unavailable",
  ]) {
    ok(c.ApiErrorSchema, { code, message: "err" });
  }
  bad(c.ApiErrorSchema, { code: "boom", message: "x" });
  bad(c.ApiErrorSchema, { code: "not_found", message: "x", extra: true });
});
