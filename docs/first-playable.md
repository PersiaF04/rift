# First playable: the M0 gate

The gate for milestone M0 (#16). An item is ticked only when it was seen working, with the evidence named. An item that is not ticked names what blocks it. Checked against `main` at `eafdc09`.

Status: **not passed.** The mobile shell, Lens redaction/proof gate (#146), Result + one-tap appeal (#163), Household/Rota/Invite/SpotCheck screens (#144), static a11y audit (#162), proof nonces + attestation port (#166), verification gate fixture harness (#167) and outbox relay core (#168) are in. Server modules beyond proof nonces, judging routes, rota/XP tables and races, the 1M seed, billing, rank-up ceremony, device checks and the fresh-reviewer run are not done yet.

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

The first screen today is S1 Welcome (`WelcomeScreen`, #143), step 1 of 3: "Real chores. Real proof." / "The Keeper opens Rifts where work is waiting in your rooms." / **Start**, with a secondary "Skip to the tutorial Rift". "Game" and "E to S" only show up on step 2, one tap later. That is the most likely miss for a reviewer on "what is it".

### Runs

| Date | Commit | Reviewer | What | Who | Tap | Result |
| --- | --- | --- | --- | --- | --- | --- |
| none yet | | | | | | Automated half passes; no fresh reviewer has run it |

## Issue #16: done when

- [ ] **Cold screenshots to a fresh reviewer pass.** Blocked: the automated half (`first-screen.test.mjs`) passes and a cold 390×844 @2× screenshot was captured at `eafdc09`, but no fresh reviewer run is recorded.
- [ ] **Persona agents click through the main flows.** Partly done: Player (Welcome → Tutorial → Home, Lens → RiftWindow → ActiveRift → ProofCapture → Judging → Result → RankUp → Home) and Housemate (Household → RotaWeek → SpotCheck, Invite) walkthroughs pass in `test/mobile/persona-flows.test.mjs` and on the Expo web export at `eafdc09`. Blocked: S3–S7, S9–S11 and S14–S16 are still `StubScreen` over replay data, with no live backend or signature moments (#14).
- [ ] **Every BRIEF.md acceptance check ticked with where it was seen.** Blocked: 0 of 7 fully ticked (below).

## BRIEF.md acceptance checks

- [ ] **`npm test` green, rules pure, modules unit-tested with injected I/O.** Partly done:
  - `npm test` is green.
  - Rules are tested as pure functions: `test/rules/rank.test.mjs`, `xp.test.mjs` (#141).
  - Injected I/O: `createServer({db, clock})` in `test/api/health.test.mjs` (#155), OpenTelemetry in `test/api/telemetry.test.mjs` (#164), proof nonces/attestation in `test/api/proof-nonce.test.mjs` (#166), outbox relay in `test/realtime/relay.test.mjs` (#168) and replay provider in `replay-provider.test.mjs` (#127).
  - Blocked: five of the six API modules (all except `proof` nonces/attestation) are still empty ports (#5).
- [ ] **Proof loop end to end in replay mode with seeded data.** Partly done:
  - Client loop runs end to end in replay mode: Lens redaction/proof gate (`test/mobile/lens.test.mjs`, #146), Result + one-tap appeal (`test/mobile/result-verdict.test.mjs`, #163) and persona walkthrough (`test/mobile/persona-flows.test.mjs`).
  - Proof fixture set and replay harness exist (`test/proof-eval/fixture.test.mjs`, #167).
  - Blocked: server proof intake/judging routes (#7, #8) and database seed are not built yet.
- [ ] **A retried proof or purchase webhook never double-awards.** Partly done:
  - Client half: retried proof (`#127`), appeal (`#163`) and house-chat opt-in (`#144`) replay the first receipt with fresh v4 UUID keys (`#126`).
  - Server nonces are single-use (`services/api/db/proof.sql`, `test/api/proof-nonce.test.mjs`, #166).
  - Blocked: server proof/award unique constraints (#5, #7) and the purchase webhook (#15).
- [ ] **Two concurrent rota claims or XP grants resolve to one.** Partly done: nonce consumption closes its race via conditional UPDATE (`concurrent consumers: exactly one wins`, #166), and client rota previews surface claim conflicts (`#144`). Blocked: no rota or XP tables yet, and `docs/isolation.md` is still open (#5, #6).
- [ ] **1M-player skewed seed with a recorded p95 for leaderboard and rota queries.** Blocked: there is no seed, leaderboard (#10) or rota query (#6).
- [ ] **Accessibility.** Partly done:
  - Screen-reader labels: `Button` and `Text` header roles; `SystemWindow` as a modal live region (#124).
  - Dynamic Type: `Text` scales with no cap; `touch targets are at least 44pt and line heights fit their text` (#123).
  - Reduced motion for the system window: `reduced motion never moves, scales or loops` (#123).
  - Static audit across every mobile screen: `test/mobile/a11y-audit.test.mjs` and `docs/a11y-audit.md` (#162), covering labels, 44pt targets, Dynamic Type and `StateView` roles/reduced motion (one open follow-up on the native iOS Household switch).
  - Blocked: the signature moments (#14), Household switch follow-up (#90), and device checks with VoiceOver and TalkBack (device only).
- [ ] **The 10-second test passes on cold screenshots of the first screen.** Partly done: the automated half passes (`test/mobile/first-screen.test.mjs`). Blocked: no fresh reviewer run yet (see "Runs").

## First playable loop (BRIEF.md 1–6)

- [ ] **1. The Keeper opens a Rift from what the camera sees.** Partly done: Lens scan, redaction and AR/flat device gates are in (`test/mobile/lens.test.mjs`, #146) and wired into the loop (`#129`). Blocked: native camera module needs a device to check (#13).
- [ ] **2. Clear it and capture redacted before/after proof.** Partly done: on-device redaction gate and before/after proof sealing (`test/mobile/lens.test.mjs`, #146) plus the audit sampler (`#142`). Blocked: native camera capture and solid-fill pixel redaction (#158) need a device to verify.
- [ ] **3. Proof is judged, with gate, housemate fallback and appeal.** Partly done: Result screen + one-tap appeal (`#163`), proof nonces/attestation port (`#166`), verification gate fixture harness (`#167`); rules coverage script fixed in `#153`. Blocked: server judging/appeal routes and `proof.ts` scoring rules (#7, #8, #139).
- [ ] **4. The server awards rank XP; a system window and rank-up play.** Partly done:
  - XP and rank rules (#141), `RankBadge`/`StatBar` (#161), `SystemWindow` motion/lifecycle (#123, #124), and outbox relay core (#168).
  - Blocked: the server award (`progression` module is empty, #5) and the rank-up ceremony (#14).
- [ ] **5. The household rota runs itself.** Partly done: mobile Household, RotaWeek, Invite and SpotCheck screens with claim-conflict preview (`#144`). Blocked: backend `households`/`quests-rota` modules and `rota.ts` rules (#6, #140).
- [ ] **6. A player can subscribe.** Blocked: #15.

## First-run checklist (BRIEF.md)

- [x] **One entry point:** S1 Welcome. Seen in `the shell has S1–S11 in order with unique names; the tutorial Rift belongs to S1` (#128, #143) and `first-screen.test.mjs`.
- [x] **One primary button per screen:** `every primary action leads to a screen that exists` (#128). `StubScreen` renders one `Button`; `WelcomeScreen` adds one secondary skip.
- [x] **Sample data instead of blank states:** `the quest board shows the recorded Rifts as sample previews` (#130).
- [x] **Designed error, offline and expired-link states:** error and offline on every screen (`#125`, `#128`); expired invite state on S15 Invite (`apps/mobile/src/screens/load.ts`, `#144`, verified in `persona-flows.test.mjs`).
- [x] **Progress for anything over about 1 s:** `loading always has words, plus a clamped percentage when progress is known` (#125).
- [x] **Step N of M in onboarding:** `onboarding shows step N of M and ends on camera priming` (#128).
- [ ] **The first Rift within a minute.** The tutorial Rift is one tap from the first screen: `the welcome flow walks its steps; finishing or skipping lands in the tutorial Rift` (#143). Blocked: no timed run yet, and a real Rift needs the Lens (#13) on a device.
