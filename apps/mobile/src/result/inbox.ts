import type { AppealItem, Household, InboxItem } from '../api/types.ts';
import { formatWeekday, t } from '../i18n/index.ts';
import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { routeForTarget } from '../notifications/deepLinks.ts';

export type InboxRow = {
  id: string; title: string; subtitle: string; actionLabel: string;
  target: { name: RouteName; params?: Params };
};
export type InboxGroup = { id: 'spotChecks' | 'swaps' | 'appeals' | 'notices'; title: string; rows: InboxRow[] };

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

export function groupInboxRows(items: readonly InboxItem[], appeals: readonly AppealItem[], household?: Household | null): InboxGroup[] {
  const nameOf = (id: string) => household?.members.find((m) => m.id === id)?.name ?? id;
  const groups: InboxGroup[] = [
    {
      id: 'spotChecks', title: t('inbox.groupSpotChecks'),
      rows: (household?.spotChecks ?? []).filter((c) => !c.confirmedBy && !c.questionedBy).map((c) => ({
        id: `spot:${c.proofId}`, title: `${c.chore} by ${c.by}`, subtitle: t('inbox.spotSubtitle'),
        actionLabel: t('inbox.actionReview'), target: { name: 'SpotCheck', params: { proofId: c.proofId } },
      })),
    },
    {
      id: 'swaps', title: t('inbox.groupSwaps'),
      rows: (household?.swaps ?? []).filter((s) => s.status === 'pending').map((s) => ({
        id: `swap:${s.id}`, title: `${nameOf(s.fromMemberId)} → ${nameOf(s.toMemberId)}`,
        subtitle: t('inbox.swapSubtitle', { day: formatWeekday(s.day) }),
        actionLabel: t('inbox.actionSwap'), target: { name: 'RotaWeek', params: { day: s.day } },
      })),
    },
    {
      id: 'appeals', title: t('inbox.groupAppeals'),
      rows: appeals.map((a) => ({
        id: `appeal:${a.appealId}`, title: a.riftTitle,
        subtitle: appealStatusLine(a).replace(`${a.riftTitle}: `, ''),
        actionLabel: t('inbox.actionResult'), target: { name: 'Result', params: { proofId: a.proofId, appealId: a.appealId } },
      })),
    },
    {
      id: 'notices', title: t('inbox.groupNotices'),
      rows: items.map((n) => ({
        id: `notice:${n.id}`, title: n.read ? n.title : t('inbox.unread', { title: n.title }),
        subtitle: n.body, actionLabel: t('inbox.actionOpen'), target: routeForTarget(n.target),
      })),
    },
  ];
  return groups.filter((g) => g.rows.length > 0);
}
