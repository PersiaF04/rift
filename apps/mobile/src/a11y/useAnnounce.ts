import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { nextAnnouncement, shouldAnnounce } from './announce.ts';

type Options = { onMount?: boolean; announce?: (message: string) => void; os?: string };

// Announces live-region changes to VoiceOver on iOS; Android uses accessibilityLiveRegion.
export function useAnnounce(
  message: string | undefined,
  { onMount = false, announce = AccessibilityInfo.announceForAccessibility, os = Platform.OS }: Options = {},
) {
  const previous = useRef<string | undefined>(onMount ? undefined : message);
  useEffect(() => {
    const next = nextAnnouncement(previous.current, message);
    previous.current = message;
    if (next && shouldAnnounce(os)) announce(next);
  }, [message, announce, os]);
}
