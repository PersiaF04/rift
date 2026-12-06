import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Db } from "../../db/ports.ts";

/** Everything with I/O or time is injected, so tests use fakes and fixed clocks. */
export interface Deps {
  db: Db;
  now: () => Date;
  newId: () => string;
  /** URL-safe secret with 128 bits of entropy. */
  newToken: () => string;
}

export const systemDeps = (db: Db): Deps => ({
  db,
  now: () => new Date(),
  newId: randomUUID,
  newToken: () => randomBytes(16).toString("base64url"),
});

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

/** The acting player comes from the auth port at the edge; this module never authenticates. */
export type Actor = { playerId: string };
