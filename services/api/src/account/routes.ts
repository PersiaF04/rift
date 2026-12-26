import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import { HttpError } from '../http/router.ts';
import type { Route } from '../http/router.ts';
import { DELETION_CONFIRMATION, requestAccountDeletion } from './deletion.ts';
import type { DeletionStore, ScheduleResult } from './deletion.ts';

/** The app's `DeleteReceipt` (`apps/mobile/src/privacy/data.ts`): what `deleteAccount` reads. */
export type AppDeleteReceipt = { scheduledAt: string; hardDeleteBy: string };

export type DeletionRouteDeps = { store: Pick<DeletionStore, 'scheduleDeletion'>; sessions: SessionSigner; now: () => number };

const REFUSED: Record<Exclude<ScheduleResult, { ok: true }>['error'], [number, string, string]> = {
  confirmation_mismatch: [400, 'confirmation_mismatch', 'type the confirmation phrase to delete the account'],
  invalid_idempotency_key: [400, 'invalid_idempotency_key', 'an Idempotency-Key is required'],
  idempotency_conflict: [409, 'idempotency_conflict', 'this key was used for another request'],
  already_scheduled: [409, 'already_scheduled', 'deletion is already scheduled for this account'],
};

const phrase = (body: unknown): string => {
  const { confirmation } = (body ?? {}) as { confirmation?: unknown };
  return typeof confirmation === 'string' ? confirmation : '';
};

/**
 * `POST /v1/privacy/delete` (Idempotency-Key required, body `{ confirmation }`): schedules the caller's hard delete
 * within 30 days through `requestAccountDeletion`, whose store writes the request and its outbox event in one
 * transaction. A retry with the same key replays the first receipt, but only with the phrase: `principal` runs before
 * the router's replay, so it checks the phrase there too (Devin on #758).
 */
export function deletionRoutes(deps: DeletionRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/privacy/delete',
    idempotent: true,
    principal(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      if (phrase(ctx.body) !== DELETION_CONFIRMATION) throw new HttpError(...REFUSED.confirmation_mismatch);
      return playerId;
    },
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const key = ctx.headers['idempotency-key'];
      const result = await requestAccountDeletion(deps, {
        playerId, confirmation: phrase(ctx.body), idempotencyKey: typeof key === 'string' ? key : '',
      });
      if (!result.ok) throw new HttpError(...REFUSED[result.error]);
      const body: AppDeleteReceipt = { scheduledAt: result.request.requestedAt, hardDeleteBy: result.request.hardDeleteAt };
      return { status: 202, body };
    },
  }];
}
