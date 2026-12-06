# First playable: the M0 gate

The gate for milestone M0 (#16). An item is ticked only when it was seen working, with the evidence named. An item that is not ticked names what blocks it. Checked against `main` at `6e8a19e`.

Status: **not passed.** The app shell, the designed states and the XP and rank rules are in. The camera, proof, server, rota and billing parts of the loop are not built yet.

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

- [ ] **Cold screenshots to a fresh reviewer pass.** Blocked: the protocol and automated half are in this PR, but no fresh reviewer run is recorded.
- [ ] **Persona agents click through the main flows.** Blocked: only S1 Welcome and the tutorial Rift are real screens (#143). S2–S11 are designed stubs (#128–#130). The Lens, proof and signature moments (#13, #14) are not built.
- [ ] **Every BRIEF.md acceptance check ticked with where it was seen.** 0 of 7 fully ticked (below).

## BRIEF.md acceptance checks

- [ ] **`npm test` green, rules pure, modules unit-tested with injected I/O.** Partly done:
  - `npm test` is green.
  - Rules are tested as pure functions: `test/rules/rank.test.mjs`, `xp.test.mjs` (#141).
  - Injected I/O: `createServer({db, clock})` in `test/api/health.test.mjs` (#155); replay provider in `replay-provider.test.mjs` (#127).
  - Blocked: the six API modules are empty ports (#5), so they have nothing to test yet.
- [ ] **Proof loop end to end in replay mode with seeded data.** Blocked:
  - Only the client half exists: `replay serves the recorded board and status with no backend` (#127).
  - Proof submission (#7) and the Lens (#13) are not built.
  - No seed exists yet.
- [ ] **A retried proof or purchase webhook never double-awards.** Partly done:
  - Client half: `a retried proof with the same key returns the first receipt, a new key a new one` (#127) and `each action gets a fresh v4 UUID key` (#126).
  - Blocked: the server unique constraints (#5 acceptance check 1 is open, #7) and the purchase webhook (#15).
- [ ] **Two concurrent rota claims or XP grants resolve to one.** Blocked: there are no tables yet, and `docs/isolation.md` is still open (#5 acceptance checks 1–2, #6).
- [ ] **1M-player skewed seed with a recorded p95 for leaderboard and rota queries.** Blocked: there is no seed, leaderboard (#10) or rota query (#6).
- [ ] **Accessibility.** Partly done:
  - Screen-reader labels: `Button` and `Text` header roles; `SystemWindow` as a modal live region (#124).
  - Dynamic Type: `Text` scales with no cap; `touch targets are at least 44pt and line heights fit their text` (#123).
  - Reduced motion for the system window: `reduced motion never moves, scales or loops` (#123).
  - Blocked: the signature moments (#14), and device checks with VoiceOver and TalkBack (device only).
- [ ] **The 10-second test passes on cold screenshots of the first screen.** Partly done: the automated half passes (`test/mobile/first-screen.test.mjs`). Blocked: no fresh reviewer run yet (see "Runs").

## First playable loop (BRIEF.md 1–6)

- [ ] **1. The Keeper opens a Rift from what the camera sees.** Blocked:
  - The Lens and camera are #13, and need a device to check.
  - The route exists: `the first playable loop runs from Lens to Home and back to a Rift` (#129).
- [ ] **2. Clear it and capture redacted before/after proof.** Blocked: #13. On-device redaction can only be checked on a device. The redaction audit sampler is in: `an audit row carries redaction metadata only, never frame or image data` (#142).
- [ ] **3. Proof is judged, with gate, housemate fallback and appeal.** Blocked:
  - #7 and #8.
  - #141's title names proof scoring, but no `proof.ts` is on `main`; the rules coverage script still points at it.
- [ ] **4. The server awards rank XP; a system window and rank-up play.** Partly done:
  - XP and rank rules (#141).
  - `SystemWindow` with its motion and lifecycle (#123, #124).
  - Blocked: the server award (#5 modules are empty) and the rank-up ceremony (#14).
- [ ] **5. The household rota runs itself.** Blocked: #6. No `rota.ts` is on `main`, although #141's title names it.
- [ ] **6. A player can subscribe.** Blocked: #15.

## First-run checklist (BRIEF.md)

- [x] **One entry point:** S1 Welcome. Seen in `the shell has S1–S11 in order with unique names; the tutorial Rift belongs to S1` (#128, #143) and `first-screen.test.mjs`.
- [x] **One primary button per screen:** `every primary action leads to a screen that exists` (#128). `StubScreen` renders one `Button`; `WelcomeScreen` adds one secondary skip.
- [x] **Sample data instead of blank states:** `the quest board shows the recorded Rifts as sample previews` (#130).
- [ ] **Designed error, offline and expired-link states.** Error and offline are done: `every screen has words for loading, error and offline` (#128), `every designed state has a spelled-out status and a title` (#125). Blocked: the expired-link state belongs to S15 invites, which are not in the M0 shell (#6).
- [x] **Progress for anything over about 1 s:** `loading always has words, plus a clamped percentage when progress is known` (#125).
- [x] **Step N of M in onboarding:** `onboarding shows step N of M and ends on camera priming` (#128).
- [ ] **The first Rift within a minute.** The tutorial Rift is one tap from the first screen: `the welcome flow walks its steps; finishing or skipping lands in the tutorial Rift` (#143). Blocked: no timed run yet, and a real Rift needs the Lens (#13) on a device.
