import { createServer as createHttpServer, type Server } from "node:http";
import type { Db } from "./db/ports.ts";

export type Deps = { db: Pick<Db, "query">; clock: () => Date };
type Handler = (deps: Deps) => Promise<{ status: number; body: unknown }>;

const health: Handler = async ({ clock }) => ({ status: 200, body: { status: "ok", time: clock().toISOString() } });
const ready: Handler = async ({ db }) => {
  try {
    await db.query("SELECT 1");
    return { status: 200, body: { status: "ready" } };
  } catch {
    return { status: 503, body: { status: "unavailable" } };
  }
};

// Route table: the only routes in this skeleton (business endpoints come later).
const ROUTES: Record<string, Handler> = {
  "GET /healthz": health,
  "GET /health": health,
  "GET /readyz": ready,
  "GET /ready": ready,
};

export function createServer(deps: Deps): Server {
  return createHttpServer(async (req, res) => {
    const path = (req.url ?? "").split("?")[0];
    const handler = ROUTES[`${req.method} ${path}`];
    let out = { status: 404, body: { error: "not_found" } as unknown };
    if (handler) {
      try {
        out = await handler(deps);
      } catch {
        out = { status: 500, body: { error: "internal" } };
      }
    }
    res.writeHead(out.status, { "content-type": "application/json" }).end(JSON.stringify(out.body));
  });
}
