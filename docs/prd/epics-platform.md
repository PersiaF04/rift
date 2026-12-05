# Epics E11–E20: product platform

## E11 Notifications and reminders
Outcome: the right nudge at the right time, never nagging.
- R1 Push (APNs, FCM) through the notifier worker; in-app inbox mirrors every push.
- R2 Kinds: rota turn, Rift waiting, proof judged, appeal outcome, rank-up, Ledger ready, duel result.
- R3 Quiet hours, per-kind toggles, weekly cap; smart send time from the player's energy pattern.
- R4 Deep links open the exact screen (Rift, proof, Ledger).
Done: idempotent sends (one push per event id); deep-link tests; quiet hours respected in tests.

## E12 Subscriptions and billing
Outcome: a fair free tier and a paid tier, one entitlement model on every platform.
- R1 Free: solo play, one household, core quests. Paid: Ledger webtoon, unlimited households, Rank Trials history, advanced stats.
- R2 Stripe Checkout (test mode) on web; StoreKit and Play Billing on mobile through one subscription layer; server-side entitlements.
- R3 Webhooks idempotent; grace periods; restore purchases; cancel in two taps.
- R4 Paywall designed honestly: no dark patterns, clear price, trial terms.
Done: webhook replay never double-grants; entitlement tests per state; paywall passes copy review.

## E13 Web
Outcome: the web is the front door and the share surface.
- R1 Landing with the real product (screens from the running app), waitlist, press kit.
- R2 Account: sign in, manage subscription, export and delete data.
- R3 The Domain viewer: a player's or household's progress in the browser.
- R4 Shared Ledgers: public links with expiry and privacy controls.
- R5 Legal: terms, privacy, cookie choices (decline by default), data inventory summary.
Done: Lighthouse and axe pass; shared Ledger opens logged out; slop checklist passes.

## E14 Privacy, safety and data rights
Outcome: players trust RIFT with their rooms.
- R1 `docs/data-inventory.md` current; zero-retention AI tiers only.
- R2 Export everything (JSON + images) and delete account (hard delete within 30 days, tombstones for audit).
- R3 Redaction audit: sample checks on device output; failure metrics.
- R4 Report and block (E10); moderation of shared Ledger images.
- R5 Security: passkeys, attestation, rate limits, secrets in the store, dependency scanning.
Done: export/delete tested end to end; threat model doc reviewed by Codex.

## E15 Design system and signature moments
Outcome: a unique, original look that is consistent and accessible.
- R1 Direction picked by Persia (#11) through the web-design skill; tokens in `DESIGN.md` (type, OKLCH colour roles, 4px spacing, radii, motion, sound, haptics).
- R2 Component library on the tokens: system window, button, sheet, list row, stat bar, rank badge, toast, empty state, error state.
- R3 Signature moments, frame by frame with sound and haptics: Rift opening, proof seal, rank-up, Reality Diff, Ledger reveal; each with a reduced-motion version.
- R4 Sound design: original SFX set, mix levels, mute respects the system.
- R5 Critique passes against `docs/design/standard`-style rubric after each milestone.
Done: storybook-style gallery of every component and state; reduced-motion parity; contrast checked.

## E16 Accessibility and localisation
- R1 Screen-reader labels on every control; focus order; Dynamic Type to the largest size without clipping.
- R2 Colour never the only signal; captions for every sound with meaning.
- R3 Voice-first path for every primary action.
- R4 i18n framework with English first; dates, numbers, plurals localised.
Done: accessibility audit per screen (Devin); VoiceOver and TalkBack runs recorded.

## E17 Platform and operations
- R1 Modular monolith API, outbox, queue, workers, realtime (#5, #7, #10).
- R2 Observability: OpenTelemetry traces, logs, metrics; an SLO per journey (open Rift, submit proof, rank-up) on p99 with burn-rate alerts.
- R3 CI/CD: preview builds per PR (EAS for mobile, preview deploys for web and API); migrations reviewed; feature flags.
- R4 Load: production-sized seed (1M players, skewed households); recorded p95s; capacity plan.
- R5 Backups and restore drill; runbooks for vendor outage, queue backlog, cost spike.
Done: SLO dashboards live; restore drill recorded; load test numbers in `docs/perf/`.

## E18 Quality and usability
- R1 Unit tests per module with injected I/O; few end-to-end tests (Maestro for mobile, Playwright for web).
- R2 Usability passes by Devin on every milestone: scripted tasks with time and clicks, a 10-second test, persona agents (grinder, house lead, housemate, returning player).
- R3 Findings filed as issues with screenshots, ranked; fixes land before the milestone closes.
- R4 Beta feedback loop: in-app "report a problem" with a screenshot (redacted).
Done: each milestone's usability report in `docs/design/usability/`.

## E19 Analytics and experiments
- R1 Privacy-preserving event schema (no images, no free text); consent first.
- R2 Funnels: install to first clear, household creation to week-2 rota, paywall views to subscription.
- R3 Feature flags and simple A/B for onboarding copy and Rift suggestions.
Done: metric dashboard for the PRD success metrics.

## E20 Launch
- R1 App Store and Play listings: screenshots from the real app, preview video, privacy labels.
- R2 TestFlight and Play internal track; beta cohort of 50.
- R3 Launch checklist: legal, support inbox, status page, crash-free target, rollback plan.
- R4 Build-in-public updates weekly (`docs/market/updates.md`).
Done: builds on both tracks; checklist ticked.
