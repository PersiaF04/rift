import type { ScreenState, StateCopy } from '../states/screenState.ts';
import { KIND_LABEL, parseDeepLink, type DeepLinkTarget, type NotificationKind } from './deepLinks.ts';

// S21 (E11.R1, E11.R4): in-app inbox mirroring every push, with one primary action ("Open").

export type InboxItem = {
  eventId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  deepLink: string;
  createdAt: string;
  read: boolean;
};

export type InboxState = ScreenState<readonly InboxItem[]>;

export const inboxCopy: StateCopy = {
  empty: { title: 'All clear', body: 'No new nudges. When a turn, verdict or Ledger lands, it shows here.' },
  loading: 'Loading your inbox',
  error: { title: "Your inbox didn't load", body: 'Nothing was lost.', action: 'Try again' },
  offline: { title: "You're offline", body: 'Showing cached inbox items saved on this phone.' },
};

export const inboxItemTarget = (item: InboxItem): DeepLinkTarget | null => parseDeepLink(item.deepLink);

export const unreadCount = (items: readonly InboxItem[]): number => items.filter((item) => !item.read).length;

export const selectDefaultItem = (items: readonly InboxItem[]): string | null =>
  (items.find((item) => !item.read) ?? items[0])?.eventId ?? null;

export const inboxRowLabel = (item: InboxItem): string =>
  `${KIND_LABEL[item.kind]}. ${item.title}. ${item.body}. ${item.read ? 'Read' : 'Unread'}.`;
