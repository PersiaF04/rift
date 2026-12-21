# Accessibility audit per screen (#90)

The static half runs in CI: `test/mobile/a11y-audit.test.mjs` walks every `.tsx` under `apps/mobile/src`, so a new screen joins the audit automatically. Paths are relative to `apps/mobile/src`. Contrast for text on surfaces is in `test/mobile/tokens.test.mjs`; the audit adds muted text and borders on the screen ground.

| Screen / part | Labels on interactive elements | Touch targets ≥44 | Type scale, no fixed sizes | Status / role for screen readers | Reduced motion |
| --- | --- | --- | --- | --- | --- |
| S1 Welcome, CameraPriming | Pass: kit `Button` labels, `screens/WelcomeScreen.tsx:29,31,36` | Pass: via `Button`, `ui/Button.tsx:46-47` | Pass: `Text` only | Pass: via `StateView` | n/a: no motion |
| Tutorial | Pass: `screens/TutorialScreen.tsx:35` | Pass: via `Button` | Pass | Pass: window announced, `system-window/SystemWindow.tsx:38,57-58` | Pass: `system-window/SystemWindow.tsx:27,36` |
| Stub screens (S2–S11) | Pass: `screens/StubScreen.tsx:34` | Pass: via `Button` | Pass | Pass: via `StateView` | n/a |
| S13 Household | Pass: kit `SwitchRow` label read once, `screens/HouseholdScreen.tsx:34` | **Fixed**: whole row is a 44pt+ `switch` control via `ui/SwitchRow.tsx:18-24,37` | Pass | **Fixed**: live note on Android plus `useAnnounce` on iOS, `ui/SwitchRow.tsx:16,28` | n/a |
| Gallery (dev) | Pass: `ui/gallery.tsx:30-40` | Pass: `ui/RankBadge.tsx:26`, `ui/SwitchRow.tsx:37` | Pass | **Fixed**: specimen window uses `modal={false}` and specimen `StateView`s use `announce={false}`, `ui/gallery.tsx:47,52` | Pass: via `SystemWindow` |
| `StateView` (all screens) | Pass: retry `Button`, `states/StateView.tsx:36` | Pass | Pass | **Fixed**: status role `alert`/`text`, spinner `progressbar`, live region plus `useAnnounce` on iOS, `states/StateView.tsx:24,27,32` | **Fixed**: spinner hidden under reduced motion, the Loading text stays, `states/StateView.tsx:22,31` |
| `Text`, `Button`, `SwitchRow` (kit) | Pass: role, label, state, `ui/Button.tsx:21-24`, `ui/SwitchRow.tsx:18-24` | Pass: `ui/Button.tsx:46-47`, `ui/SwitchRow.tsx:37` | Pass: `allowFontScaling`, no cap, `ui/Text.tsx:15,17` | Pass: titles are headers, `ui/Text.tsx:16`; switch note announced on change | n/a |
| **Device checks pending** | VoiceOver (iOS) and TalkBack (Android) runs per screen: not run, CI has no device | Hit areas measured on a phone: not run | Largest Dynamic Type (AX5, Android 200%) without clipping: not run; the gallery's 1.5× toggle is not a substitute | iOS announcements of state changes verified on a phone: not run | OS reduce-motion toggled on a phone: not run |

## Follow-ups (device runs, tracked on #90 / #235)

- Device runs: record VoiceOver (iOS) and TalkBack (Android) per screen.
- Largest Dynamic Type: screenshot AX5 and Android 200% on small and large phones and check nothing clips.
- Measure hit areas and toggle OS reduce-motion on a real phone.
