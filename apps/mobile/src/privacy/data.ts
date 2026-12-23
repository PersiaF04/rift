import type { ApiError, ApiResult, IdempotencyKey } from '../api/types.ts';

// S24 (E14.R2): see what RIFT holds, export everything (JSON + images),
// and delete the account with typed confirmation (hard delete within 30 days, tombstones for audit).
export const DELETE_CONFIRM_PHRASE = 'DELETE';

export type PrivacySummary = { profile: string; redactedProofCount: number; householdName?: string; auditRowCount: number };
export type DataExportReceipt = { exportId: string; expiresAt: string; formats: readonly ('json' | 'images')[] };
export type DeleteReceipt = { scheduledAt: string; hardDeleteBy: string };
export type ActionView = { title?: string; note?: string; action?: string; busy?: boolean };

export interface PrivacyActions {
  exportData(key: IdempotencyKey): Promise<ApiResult<DataExportReceipt>>;
  deleteAccount(key: IdempotencyKey): Promise<ApiResult<DeleteReceipt>>;
}

export function dataSummaryLines(s: PrivacySummary): string[] {
  return [
    `Profile: ${s.profile}`,
    `Proofs: ${s.redactedProofCount} redacted (unredacted frames never leave this phone)`,
    s.householdName ? `Household: ${s.householdName}` : 'Household: none',
    `Redaction audit rows: ${s.auditRowCount} (metadata only)`,
  ];
}

export type SummaryRow = { label: string; value: string; note?: string };

// The same facts as dataSummaryLines, split into label and value so the screen can lay them out as a record.
export function dataSummaryRows(s: PrivacySummary): SummaryRow[] {
  return [
    { label: 'Profile', value: s.profile },
    { label: 'Proofs', value: `${s.redactedProofCount} redacted`, note: 'Unredacted frames never leave this phone.' },
    { label: 'Household', value: s.householdName ?? 'None' },
    { label: 'Redaction audit', value: `${s.auditRowCount} rows`, note: 'Metadata only.' },
  ];
}

export type ExportState =
  | { kind: 'idle' }
  | { kind: 'exporting'; progress: number }
  | { kind: 'ready'; receipt: DataExportReceipt }
  | { kind: 'failed'; error: ApiError };

export const clampProgress = (pct: number) => Math.max(0, Math.min(100, Math.round(pct)));
export const afterExport = (r: ApiResult<DataExportReceipt>): ExportState =>
  r.ok ? { kind: 'ready', receipt: r.value } : { kind: 'failed', error: r.error };

export function exportView(e: ExportState): ActionView {
  switch (e.kind) {
    case 'idle': return { action: 'Export my data', note: 'Downloads your profile, history and redacted proof images as JSON + images.' };
    case 'exporting': return { action: `Exporting (${clampProgress(e.progress)}%)`, note: 'Preparing your JSON and redacted images.', busy: true };
    case 'ready': return { title: 'Export ready', note: `${e.receipt.formats.join(' + ')} export ${e.receipt.exportId} expires ${e.receipt.expiresAt.slice(0, 10)}.` };
    case 'failed': return e.error.kind === 'offline'
      ? { action: 'Export my data', note: "You're offline. Export starts when you are back online." }
      : { action: 'Try again', note: "The export didn't start. Nothing was lost." };
  }
}

export const canConfirmDelete = (typed: string): boolean => typed.trim() === DELETE_CONFIRM_PHRASE;

export type DeleteState =
  | { kind: 'closed' }
  | { kind: 'confirming'; typed: string }
  | { kind: 'deleting' }
  | { kind: 'scheduled'; receipt: DeleteReceipt }
  | { kind: 'failed'; typed: string; error: ApiError };

export const typedPhrase = (d: DeleteState): string | null => (d.kind === 'confirming' || d.kind === 'failed' ? d.typed : null);
// The delete button opens the confirmation when closed, then arms only once the phrase is typed.
export const canPressDelete = (d: DeleteState): boolean => d.kind === 'closed' || canConfirmDelete(typedPhrase(d) ?? '');

export const afterDelete = (r: ApiResult<DeleteReceipt>, typed: string): DeleteState =>
  r.ok ? { kind: 'scheduled', receipt: r.value } : { kind: 'failed', typed, error: r.error };

export function deleteView(d: DeleteState): ActionView {
  switch (d.kind) {
    case 'closed': return { action: 'Delete account', note: 'Hard deletes within 30 days. Audit tombstones remain.' };
    case 'confirming': return { title: `Type ${DELETE_CONFIRM_PHRASE} to confirm`, action: 'Confirm deletion',
      note: 'Your account and proofs are hard deleted within 30 days; audit tombstones remain.' };
    case 'deleting': return { title: 'Scheduling deletion', action: 'Deleting account', busy: true };
    case 'scheduled': return { title: 'Deletion scheduled', note: `Hard delete by ${d.receipt.hardDeleteBy.slice(0, 10)}. Audit tombstones remain.` };
    case 'failed': return d.error.kind === 'offline'
      ? { title: `Type ${DELETE_CONFIRM_PHRASE} to confirm`, action: 'Confirm deletion', note: "You're offline. Deletion wasn't scheduled." }
      : { title: `Type ${DELETE_CONFIRM_PHRASE} to confirm`, action: 'Try again', note: "Deletion didn't schedule. Nothing was lost." };
  }
}
