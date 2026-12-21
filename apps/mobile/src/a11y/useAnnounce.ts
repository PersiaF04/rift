import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

// Android announces `accessibilityLiveRegion`; iOS VoiceOver needs an explicit announcement.
export const useAnnounce = (msg: string | undefined, seq?: number) =>
  useEffect(() => { if (msg && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(msg); }, [msg, seq]);
