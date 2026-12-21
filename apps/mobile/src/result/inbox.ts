import type { AppealItem } from '../api/types.ts';

// S21 Inbox lines for appeal status: open, overturned (with XP and reason), or upheld (with reason).
export function appealStatusLine(item: AppealItem): string {
  if (item.status === 'open') return `${item.riftTitle}: Appeal open, waiting for review`;
  if (item.status === 'overturned') {
    const xp = item.xpAwarded ? `, +${item.xpAwarded} XP` : '';
    return `${item.riftTitle}: Appeal overturned${xp}${item.reason ? ` — ${item.reason}` : ''}`;
  }
  return `${item.riftTitle}: Appeal upheld${item.reason ? ` — ${item.reason}` : ''}`;
}

export const inboxLines = (items: AppealItem[]): string[] => items.map(appealStatusLine);
export const topAppealProofId = (items: readonly AppealItem[]): string | undefined => items[0]?.proofId;
