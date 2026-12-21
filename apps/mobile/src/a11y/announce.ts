// accessibilityLiveRegion works on Android; iOS VoiceOver needs explicit announcements.
export const shouldAnnounce = (os: string): boolean => os === 'ios';

// Deduplicates consecutive identical messages and ignores blank strings.
export function nextAnnouncement(previous: string | undefined, current: string | undefined): string | null {
  const next = current?.trim();
  if (!next) return null;
  return next === previous?.trim() ? null : next;
}
