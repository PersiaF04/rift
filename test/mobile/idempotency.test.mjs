import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createKeyFactory, isIdempotencyKey } from "../../apps/mobile/src/api/idempotency.ts";

test("each action gets a fresh v4 UUID key", () => {
  const nextKey = createKeyFactory(randomUUID);
  const keys = new Set(Array.from({ length: 1000 }, nextKey));
  assert.equal(keys.size, 1000);
  for (const key of keys) assert.ok(isIdempotencyKey(key));
});

test("a bad randomness source fails loudly instead of sending a weak key", () => {
  assert.throws(() => createKeyFactory(() => "")(), /v4 UUID/);
  assert.throws(() => createKeyFactory(() => "not-a-uuid")(), /v4 UUID/);
});

test("only v4 UUIDs count as keys", () => {
  assert.equal(isIdempotencyKey("3b241101-e2bb-4255-8caf-4136c566a962"), true);
  assert.equal(isIdempotencyKey("3b241101-e2bb-1255-8caf-4136c566a962"), false);
});
