import type { ApiError, ApiResult, IdempotencyKey, ProblemReportReceipt } from '../api/types.ts';
import { isRedacted, redact, type Detector, type Frame, type Region } from '../lens/redact.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';

// E18.R4: in-app problem report. Screenshots pass through on-device redaction first; unredacted frames never leave the phone.
export type ScreenshotState = { kind: 'idle' } | { kind: 'capturing' } | { kind: 'ready'; frame: Frame; hidden: Region['kind'][] } | { kind: 'failed' };
export type ReportState = { kind: 'draft' } | { kind: 'sending' } | { kind: 'failed'; error: ApiError } | { kind: 'sent'; receipt: ProblemReportReceipt };

export async function captureScreenshot(capture: () => Promise<Frame>, detect: Detector): Promise<ScreenshotState> {
  try {
    const scan = await redact(await capture(), detect);
    return scan ? { kind: 'ready', frame: scan.frame, hidden: scan.redacted.map((r) => r.kind) } : { kind: 'failed' };
  } catch { return { kind: 'failed' }; }
}

export async function submitProblemReport(
  provider: RiftProvider,
  input: { description: string; screen?: string; screenshot?: Frame | null },
  key: IdempotencyKey,
): Promise<ApiResult<ProblemReportReceipt>> {
  const description = input.description.trim();
  if (!description) return { ok: false, error: { kind: 'invalid', message: 'Describe the problem before sending.' } };
  if (input.screenshot && !isRedacted(input.screenshot)) return { ok: false, error: { kind: 'invalid', message: 'Unredacted screenshot' } };
  return provider.submitProblemReport({ description, screen: input.screen, screenshotRef: input.screenshot?.id }, key);
}

export const canSend = (description: string, shot: ScreenshotState, report: ReportState): boolean =>
  description.trim().length > 0 && shot.kind !== 'capturing' && shot.kind !== 'failed' && report.kind !== 'sending' && report.kind !== 'sent';

const shotNote = (shot: ScreenshotState) =>
  shot.kind === 'idle' ? 'No screenshot attached.'
    : shot.kind === 'capturing' ? 'Redacting screenshot on this phone.'
    : shot.kind === 'failed' ? 'Screenshot redaction failed. Nothing was sent. Retry or remove it.'
    : shot.hidden.length ? `Screenshot redacted on this phone (hidden: ${shot.hidden.join(', ')}).`
    : 'Screenshot checked on this phone. Nothing private found.';

const shotActions: Record<ScreenshotState['kind'], string | undefined> = {
  idle: 'Attach redacted screenshot', capturing: undefined, failed: 'Retry redaction', ready: 'Remove screenshot',
};

type ReportStatus = { action?: string; note?: string; title?: string; busy?: boolean };

// An offline or invalid send keeps the report and says why; any other failure offers a plain retry.
const failedStatus = (error: ApiError): ReportStatus =>
  error.kind === 'offline' ? { action: 'Send report again', note: "You're offline. Your report didn't send." }
    : error.kind === 'invalid' ? { action: 'Send report', note: error.message }
    : { action: 'Try again', note: "Your report didn't send. Nothing was lost." };

const reportStatus = (report: ReportState): ReportStatus =>
  report.kind === 'draft' ? { action: 'Send report' }
    : report.kind === 'sending' ? { action: 'Sending report', busy: true }
    : report.kind === 'sent' ? { title: 'Report sent', note: report.receipt.hasScreenshot ? 'Sent with a redacted screenshot.' : 'Sent without a screenshot.' }
    : failedStatus(report.error);

export function reportView(shot: ScreenshotState, report: ReportState) {
  return { shotNote: shotNote(shot), shotAction: shotActions[shot.kind], ...reportStatus(report) };
}

export type ReportView = ReturnType<typeof reportView>;
