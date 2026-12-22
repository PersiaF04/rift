import { test } from "node:test";
import assert from "node:assert/strict";

import { normalizeBaseUrl, prependBaseUrl, stripBaseUrl, withBaseUrl } from "../../apps/mobile/src/navigation/baseUrl.ts";

test("normalizeBaseUrl trims slashes and handles empty/root values", () => {
  assert.equal(normalizeBaseUrl(undefined), "");
  assert.equal(normalizeBaseUrl("/"), "");
  assert.equal(normalizeBaseUrl("/rift/"), "/rift");
  assert.equal(normalizeBaseUrl("rift/pr-415///"), "/rift/pr-415");
});

test("stripBaseUrl strips only matching base segments and preserves queries and native links", () => {
  assert.equal(stripBaseUrl("/rift/pr-415", "/rift/pr-415"), "/");
  assert.equal(stripBaseUrl("/rift/pr-415/", "/rift/pr-415"), "/");
  assert.equal(stripBaseUrl("/rift/pr-415/welcome?page=2", "/rift/pr-415"), "/welcome?page=2");
  assert.equal(stripBaseUrl("/rift/pr-415?page=2", "/rift/pr-415"), "/?page=2");
  assert.equal(stripBaseUrl("/rift/pr-4150/welcome", "/rift/pr-415"), "/rift/pr-4150/welcome");
  assert.equal(stripBaseUrl("welcome?page=2", "/rift/pr-415"), "welcome?page=2");
});

test("prependBaseUrl prefixes generated paths under EXPO_BASE_URL idempotently", () => {
  assert.equal(prependBaseUrl("/welcome?page=1", "/rift/pr-415"), "/rift/pr-415/welcome?page=1");
  assert.equal(prependBaseUrl("/", "/rift/pr-415"), "/rift/pr-415/");
  assert.equal(prependBaseUrl("/welcome?page=1", "/rift"), "/rift/welcome?page=1");
  assert.equal(prependBaseUrl("/rift/pr-415/welcome?page=1", "/rift/pr-415"), "/rift/pr-415/welcome?page=1");
  assert.equal(prependBaseUrl("/welcome?page=1", ""), "/welcome?page=1");
});

test("withBaseUrl wraps linking codecs and no-ops when baseUrl is empty", () => {
  const base = { prefixes: ["rift://"] };
  const codecs = { getStateFromPath: (p) => ({ seen: p }), getPathFromState: () => "/welcome?page=1" };
  assert.equal(withBaseUrl(base, "", codecs), base);

  const wrapped = withBaseUrl(base, "/rift/pr-415", codecs);
  assert.deepEqual(wrapped.getStateFromPath("/rift/pr-415/welcome?page=2"), { seen: "/welcome?page=2" });
  assert.equal(wrapped.getPathFromState({}), "/rift/pr-415/welcome?page=1");
});
