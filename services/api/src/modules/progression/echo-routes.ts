import { ECHOES, evaluateEchoes } from '@rift/rules';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import type { HistoryEvent, PlayHistory } from './play-history-pg.ts';

/** The app's `Echo` (`apps/mobile/src/api/types.ts`): what `getEchoes` reads. */
export type AppEcho = { id: string; name: string; hint: string; earnedAt?: string; moments: { id: string; title: string; at: string }[] };

/** `choreName` names a clear by its Rift; a Rift the catalogue no longer has is named by its id. */
export type EchoRouteDeps = { history: PlayHistory; sessions: SessionSigner; choreName: (riftId: string) => Promise<string | undefined> };

const title = async (e: HistoryEvent, deps: EchoRouteDeps): Promise<string> =>
  e.kind === 'rank_trial_pass' ? `Rank ${e.rank ?? ''} Trial` : (e.riftId && (await deps.choreName(e.riftId))) || e.riftId || e.id;

/**
 * `GET /v1/echoes`: every Echo, scored on the server with the shared rules. A locked one has no moments; an earned
 * one lists the events that earned it and is earned when the last of them happened.
 */
export function echoRoutes(deps: EchoRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/echoes',
    async handle(ctx) {
      const history = await deps.history.read(bearerPlayer(deps.sessions, ctx.headers));
      if (!history) throw new HttpError(404, 'not_found');
      const byId = new Map(history.map((e) => [e.id, e]));
      const earned = new Map(evaluateEchoes(history).map((e) => [e.id, e.momentIds]));
      const body: AppEcho[] = await Promise.all(ECHOES.map(async ({ id, name, hint }) => {
        const events = (earned.get(id) ?? []).flatMap((m) => byId.get(m) ?? []);
        const moments = await Promise.all(events.map(async (e) => ({ id: e.id, title: await title(e, deps), at: e.at })));
        const last = moments.at(-1);
        return last ? { id, name, hint, earnedAt: last.at, moments } : { id, name, hint, moments };
      }));
      return { status: 200, body };
    },
  }];
}
