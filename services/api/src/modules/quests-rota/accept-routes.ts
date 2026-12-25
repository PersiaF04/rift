import type { SessionSigner } from '../../accounts/session.ts';
import type { Db } from '../../db/ports.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';

/** Records that a player opened a Rift; a second accept the same UTC day returns the first start. */
export interface RiftStarts {
  start(playerId: string, riftId: string, at: number): Promise<{ startedAt: number }>;
  /** True when the player accepted this Rift on the UTC day of `at`. */
  opened(playerId: string, riftId: string, at: number): Promise<boolean>;
}

export type AcceptRouteDeps = {
  /** True when the Rift is on the player's board right now: the server, not the client, decides what can open. */
  onBoard: (playerId: string, riftId: string, now: number) => Promise<boolean>;
  starts: RiftStarts;
  sessions: SessionSigner;
  now: () => number;
};

/** `POST /v1/rifts/:riftId/accept` (Idempotency-Key required): opens a Rift from today's board, `{ riftId, startedAt }`. */
export function acceptRoutes(deps: AcceptRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/rifts/:riftId/accept',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const riftId = ctx.params.riftId ?? '';
      const now = deps.now();
      if (!(await deps.onBoard(playerId, riftId, now))) throw new HttpError(404, 'rift_not_on_board');
      const { startedAt } = await deps.starts.start(playerId, riftId, now);
      return { status: 200, body: { riftId, startedAt: new Date(startedAt).toISOString() } };
    },
  }];
}

/** The UTC day of the epoch-ms third parameter. */
const day = `(to_timestamp($3::float8 / 1000) AT TIME ZONE 'UTC')::date`;

/** Postgres RiftStarts on `rift_starts`; the primary key, not a prior read, makes concurrent accepts agree.
 * Pass `inIdempotentTx(db)` so a start commits with its Idempotency-Key reply. */
export function createPgRiftStarts(db: Db): RiftStarts {
  return {
    async start(playerId, riftId, at) {
      const args = [playerId, riftId, at];
      await db.query(
        `INSERT INTO rift_starts (player_id, rift_id, day, started_at) VALUES ($1, $2, ${day}, to_timestamp($3::float8 / 1000))
         ON CONFLICT DO NOTHING`, args);
      const r = await db.query<{ ms: number }>(
        `SELECT round(extract(epoch from started_at) * 1000)::float8 AS ms FROM rift_starts
         WHERE player_id = $1 AND rift_id = $2 AND day = ${day}`, args);
      return { startedAt: Number(r.rows[0]?.ms ?? at) };
    },
    async opened(playerId, riftId, at) {
      const r = await db.query(`SELECT 1 FROM rift_starts WHERE player_id = $1 AND rift_id = $2 AND day = ${day}`, [playerId, riftId, at]);
      return r.rows.length > 0;
    },
  };
}
