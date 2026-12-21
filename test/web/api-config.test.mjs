import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiUrl, readWebApiConfig } from "../../apps/web/src/api/config.ts";

test("readWebApiConfig defaults to http, normalizes NEXT_PUBLIC_API_URL, and keeps replay behind a flag", () => {
  const cfg = readWebApiConfig({ NEXT_PUBLIC_API_URL: "https://api.staging.rift.example/" });
  assert.deepEqual(cfg, { mode: "http", baseUrl: "https://api.staging.rift.example" });
  assert.equal(apiUrl("v1/quests/board", cfg), "https://api.staging.rift.example/v1/quests/board");
  assert.throws(() => readWebApiConfig({}), /NEXT_PUBLIC_API_URL/);
  assert.throws(() => readWebApiConfig({ NEXT_PUBLIC_API_URL: "ws://bad" }), /protocol/);
  const replay = readWebApiConfig({ NEXT_PUBLIC_RIFT_PROVIDERS: "replay" });
  assert.deepEqual(replay, { mode: "replay", baseUrl: null });
  assert.throws(() => apiUrl("/healthz", replay), /HTTP provider mode/);
  assert.throws(() => readWebApiConfig({ NEXT_PUBLIC_RIFT_PROVIDERS: "bogus" }), /available: http, replay/);
});

test("mobile and web .env.example files document names only with no committed values", () => {
  const specs = [["apps/mobile/.env.example", ["EXPO_PUBLIC_API_URL", "RIFT_PROVIDERS", "RIFT_REPLAY_SCENARIO"]], ["apps/web/.env.example", ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_RIFT_PROVIDERS"]]];
  for (const [path, required] of specs) {
    const lines = readFileSync(path, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
    const keys = lines.map((l) => { const [k, v = ""] = l.split("="); assert.equal(v.trim(), "", `${path} ${k}`); return k; });
    for (const name of required) assert.ok(keys.includes(name), `${path} missing ${name}`);
  }
});
