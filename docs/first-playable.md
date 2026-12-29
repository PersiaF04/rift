# First playable: the M0 gate

The gate for milestone M0 (#16). An item is ticked only when it was seen working, with the evidence named. An item that is not ticked names what blocks it. Re-checked 2026-12-22 against `main` at `94498b7`: test counts, the `progression` port and the `server.ts` routes were re-measured; other evidence and the screenshot stay at the commit named where cited.

### Evidence commits

Each ticked item below was seen at one of these commits. An item that names no commit was seen at the commit of its group.

| Evidence | Commit | How it was seen |
| --- | --- | --- |
| Ticked BRIEF.md check (retried proof or webhook never double-awards) and every ticked first-run item | `94498b7` | The named test suites passed in a local `npm test` run, measured locally, not from CI |
| Cold 390×844 @2× first-screen screenshot and persona walkthroughs on the Expo web export | `78bd08b` | Captured from the Expo web export (see "Runs") |

Status: **not passed.** Manhwa System UI (#421, #422, #430), signature moments (Rift opening, Proof seal, Rank-up, Reality Diff: #258, #301, #348), S6 ProofCapture (#282), S11 Status (#330), S18 Ledger (#297), S20 Friends (#355), S24 Privacy (#448), five of six API modules, Postgres proof intake & appeal `SERIALIZABLE` race suites (#446, #447, #458), Stripe & store billing idempotency (#181, #210, #440, #442, #466), worker model router (#238) and 1M-player skewed seed/in-process p95 baseline (#223, #305, #409) are in. Blocked by: fresh human reviewer run, `progression` API module & HTTP business routes, server `claimSlot` race test, live Postgres+Redis p95s, remaining stub screens (S3, S5, S7, S10, S14–S16), and device-only camera/a11y checks.

## The 10-second test (first screen)

Run it on every change to the first screen, and before showing the first playable.

1. **Automated half.** `node --test test/mobile/first-screen.test.mjs` checks that the first screen answers the three questions in the words the brief uses. Run it first; if it fails, stop.
2. **Cold screenshot at phone size** (390 × 844 pt, 2×, no browser chrome):
   ```sh
   cd apps/mobile && npx expo export --platform web --output-dir /tmp/rift-web
   python3 -m http.server 8765 -d /tmp/rift-web &
   google-chrome --headless=new --hide-scrollbars --window-size=390,844 --force-device-scale-factor=2 \
     --virtual-time-budget=8000 --screenshot=first-screen.png http://localhost:8765/
   ```
3. **Fresh reviewer.** Someone who has not seen RIFT, the brief or the repo gets the screenshot for 10 seconds, then answers in their own words:
   - What is it?
   - Who is it for?
   - What would you tap first?
4. **Pass** when all three match the brief:
   - What: a game that turns real chores into Rifts you prove you cleared.
   - Who: a player at home, with work waiting in their own rooms.
   - Tap: Start, the one primary action.

   Record the date, the commit, the reviewer and their answers verbatim under "Runs".

The first screen today is S1 Welcome (`WelcomeScreen`, #143, restyled to Manhwa System in #421/#430), step 1 of 3: "Real chores. Real proof." / "A real-life game: the Keeper opens Rifts where work is waiting in your rooms.", `Order`/`Focus` stat bars, glowing hero `RankMark` `E` ("Clear Rifts to climb."), **Start**, and a quiet "Skip to the tutorial Rift" link. "E to S" is named one tap later on step 2.

### Runs

| Date | Commit | Reviewer | What | Who | Tap | Result |
| --- | --- | --- | --- | --- | --- | --- |
| none yet | `94498b7` | | | | | Automated half passes (12/12 in `first-screen` + `persona-flows`). No Chrome in the sandbox, so no new screenshot was captured; the 390×844 @2× capture is stale at `78bd08b`. No fresh human reviewer has run it |

## Issue #16: done when

- [ ] **Cold screenshots to a fresh reviewer pass.** Blocked: the automated half (`first-screen.test.mjs`) passes and a cold 390×844 @2× Manhwa System screenshot was captured at `78bd08b`, but no fresh human reviewer run is recorded.
- [ ] **Persona agents click through the main flows.** Partly done: Player (Welcome → Tutorial → Home, Lens → RiftWindow → ActiveRift → ProofCapture → Judging → Result → RankUp → Home, plus Status/Ledger/Friends/Privacy) and Housemate (Household → RotaWeek → SpotCheck, Invite) walkthroughs pass in `test/mobile/persona-flows.test.mjs` and on the Expo web export at `78bd08b`. Blocked: S3 (`Lens`), S5 (`ActiveRift`), S7 (`Judging`), S10 (`Home`) and S14–S16 (`RotaWeek`, `Invite`, `SpotCheck`) are still `StubScreen` over replay data, with no live API business routes wired.
- [ ] **Every BRIEF.md acceptance check ticked with where it was seen.** Blocked: 1 of 7 fully ticked (below).

## BRIEF.md acceptance checks

- [ ] **`npm test` green, rules pure, modules unit-tested with injected I/O.** Partly done:
  - `npm test` is green at `94498b7`, measured locally, not from CI (1015 tests: 985 passed, 30 skipped without Postgres/Redis, 0 failed; the `@rift/rules` suite reports 60/60 at 100% lines/branches, up from 40 at `78bd08b`).
  - Rules are pure functions: `rank.ts`, `xp.ts`, `proof.ts` (#201/#275), `echoes.ts` (#198), `suggestions.ts` (#186), `stats.ts` (#253), `household.ts` (#194), `rest.ts`.
  - Five of six API modules (`households`, `learning`, `proof`, `quests-rota`, `social`), workers, notifier and realtime have injected-I/O unit tests.
  - Blocked: `services/api/src/modules/progression/index.ts` is still an empty port (#5). Re-checked at `94498b7`: still `Record<string, never>`.
- [ ] **Proof loop end to end in replay mode with seeded data.** Partly done:
  - Client loop runs end to end in replay mode with real S4/S6/S8/S9 screens (`test/mobile/lens.test.mjs` #146, `proof-capture.test.mjs` #282, `result-verdict.test.mjs` #163/#348, `persona-flows.test.mjs`).
  - Cross-layer replay bridge (`test/e2e/proof-integrity.test.mjs` #287) runs capture → redaction → nonce/attestation intake → replay judge (`test/proof-eval/score.test.mjs` #180) → `@rift/rules` XP award; worker router/anti-abuse are tested (#238, #311).
  - Blocked: `services/api/src/server.ts` only exposes `/healthz`, `/readyz` and `/flags` — no HTTP proof/verdict routes wired to seeded Postgres yet (#5, #7). Re-checked at `94498b7`: `ROUTES` is still those three.
- [x] **A retried proof or purchase webhook never double-awards.** Seen in:
  - Proof retries: client idempotency (`#127`, `persona-flows.test.mjs`), server intake `PRIMARY KEY (scope, key)` + `SERIALIZABLE` (`test/api/proof-submit.test.mjs` #227, `test/api/proof-xp-races.test.mjs` #447/#458), single-use nonces (`#166`, `#444`) and duplicate frame SHA-256 rejection (`#463`).
  - Purchase webhook retries: Stripe checkout/webhook idempotency & ordering (`test/api/stripe-billing.test.mjs` #210, `test/api/billing-webhook-ordering.test.mjs` #440), subscription `(provider, event_id)` dedupe (`test/api/billing-subscriptions.test.mjs` #442), single-owner `restorePurchases` (`#466`) and e2e billing journey (`test/e2e/billing-journey.test.mjs` #181).
- [ ] **Two concurrent rota claims or XP grants resolve to one.** Partly done: `docs/isolation.md` (#367) names every race's isolation level and unique-constraint backstop; `services/api/db/households.sql` defines `claims_one_active`; concurrent proof intake/nonce races (`test/api/proof-xp-races.test.mjs`, #447/#458) and appeal overturn XP award races (`test/api/appeal-store-pg.test.mjs`, #446) are tested at `SERIALIZABLE`. Blocked: server `claimSlot` implementation & concurrent rota-claim race test are not built yet (#6), and the Postgres XP award table awaits `progression` (#5).
- [ ] **1M-player skewed seed with a recorded p95 for leaderboard and rota queries.** Partly done: 1M-player skewed seed and recorded in-process p95s in `docs/perf/baseline.md` (`test/perf/perf.test.mjs`, #305), realtime leaderboard bench (`test/realtime/leaderboard-bench.test.mjs`, #223), and Postgres 1M-player seed script (`test/api/db-migrate-seed.test.mjs`, #409). Blocked: `docs/perf/baseline.md` only measures in-process index shapes; p95s against live Postgres + Redis with network RTT and lock contention are not recorded yet (#6, #10).
- [ ] **Accessibility.** Partly done:
  - Static audit across every mobile screen (`test/mobile/a11y-audit.test.mjs`, `docs/a11y-audit.md`, #162) with Household `SwitchRow` fixed; Dynamic Type uncapped (`#123`); voice action matrix (`#236`); web axe-core zero violations (`test/web/account-axe.test.mjs`).
  - Reduced-motion versions for `SystemWindow` and all signature moments (`RiftOpenAlert`, `ProofSeal`, `RankUpCeremony`, `RealityDiff`: #258, #301, #348).
  - Blocked: device runs with VoiceOver (iOS), TalkBack (Android), AX5/200% Dynamic Type and OS reduce-motion (`docs/a11y-audit.md`, #90 / #235).
- [ ] **The 10-second test passes on cold screenshots of the first screen.** Partly done: automated half passes (`test/mobile/first-screen.test.mjs`) and cold 390×844 @2× screenshot captured at `78bd08b`. Blocked: no fresh human reviewer run yet (see "Runs").

## First playable loop (BRIEF.md 1–6)

- [ ] **1. The Keeper opens a Rift from what the camera sees.** Partly done: Lens scan, scene classifier/tracker (#281, #347), redaction/AR gates (`test/mobile/lens.test.mjs`, #146) and S4 `RiftWindowScreen` (`RiftOpenAlert`). Blocked: native camera module needs a device to verify (#13) and S3 `Lens` is still `StubScreen`.
- [ ] **2. Clear it and capture redacted before/after proof.** Partly done: on-device redaction gate, S6 `ProofCaptureScreen` with offline upload queue (#282, #320), Reality Diff (#301) and audit sampler/worker (#142, #268, #316). Blocked: native camera capture and solid-fill pixel redaction (#158) need a device to verify.
- [ ] **3. Proof is judged, with gate, housemate fallback and appeal.** Partly done: `packages/rules/src/proof.ts` (#201/#275), S8 `ResultScreen` seal + one-tap appeal (#163, #348), server intake + Postgres appeals (`#227`, `#446`, `#447`), worker circuit-breaker router & anti-abuse (#238, #311), replay scorer (#180). Blocked: HTTP judging/appeal routes are not wired in `services/api/src/server.ts` (#7, #8).
- [ ] **4. The server awards rank XP; a system window and rank-up play.** Partly done: XP/rank/stat rules (#141, #253), Manhwa System `RankMark`/`StatRow`/`SystemAlert` (#421, #422), S9 `RankUpScreen` (`RankUpCeremony`) + procedural SFX (#437, #451), outbox relay & leaderboards (#168, #208). Blocked: `progression` API module is still empty (#5).
- [ ] **5. The household rota runs itself.** Partly done: mobile Household, RotaWeek, Invite and SpotCheck flows (#144), fairness rules/fixtures (#194), Postgres household/rota schema & membership/spot-checks/disputes (#313, #367, #394, #438). Blocked: server `claimSlot`/swap handlers (#6) and S14–S16 are still `StubScreen`.
- [ ] **6. A player can subscribe.** Partly done: Stripe test-mode checkout/webhooks (#210, #440), subscription store & restore (#442, #466), e2e billing journey (#181), mobile `SubscriptionScreen` & two-tap cancel (#401, #403), web account area (#462). Over HTTP the app's paywall shows the offer read-only, with no Subscribe or Restore, until live billing is wired (`apps/mobile/src/billing/mode.ts`, #517); the sandbox store runs only under `RIFT_PROVIDERS=replay`. Blocked: live HTTP subscription routes and sandbox store credentials/device check (#15).

## First-run checklist (BRIEF.md)

- [x] **One entry point:** S1 Welcome. Seen in `the shell has S1–S11 in order with unique names; the tutorial Rift belongs to S1` (#128, #143) and `first-screen.test.mjs`.
- [x] **One primary button per screen:** `every primary action leads to a screen that exists` (#128). `StubScreen` renders one `Button`; `WelcomeScreen` adds one quiet skip link.
- [x] **Sample data instead of blank states:** `the quest board shows the recorded Rifts as sample previews` (#130).
- [x] **Designed error, offline and expired-link states:** error and offline on every screen (`#125`, `#128`); expired invite state on S15 Invite (`apps/mobile/src/screens/load.ts`, `#144`, verified in `persona-flows.test.mjs`).
- [x] **Progress for anything over about 1 s:** `loading always has words, plus a clamped percentage when progress is known` (#125).
- [x] **Step N of M in onboarding:** `onboarding shows step N of M and ends on camera priming` (#128).
- [ ] **The first Rift within a minute.** The tutorial Rift is one tap from the first screen: `the welcome flow walks its steps; finishing or skipping lands in the tutorial Rift` (#143). Blocked: no timed run yet, and a real Rift needs the Lens (#13) on a device.
