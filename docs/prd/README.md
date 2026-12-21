# RIFT product requirements (PRD)

The full product, beyond the first playable in `BRIEF.md`. `BRIEF.md` stays the source for the first playable; this PRD is the source for everything after it and for how the work is split. Rules in `AGENTS.md` and design in `DESIGN.md` bind every part of it.

| File | What it covers |
| --- | --- |
| [README.md](README.md) | Vision, users, metrics, ownership lanes, milestones |
| [epics-core.md](epics-core.md) | E1–E10: onboarding to social, the game itself |
| [epics-platform.md](epics-platform.md) | E11–E20: billing, web, privacy, design system, platform, quality, launch |
| [screens.md](screens.md) | Every screen with its primary action and its empty, loading, error and offline states |
| [ai-costs.md](ai-costs.md) | AI cost ceiling accounting, atomic reservation, rate limits and outage fallbacks per journey |
| [verification-gate.md](verification-gate.md) | Verification gate thresholds, holdout sets and device cohorts per task type (E3.R3) |

## Vision

RIFT turns the grind of real life (chores, coding practice, study, books) into a game you can't fake. The Keeper, RIFT's system voice, sees your rooms through the phone, opens Rifts where work is waiting, checks the proof and ranks you from E to S. It is a game first: original world, signature moments with sound and haptics, a weekly Ledger drawn as a webtoon of your real week. It is honest second: rewards come from the server, proof is layered and appealable, privacy is designed in.

**Positioning:** "the habit app that can tell if you actually did it, and makes doing it feel like levelling up."

## Users and jobs

| Persona | Context | Job to be done | What fails them today |
| --- | --- | --- | --- |
| **The grinder** (solo, 18–30, student or junior dev) | At a desk, short bursts, phone nearby | "Make me actually do the LeetCode, the chapter, the clean-up, and feel it add up." | Habit apps trust a checkbox; streaks punish rest days |
| **The house lead** (runs a rota for 3–6 people) | Shared flat or family | "Run a fair rota without nagging, and know it got done." | Spreadsheets and group-chat nagging; no proof; arguments over fairness |
| **The housemate** | Busy, low patience | "Know my turn, do it, prove it in one tap, swap when I can't." | Unclear turns; unfair swaps; being blamed |
| **The returning player** | Lapsed a week | "Come back without shame." | Streak loss makes returning feel like failing |

Out of scope for v1: children under 13 (age gate), workplaces, medical or therapy claims.

## Success metrics (v1)

| Metric | Target | How measured |
| --- | --- | --- |
| Time from install to first Rift cleared | median under 2 minutes | client funnel events, server timestamps |
| Day-7 retention (players with at least one cleared Rift) | 35% | cohort query on proof table |
| Households with a rota running in week 2 | 50% of created households | rota table |
| Proof false-approval rate per gated task type | under 2% | verification gate harness (#8) |
| Appeals resolved within 24 h | 95% | appeals table |
| 10-second test on every first screen | pass | `docs/design/tests/` |
| Crash-free sessions | 99.5% | crash reporter |
| AI cost per weekly active player | under the ceiling in #9 | cost ledger |

## Ownership lanes (Persia, 2026-12-05)

Three agents build in parallel. **Nobody edits another lane's paths.** A change that crosses lanes goes through the shared contracts package (`packages/contracts`), and the lane that owns the other side builds its half.

| Lane | Owns | Also does |
| --- | --- | --- |
| **Devin** | `apps/mobile`, `apps/web`, design tokens and components, signature moments, accessibility in the apps, usability testing; the notifier worker (push, house chat), redaction audit, observability, performance, and the build and release pipeline (EAS previews, TestFlight, Play) | Reviews and merges PRs on green CI (Persia's call); runs usability passes on real flows and files what it finds |
| **Claude** | `packages/rules`, `packages/contracts`, `services/api` (all modules), the proof, media and Ledger workers, `services/realtime`, rate limits and the AI cost ceiling, seed and fixtures, specs, docs and the architecture model | Runs the web-design skill for direction and critique passes; writes the PRD and issues |
| **Codex** | Small (`size:S`) issues only | Adversarial review of security and data PRs (attestation, redaction, payments, idempotency, isolation, deletion) |

Claude and Devin are the builders and split the work evenly (Persia: "both you and devin are just as strong"); Codex takes only small issues and reviews.

Labels: `owner:devin`, `owner:claude`, `owner:codex`, plus `epic:<id>` and a milestone. Every issue names its lane; the owner's swarm builds it.

## Milestones

| Milestone | Goal | Exit check |
| --- | --- | --- |
| **M0 First playable** | One complete real loop (#2–#16) | `BRIEF.md` acceptance checks pass |
| **M1 Complete loop** | Onboarding, all quest kinds, Rank Trials, appeals, rota polish, notifications, every state designed | A fresh tester completes onboarding to rank-up with no help (Devin usability pass) |
| **M2 Social and story** | The Ledger webtoon, Echoes, friends, leaderboards, async co-op, sharing | Weekly Ledger generated for seeded households; share link opens on web |
| **M3 Launch** | Billing live in test mode, privacy and data rights, store listings, beta, SLOs and alerts | TestFlight and Play internal track builds; launch checklist (E20) all ticked |

## Principles that decide trade-offs

1. **The real thing beats the representation.** Real rooms, real proof, real history over placeholder art and fake numbers.
2. **Never punish rest.** No streak loss; energy-aware quests; returning is celebrated.
3. **Fair beats fast.** Rota fairness and honest judging win over fewer taps.
4. **Quiet by default, loud on purpose.** Everything is calm except the signature moments.
5. **Privacy is a feature.** Frames never leave the phone unredacted; the player can see and delete everything.
