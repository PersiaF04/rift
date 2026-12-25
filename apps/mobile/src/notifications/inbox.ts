import type { InboxItem, NotificationKind } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { notificationKinds, routeForTarget, type DeepLinkDestination } from './deepLinks.ts';

// S21 (E11.R1, E11.R4): selection, unread count and screen-reader labels for the push-mirror inbox.

export const kindLabel = (kind: NotificationKind): string =>
  notificationKinds.find((k) => k.kind === kind)?.label ?? kind;

export const unreadCount = (items: readonly InboxItem[]): number => items.filter((item) => !item.read).length;

// The first unread item is selected by default so "Open" goes to what is new.
export const selectDefaultItem = (items: readonly InboxItem[]): string | null =>
  (items.find((item) => !item.read) ?? items[0])?.id ?? null;

// Keeps a still-present selection, otherwise falls back to the default.
export const resolveSelection = (items: readonly InboxItem[], selectedId: string | null): string | null =>
  selectedId && items.some((i) => i.id === selectedId) ? selectedId : selectDefaultItem(items);

export function inboxRowLabel(item: InboxItem, selected: boolean): string {
  const row = `${kindLabel(item.kind)}. ${t(item.read ? 'inbox.itemLabel' : 'inbox.itemLabelUnread', { title: item.title, body: item.body })}`;
  return selected ? t('inbox.selected', { label: row }) : row;
}

export const unreadSummary = (items: readonly InboxItem[]): string => {
  const n = unreadCount(items);
  return n === 0 ? t('inbox.allRead') : t('inbox.unreadCount', { count: n });
};

// The one action a notice row carries: open the item's own deep-link target.
export function rowAction(item: InboxItem): { label: string } & DeepLinkDestination {
  return { label: t('route.Inbox.primary'), ...routeForTarget(item.target) };
}
