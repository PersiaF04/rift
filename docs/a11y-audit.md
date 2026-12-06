# Accessibility audit per screen (#90)

The static half runs in CI: `test/mobile/a11y-audit.test.mjs` walks every `.tsx` under `apps/mobile/src`, so a new screen joins the audit automatically. Paths are relative to `apps/mobile/src`. Contrast for text on surfaces is in `test/mobile/tokens.test.mjs`; the audit adds muted text and borders on the screen ground.

| Screen / part | Labels on interactive elements | Touch targets ≥44 | Type scale, no fixed sizes | Status / role for screen readers | Reduced motion |
| --- | --- | --- | --- | --- | --- |
| S1 Welcome, CameraPriming | Pass: kit `Button` labels, `screens/WelcomeScreen.tsx:29,31,36` | Pass: via `Button`, `ui/Button.tsx:46-47` | Pass: `Text` only | Pass: via `StateView` | n/a: no motion |
| Tutorial | Pass: `screens/TutorialScreen.tsx:35` | Pass: via `Button` | Pass | Pass: window announced, `system-window/SystemWindow.tsx:38,57-58` | Pass: `system-window/SystemWindow.tsx:27,36` |
| Stub screens (S2–S11) | Pass: `screens/StubScreen.tsx:34` | Pass: via `Button` | Pass | Pass: via `StateView` | n/a |
| S13 Household | Pass: `Switch` label, `screens/HouseholdScreen.tsx:42` | **Fail (follow-up)**: native iOS switch is 31pt high, nothing declared | Pass | Partial: live note, `screens/HouseholdScreen.tsx:40` (Android only) | n/a |
| Gallery (dev) | Pass: `ui/gallery.tsx:28-34` | Pass: `ui/RankBadge.tsx:26` | Pass | **Fixed**: the specimen window trapped VoiceOver, now `modal={false}`, `ui/gallery.tsx:42` | Pass: via `SystemWindow` |
| `StateView` (all screens) | Pass: retry `Button`, `states/StateView.tsx:33` | Pass | Pass | **Fixed**: status had no role; now `alert` for error/offline, `text` otherwise, spinner is a `progressbar`, `states/StateView.tsx:24,29` | **Fixed**: spinner hidden under reduced motion, the Loading text stays, `states/StateView.tsx:20,28` |
| `Text`, `Button` (kit) | Pass: role, label, disabled state, `ui/Button.tsx:21-24` | Pass: `ui/Button.tsx:46-47` | Pass: `allowFontScaling`, no cap, `ui/Text.tsx:15,17` | Pass: titles are headers, `ui/Text.tsx:16` | n/a |
| **Device checks pending** | VoiceOver (iOS) and TalkBack (Android) runs per screen: not run, CI has no device | Hit areas measured on a phone: not run | Largest Dynamic Type (AX5, Android 200%) without clipping: not run; the gallery's 1.5× toggle is not a substitute | iOS announcements of state changes: not run | OS reduce-motion toggled on a phone: not run |

## Follow-ups (structural, tracked on #90)

- Household switch: make the whole row the control (role `switch`, checked state, 44pt row) so the hit area is big enough and the label is read once.
- `accessibilityLiveRegion` only works on Android. VoiceOver needs `AccessibilityInfo.announceForAccessibility` when a `StateView` or the Household note changes, through one shared hook.
- Device runs: record VoiceOver and TalkBack per screen and screenshot the largest text size on small and large phones.
