# Epics E1–E10: the game

Each epic: the outcome, the requirements (R), and how we know it's done. Issues reference `E<n>.R<m>`.

## E1 Onboarding and accounts
Outcome: a new player clears a first Rift within two minutes and has an account they can't lose.
- R1 Welcome in three screens max, "step N of M", one primary button each; skip to play.
- R2 Camera permission primed with a real reason screen; denial leads to the non-camera flow, never a dead end.
- R3 First Rift is a tutorial Rift on the player's own desk; teaches by playing, not by slides.
- R4 Accounts: passkeys, Sign in with Apple, Google; anonymous play first, account claimed after the first clear without losing progress.
- R5 Age gate (13+) and region; terms and privacy acceptance recorded with version.
- R6 Profile: handle, avatar (generated from rank, no face upload required), timezone, energy pattern.
Done: median install-to-first-clear under 2 min in the usability pass; zero dead ends with permissions denied.

## E2 The Lens and Rift opening
Outcome: the camera reads a real surface and the Keeper opens a Rift over it.
- R1 Lens view with on-device scene understanding (desk, sink, floor, bed, shelf) and a confidence score.
- R2 On-device redaction of faces, screens, documents before any frame leaves; failure blocks upload (#13).
- R3 Rift opening moment anchored to the surface (AR where supported, 2D overlay otherwise).
- R4 Device gates: a non-AR flow for unsupported phones and for players who refuse the camera.
- R5 Rift suggestions ranked by what's waiting, energy and rota turn; max three at once.
Done: Rift opens on 5 seeded room photos in replay mode; redaction tests on a fixture set; non-AR flow passes the same usability script.

## E3 Proof and judging
Outcome: proof that is hard to fake, fair to judge and easy to appeal.
- R1 Before/after capture with server nonce and App Attest / Play Integrity.
- R2 Proof kinds: camera, linked service (LeetCode, GitHub, Goodreads-style imports), housemate tap, spoken Recall check.
- R3 Judging: on-device first, cloud model on doubt, verification gate per task type (#7, #8).
- R4 Pending state when a vendor fails; never a rejection for an outage.
- R5 Appeal in one tap; appeal queue for housemates or a council of models; outcome explained.
- R6 Anti-abuse: duplicate image detection, replayed proofs, time-travel (EXIF and nonce mismatch).
Done: idempotency and race tests; appeal flow usability-tested; false approvals measured per type.

## E4 Progression: XP, ranks and Rank Trials
Outcome: rank feels earned and visible.
- R1 XP by task type, effort and proof strength; rules in `packages/rules` only.
- R2 Ranks E, D, C, B, A, S; each gated by a Rank Trial (a harder, mixed challenge set by the Keeper).
- R3 Stats (Discipline, Focus, Order, Knowledge, Vitality) grow from task kinds; shown on the status window.
- R4 Rest days pay a small XP; no streak loss ever; a "return" bonus after a lapse.
- R5 Rank-up ceremony (E15) on the server's award event only.
Done: rules property-tested; a seeded player goes E to C through fixtures with the expected XP.

## E5 Quest library
Outcome: every kind of grind fits.
- R1 Chores: catalogue by room with effort weights; custom chores with photos.
- R2 Coding: LeetCode-style problems via linked account or proof of accepted submission; system design mocks with a rubric.
- R3 Reading: books and chapters with a spoken Recall check (Keeper asks 2 questions).
- R4 Custom quests with proof kind chosen from what the gate allows.
- R5 Daily and weekly quest boards; energy-aware (low-energy day offers small Rifts).
Done: each quest kind runs end to end in replay mode.

## E6 Households and the rota
Outcome: a fair rota that runs itself.
- R1 Create a household; invite by link or QR; roles (lead, member).
- R2 Weekly rota fair by effort (not count); rules in `packages/rules` (#4, #6).
- R3 Claims, swaps (with acceptance), cover requests, holidays.
- R4 Spot-checks: random housemate confirmation on a sample of proofs.
- R5 Disputes: raise, evidence, vote or lead decision; logged.
- R6 House chat presence: the Keeper posts rota and results to the house group chat (Telegram/WhatsApp link) on opt-in.
Done: concurrent claims resolve to one (named isolation); a 5-person seeded house runs 4 weeks with fairness within 10% effort.

## E7 The Keeper
Outcome: a voice with character that runs the game, never a chatbot.
- R1 System window voice guide (blunt, short, second person); a style guide with 50 approved lines.
- R2 Voice-first play: speak to start, prove (Recall), and hear results; hands-busy mode.
- R3 Keeper messages are templated with model fill only where safe; no free advice on health, money or relationships.
- R4 Quiet hours and tone settings (strict, encouraging).
Done: copy review against the style guide; voice flow usability-tested with hands busy.

## E8 The weekly Ledger
Outcome: Sunday night, your real week comes back as a webtoon.
- R1 Panels generated from real events (cleared Rifts, rank changes, house wins); redacted images only.
- R2 Keeper narration; impact lettering on the biggest moment.
- R3 Vertical scroll reader in app; share link to web (E13) with privacy controls.
- R4 Generation off the critical path (workers), cached, cost-capped.
Done: Ledger for 3 seeded players renders under the cost ceiling; share link opens on web.

## E9 Echoes
Outcome: your history grows into something you can see.
- R1 Echoes: original collectible marks earned from patterns (e.g. 10 dawn clears, a full rota week).
- R2 Echo gallery in profile; each Echo shows the real moments that made it.
- R3 Rules data-driven, tested; no paid Echoes.
Done: 20 Echoes defined and tested against seeded histories.

## E10 Social
Outcome: accountability with friends, without toxicity.
- R1 Friends by handle or link; privacy levels per friend.
- R2 Leaderboards: household and friends only (no global v1), weekly reset, fed from the outbox (#10).
- R3 Async co-op: shared Rifts (e.g. deep clean) with contribution shares.
- R4 Duels: friendly weekly XP duel; result decided server-side with named isolation.
- R5 Block, report, mute; no free text to strangers.
Done: leaderboards rebuildable from Postgres; duel race test; report flow works.
