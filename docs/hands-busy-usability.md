# Hands-busy usability record (#56)

Records voice-first play and hands-busy mode verification (E7.R2, E16.R2, E16.R3).
Tests run deterministically against `ReplayProvider` with injected speech ports (`test/mobile/voice-commands.test.mjs`, `test/mobile/voice-session.test.mjs`, `test/mobile/voice-ui.test.mjs`).

## Scenarios verified

| Scenario | Spoken path | Outcome | Notes |
| --- | --- | --- | --- |
| Every primary action by voice | Spoken button label, alias, or `"next"` / `"go"` on S1–S13 + Tutorial | Pass | Verified across all 14 routes, Welcome pages 1–3, CameraPriming, and Tutorial steps 1–4; later-step aliases blocked during intermediate tutorial steps. |
| Start Rift → 2-question Recall → Verdict | `"accept"` → `"recall"` → `"repeat"` → answer 1 → answer 2 | Pass | Keeper speaks Rift prompt, asks both Recall questions, honours `"repeat"`, submits `kind: 'recall'` with nonce + v4 idempotency key, and speaks the server XP verdict. |
| Rejected proof → Voice appeal | `"accept"` → `"recall"` → 2 answers → `"appeal"` | Pass | Rejection reason spoken calmly; `"appeal"` submits with client v4 idempotency key and speaks the receipt id. |
| Live captions when muted | Muted `createCaptionedSpeechOut` + `VoiceBar` live region | Pass | Every spoken Keeper line is emitted to on-screen captions (`accessibilityLiveRegion="polite"`), even when audio is muted. |
| Empty board, offline, mic denied | Replay `empty` / `offline` / `{ ok: false, error: 'denied' }` | Pass | Reaches designed `empty`, `offline`, and `error` states with plain tap-fallback captions; no silent hang. |
| Idempotent retry | Repeated `acceptActive()` on same Rift | Pass | Reuses the same client-generated v4 UUID idempotency key. |
| Noisy / mid-confidence / irreversible commands | `routeVoice` in `test/mobile/voice-route.test.mjs` | Pass (pure function) | Confidence under 0.7 never acts; 0.7–0.85 and appeal, Seal, claim, spot-check, paywall and report always ask; only a clear "yes" confirms, a timeout declines. Not yet wired into `VoiceBar` or the session (follow-up PRs: native speech adapter, per-screen mounting). |

## Accessibility & layout checks

- `VoiceBar` uses kit `Button` and `Text` only; passes `test/mobile/a11y-audit.test.mjs` (≥44pt touch targets, Dynamic Type scaling, WCAG AA contrast, border-weight + text state signal rather than colour alone).

## Device checks pending

- Small (375×667) and large (430×932) phone visual layout check in browser preview: pending interactive UI test.
- Real-microphone recognition accuracy in a noisy kitchen/commute (iOS Speech / Android SpeechRecognizer): not run, CI has no hardware mic.
- Physical-device VoiceOver (iOS) and TalkBack (Android) announcement timing for `VoiceBar` live captions: not run in CI.
