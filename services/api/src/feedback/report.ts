import type { Db } from '../db/ports.ts';
import { HttpError } from '../http/router.ts';

/** The app's `ProblemReportSubmission` and `ProblemReportReceipt` (`apps/mobile/src/api/types.ts`). */
export type ProblemReportInput = { description: string; screen?: string; screenshotRef?: string };
export type ProblemReportReceipt = { reportId: string; hasScreenshot: boolean };

const INVALID = 'description must be non-blank text; screen and screenshotRef are optional text';
const invalid = (): never => { throw new HttpError(422, 'invalid_problem_report', INVALID); };

/** An optional text field, trimmed; blank is absent and any other type is a 422. */
function optionalText(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  return typeof v === 'string' ? v.trim() || undefined : invalid();
}

/** Validates a client body; a blank description or a non-string field is a 422 `invalid_problem_report`. */
export function parseProblemReport(body: unknown): ProblemReportInput {
  const b = (body ?? {}) as { description?: unknown; screen?: unknown; screenshotRef?: unknown };
  const description = optionalText(b.description) ?? invalid();
  const screen = optionalText(b.screen);
  const screenshotRef = optionalText(b.screenshotRef);
  return { description, ...(screen ? { screen } : {}), ...(screenshotRef ? { screenshotRef } : {}) };
}

export interface ProblemReportStore {
  /** Files one report for the player and returns the app's receipt. */
  file(playerId: string, input: ProblemReportInput, at: number): Promise<ProblemReportReceipt>;
}

/** Postgres store on `problem_reports`: one INSERT, no read-then-write, so READ COMMITTED is enough. */
export function createPgProblemReports(db: Db, newId: () => string): ProblemReportStore {
  return {
    async file(playerId, input, at) {
      const id = newId();
      await db.query(
        `INSERT INTO problem_reports (id, player_id, description, screen, screenshot_ref, created_at)
         VALUES ($1, $2, $3, $4, $5, to_timestamp($6::float8 / 1000))`,
        [id, playerId, input.description, input.screen ?? null, input.screenshotRef ?? null, at]);
      return { reportId: id, hasScreenshot: input.screenshotRef !== undefined };
    },
  };
}
