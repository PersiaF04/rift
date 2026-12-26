import { nextRank, trialEligibility, trialSetFor } from '@rift/rules';
import type { Rank, TargetRank } from '@rift/rules';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import { HttpError } from '../../http/router.ts';
import type { Route } from '../../http/router.ts';
import type { ProgressReader } from './status-routes.ts';
import { getActiveTrial, startTrial } from './trial.ts';
import type { TrialDeps } from './trial.ts';
import type { TrialRecord } from './trial-store.ts';

export type TrialRouteDeps = { trials: TrialDeps; progress: ProgressReader; sessions: SessionSigner; now: () => number };

const view = (t: TrialRecord) => ({
  id: t.id, fromRank: t.fromRank, targetRank: t.targetRank, status: t.status, expiresAt: new Date(t.expiresAt).toISOString(),
  tasks: t.tasks.map(({ id, taskType, effort, status }) => ({ id, taskType, effort, status })),
});

/** The next trial's task set, before it starts: what `startTrial` would open for this rank. */
const eligibleView = (fromRank: Rank) => {
  const targetRank = nextRank(fromRank) as TargetRank;
  return {
    id: `eligible-${targetRank}`, fromRank, targetRank, status: 'eligible',
    tasks: trialSetFor(targetRank).map((s, i) => ({ ...s, id: `t${i + 1}`, status: 'pending' })),
  };
};

/**
 * `GET /v1/player/rank-trial`: the caller's open trial, else the next one when it may start (`eligible`), else null.
 * `POST /v1/player/rank-trial` (Idempotency-Key required, also the trial's start key): opens it, or 409 with the
 * rules' reason. Eligibility comes from the progress reader, which knows the expiry cooldown; `startTrial` then
 * re-checks the threshold and the open trial under the player lock.
 */
export function trialRoutes(deps: TrialRouteDeps): Route[] {
  const progress = async (playerId: string) => {
    const p = await deps.progress.read(playerId);
    if (!p) throw new HttpError(404, 'not_found');
    return { rank: p.rank, eligibility: trialEligibility({ ...p, now: deps.now() }) };
  };
  return [{
    method: 'GET',
    path: '/v1/player/rank-trial',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const open = await getActiveTrial(deps.trials, playerId);
      if (open) return { status: 200, body: view(open) };
      const p = await progress(playerId);
      return { status: 200, body: p.eligibility.eligible ? eligibleView(p.rank) : null };
    },
  }, {
    method: 'POST',
    path: '/v1/player/rank-trial',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const { eligibility } = await progress(playerId);
      if (!eligibility.eligible) throw new HttpError(409, eligibility.reason);
      const started = await startTrial(deps.trials, playerId, String(ctx.headers['idempotency-key']));
      if (!started.ok) throw new HttpError(409, started.reason);
      return { status: 200, body: view(started.trial) };
    },
  }];
}
