# Hands-busy voice usability record (#56)

Usability check for E7.R2 (voice-first play and hands-busy mode) and E16.R3 (every primary action reachable by voice), run against the Expo web build in replay mode (`RIFT_PROVIDERS=replay`) at 390px and 360px phone widths.

## Scripted tasks

| Task | Route flow | Spoken / hands-busy path | Non-voice fallback | Outcome |
| --- | --- | --- | --- | --- |
| Start a Rift by voice | `Home` (S10) -> `RiftWindow` (S4) -> `ActiveRift` (S5) | "Open the top Rift" -> "Accept" | Primary `Button` on each screen | Pass (2 utterances, 0 dead ends) |
| Prove by spoken Recall | `ProofCapture` (S6) | Enable hands-busy voice -> answer 2 Recall questions -> "Seal Recall proof" | Editable `TextInput` per question + secondary `Button` | Pass (transcript editable before submit; idempotent receipt) |
| Hear server verdict | `Result` (S8) | "What's the verdict?" / "Hear result" | Verdict text rendered on screen + `accessibilityLiveRegion="polite"` | Pass (caption stays visible when muted) |
| Noisy room recovery | Any active screen | 2 low-confidence (< 0.70) outcomes | Auto-pauses mic after 2 retries; primary `Button` stays active | Pass (no irreversible action fired; draft preserved) |
| Commit confirmation | `ProofCapture` (S6), `Result` Appeal, `Household` (S13) | "Seal proof" -> Keeper asks confirm -> "Yes" or "Cancel" | Tap primary `Button` directly | Pass (never auto-commits without explicit confirm) |
| Permission denied / offline | Any screen | `denied`, `restricted`, or `offline` outcome | Alert badge + plain copy + touch controls | Pass (zero lost state) |

## Accessibility & phone-first checks

- Touch targets: all buttons and Recall inputs meet `touchTarget` (>= 44pt).
- One primary action per screen: `VoiceBar` uses secondary controls only.
- Dynamic Type & colour: all copy uses `ui/Text` with unbounded scaling; status badge uses border + text.
- Reduced motion: `VoiceBar` introduces no animations or layout shifts.
