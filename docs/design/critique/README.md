# Design critique passes (E15.R5, #89)

Milestone critique reports run against the `web-design` skill's 0–4 rubric on the running app (`apps/mobile` web export at small `375×667` and large `430×932` phone viewports, 2× scale). Per the rubric, critique creates warnings and fixes, never a pass: `idea` at `0` or any dimension below `3` blocks milestone sign-off.

Status: **not passed (baseline recorded; M1–M3 pending).** M0 is still open (`docs/first-playable.md`) and art direction (`#11`) and tokens (`#85`) have not landed yet, so M1, M2 and M3 passes cannot close.

## Milestone schedule

| Pass | Commit | Viewports | Result | Notes / blockers |
| --- | --- | --- | --- | --- |
| M0 baseline | `eafdc09` | 375×667, 430×932 | **Blocked (`idea: 0`)** | Placeholder tokens (`#11`, `#85`); 3 new findings filed (`#273`, `#277`, `#279`) |
| M1 | pending | 375×667, 430×932 | Pending | Blocked: M0 (`#16`), direction pick (`#11`), tokens (`#85`), M1 usability pass (`#99`) |
| M2 | pending | 375×667, 430×932 | Pending | Blocked: M1 exit, Ledger/social screens, M2 usability pass (`#100`) |
| M3 | pending | 375×667, 430×932 | Pending | Blocked: M2 exit, billing/privacy/web surfaces, launch checklist (`#106`) |

## Baseline critique (main @ `eafdc09`)

Screens inspected on the running Expo web build (`npx expo export --platform web`): `/` (S1 Welcome), `/tutorial` (Tutorial Rift), `/lens` (S3 The Lens), `/result` (S8 Result), `/home` (S10 Quest board), `/household` (S13 Household).

- **CONCEPT:** none — screens read as a neutral grey wireframe shell rather than a real-life progression game (`apps/mobile/src/theme/tokens.ts` has `placeholder = true`).
- **DISTINCTIVE MOVE:** none on `/` or `StubScreen` routes; `/tutorial` shows the sharpest candidate — a 2px square-cornered `SystemWindow` frame (`x 16–359, y 66–285` at 375×667) — but still in neutral grey system type.
- **FOCAL:** on `/`, `Real chores. Real proof.` (`y 112–148`) and `Start` (`y 220–266`) read first, with the action directly below; on `/home`, `/household`, `/result` and `/lens`, a repeated nav-header title steals the top slot above flat body text.
- **COUNTS:** 0 boxes on `/` (1 framed `SystemWindow` on `/tutorial`); 3–4 text sizes and 2 weights; excess text on `StubScreen` routes is the duplicate screen title plus raw `, sample` suffixes on `/home`. Restraint has cost the app its colour, scale and game character because direction tokens (`#11`, `#85`) are not in yet.

### Rubric scores (0–4)

| Dimension | Score | Place & evidence | Severity | Minimal fix / tracker | Confidence |
| --- | --- | --- | --- | --- | --- |
| `idea` | 0 | All routes (`/`–`/household`): neutral greys (`#f5f5f5`/`#262626`) and system sans show no game concept. | high | Pick art direction (`#11`) and land real tokens (`#85`). | high |
| `hierarchy` | 2 | `StubScreen.tsx:27,30` (`/home`, `/household`, `/result`, `/lens`): nav header title repeats verbatim as first body line; list/roster/conflict lines share one flat style. | high | Remove duplicate title (`#273`) and structure content hierarchy (`#277`). | high |
| `typography` | 2 | `tokens.ts:25-31`: default system sans everywhere; readable scale, but no display/system voice contrast. | medium | Replace placeholder type roles once `#11`/`#85` land. | high |
| `spacing-and-alignment` | 2 | `WelcomeScreen.tsx:43`, `StubScreen.tsx:41`: uniform `16px` gap/padding packs content into top 35–45% of 430×932 viewport, leaving 55–65% blank ground. | medium | Anchor primary actions for thumb reach and viewport pacing (`#279`). | high |
| `colour-roles` | 1 | `tokens.ts:11-20`: WCAG AA contrast passes, but neutral greys carry zero accent or state colour semantics. | high | Derive OKLCH role tokens with checked contrast (`#85`). | high |
| `imagery` | 1 | `/lens`, `/home`, `/result`: text descriptions only; no camera/room surface, proof seal, `RankBadge` or `StatBar` rendered. | high | Wire real Lens/signature surfaces (`#13`, `#14`) and `ui/` meters (`#277`). | high |
| `density` | 2 | `/home`, `/household`, `/result`: sparse top-heavy stacks with low information density and ungrouped lines. | medium | Group metadata and separate primary vs secondary rows (`#277`). | high |
| `distinctiveness` | 0 | All routes: indistinguishable from a default React Navigation wireframe starter. | high | Ship picked direction (`#11`), tokens (`#85`) and signature moments (`#14`). | high |
| `concept-fit` | 1 | `/tutorial` uses the Keeper's blunt voice inside `SystemWindow`, but no other screen reflects RIFT's world. | high | Extend direction tokens and Keeper framing across core screens (`#11`, `#14`). | high |
| `reference-fit` | 0 | `DESIGN.md` lists 3 candidate directions, none picked yet; no reference properties are visible on screen. | high | Complete `#11` direction pick and record borrow/do-not-copy lines. | high |
| `mobile` | 2 | `375×667` and `430×932`: no horizontal overflow and buttons are ≥44pt, but CTAs sit high out of thumb reach (`#279`) and `HouseholdScreen` switch is 31pt (`#90`). | medium | Anchor CTAs (`#279`); wrap Household switch row to 44pt (`#90`). | high |

### Top 3 highest-impact fixes

1. **Land direction pick and real tokens (`#11`, `#85`)** — resolves `idea: 0`, `distinctiveness: 0`, `colour-roles: 1` and `reference-fit: 0`.
2. **Add visual hierarchy to Quest board, Household and Result (`#277`)** — replaces flat text lines with structured Rift/roster/verdict layouts.
3. **Remove duplicate `StubScreen` title (`#273`) and anchor mobile CTAs (`#279`)** — fixes top-heavy pacing and redundant headings at both phone sizes.

**Generic tells seen:** default font everywhere; kicker above a heading (`Step 1 of 3` on `/`, `You have been assigned` on `/tutorial`); tiny status/meta lines (`Tutorial 1 of 4: ...` below title); raw `, sample` text on `/home`.

## Findings filed for Devin

| Issue | Screen(s) | Severity | Summary |
| --- | --- | --- | --- |
| [#273](https://github.com/PersiaF04/rift/issues/273) | `StubScreen` (`/home`, `/household`, `/result`, `/lens`) | medium | Remove duplicate screen title below navigation header |
| [#277](https://github.com/PersiaF04/rift/issues/277) | `/home`, `/household`, `/result` | high | Add visual hierarchy to Quest board, Household and Result content |
| [#279](https://github.com/PersiaF04/rift/issues/279) | All mobile screens | medium | Anchor primary actions for thumb reach and mobile viewport pacing |

Existing tracked blockers not duplicated: `#11` (direction pick), `#14` (signature moments), `#85` (tokens), `#90` (Household switch 44pt hit area and iOS live announcements), `#16` (first-screen "game"/"E to S" copy and 10-second fresh reviewer run).

## How to re-run at M1, M2 and M3

1. Export the running app (`cd apps/mobile && npx expo export --platform web --output-dir /tmp/rift-web`) and capture screenshots at `375×667` and `430×932` (2× scale).
2. Run the `web-design` skill's critique rubric (`CONCEPT`, `DISTINCTIVE MOVE`, `FOCAL`, `COUNTS`, 11 dimensions 0–4, top 3 fixes, generic tells) and add `docs/design/critique/m<N>.md`.
3. File every score `< 3` as an `owner:devin` issue with region-grounded evidence, update the milestone table above, and verify `npm test` passes.
