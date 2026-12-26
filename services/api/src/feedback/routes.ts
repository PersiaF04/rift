import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import { parseProblemReport } from './report.ts';
import type { ProblemReportStore } from './report.ts';

export type FeedbackRouteDeps = { reports: ProblemReportStore; sessions: SessionSigner; now: () => number };

/**
 * `POST /v1/feedback/reports` (Idempotency-Key required): files the caller's problem report (`submitProblemReport`)
 * and returns its `ProblemReportReceipt`. A retry with the same key replays the receipt and files nothing new.
 */
export function feedbackRoutes(deps: FeedbackRouteDeps): Route[] {
  return [{
    method: 'POST',
    path: '/v1/feedback/reports',
    idempotent: true,
    principal: (ctx) => bearerPlayer(deps.sessions, ctx.headers),
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      return { status: 201, body: await deps.reports.file(playerId, parseProblemReport(ctx.body), deps.now()) };
    },
  }];
}
