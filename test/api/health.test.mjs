import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../../services/api/src/server.ts";

async function get(db, path, method = "GET") {
  const server = createServer({ db, clock: () => new Date("2026-01-02T03:04:05Z") });
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}
const up = { query: async () => ({ rows: [], rowCount: 1 }) };
const down = { query: async () => { throw new Error("secret connection string"); } };

test("/healthz is 200 with the injected clock", async () => {
  const r = await get(up, "/healthz");
  assert.deepEqual(r, { status: 200, body: { status: "ok", time: "2026-01-02T03:04:05.000Z" } });
});
test("/readyz is 200 when the db answers", async () => {
  assert.deepEqual(await get(up, "/readyz"), { status: 200, body: { status: "ready" } });
});
test("/readyz is 503 and hides the error when the db fails", async () => {
  assert.deepEqual(await get(down, "/ready"), { status: 503, body: { status: "unavailable" } });
});
test("any other route is 404", async () => {
  assert.equal((await get(up, "/quests")).status, 404);
  assert.equal((await get(up, "/healthz", "POST")).status, 404);
});
