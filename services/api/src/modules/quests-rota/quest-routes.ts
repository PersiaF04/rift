import { xpFor } from '@rift/rules';
import type { Effort, ProofKind, TaskType } from '../../../../../packages/rules/src/types.ts';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import { createCustomQuest } from './custom-quests.ts';
import type { CustomQuestDeps } from './custom-quests.ts';

/** The app's `QuestKind` (`apps/mobile/src/api/types.ts`); each is also a server `TaskType`. */
const QUEST_KINDS: ReadonlySet<string> = new Set(['chore', 'coding', 'reading']);
const CADENCES: ReadonlySet<string> = new Set(['daily', 'weekly']);

export type QuestRouteDeps = CustomQuestDeps & { sessions: SessionSigner };

/**
 * `POST /v1/quests` (Idempotency-Key required): adds the caller's own quest from the app's `NewQuest` and answers
 * 201 with it as a `Rift`. The key is also the store's unique key, so a retry never adds a second quest.
 * `cadence` is checked but not stored yet, so the Rift leaves it out (the app reads a missing cadence as daily).
 */
export function questRoutes(deps: QuestRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/quests',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const b = ctx.body as { title?: unknown; kind?: unknown; effort?: unknown; cadence?: unknown; proofKind?: unknown } | null;
      if (typeof b?.kind !== 'string' || !QUEST_KINDS.has(b.kind) || typeof b.cadence !== 'string' || !CADENCES.has(b.cadence)) {
        throw new HttpError(422, 'invalid_quest', 'kind must be chore, coding or reading; cadence daily or weekly');
      }
      // validateCustomQuest (inside createCustomQuest) checks title, effort and proof kind; a bad one is its 422 reason.
      const made = await createCustomQuest(deps, {
        playerId, title: b.title as string, taskType: b.kind as TaskType, effort: b.effort as Effort, proofKind: b.proofKind as ProofKind,
        idempotencyKey: String(ctx.headers['idempotency-key']),
      });
      if (!made.ok) throw new HttpError(422, made.reason);
      const q = made.quest;
      return { status: 201, body: { id: q.id, title: q.title, kind: q.taskType, effort: q.effort, xpPreview: xpFor(q.taskType, q.effort), proofKind: q.proofKind, sample: false } };
    },
  }];
}
