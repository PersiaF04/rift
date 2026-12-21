# Proof verification gate specification (E3.R3)

> **Status:** Proposed thresholds — **awaiting Persia's approval** (issue #109, Codex review point 3.1). Once approved, copy the accepted thresholds to `docs/decisions.md` and wire them into `npm run eval:proof` (#8).

Camera proof awards full XP **only** for task types whose gate is **open** (`AGENTS.md`, `docs/decisions.md`). Every task type starts **closed** and falls back to `housemate` confirmation with a one-tap appeal until it passes this gate. The server decides every reward from `gate.json` via `packages/rules`.

## Holdout sets: versioning, independence and labelling

- **Versioning:** Immutable semantic versions (`holdout-vMAJOR.MINOR`, e.g. `holdout-v1.0`), sealed with a SHA-256 manifest hash recorded in `gate.json` alongside `pipelineVersion`.
- **Provenance and consent:** Only fixtures with `consent.scope === 'study'` and `provenance.source === 'pipeline'` qualify (`scripts/proof-eval/fixture.ts`). The committed `synthetic` set in `fixtures/proof/` tests the harness only and **never** opens a gate.
- **Strict split:** Zero overlap in players, rooms or images between any prompt-tuning / dev set and a holdout set.
- **Independent labelling:** Double-blind labelling by at least 2 human labellers who did not build or tune the judging pipeline; disagreements go to a 3rd adjudicator. A holdout version seals only when inter-rater agreement reaches Cohen's κ ≥ 0.85.
- **Cheat coverage:** Every task type's cheat pool covers all three `CHEAT_KINDS` (`reused-photo`, `wrong-room`, `staged-before-after`), with each kind at ≥ 20% of `n_cheat` and zero omitted kinds.
- **Rotation:** Mint a new holdout version after every 3 gate runs or 90 days (whichever comes first) to prevent overfitting.

## Device cohorts

Camera proof must not pass only on flagship phones. Each task type's holdout is stratified across four device cohorts aligned with the Lens AR/flat device gate (`apps/mobile/src/lens/gates.ts`):

| Cohort | Hardware / camera profile | Min share of holdout | Cohort FAR guardrail | Cohort FRR guardrail |
| --- | --- | --- | --- | --- |
| `ios-flagship` | Recent iOS, AR-capable (`mode: 'ar'`), nominal/fair thermal | ≥ 15% | ≤ 3.0% | ≤ 10.0% |
| `ios-older` | Older iOS sensor / fallback-capable | ≥ 15% | ≤ 3.0% | ≤ 10.0% |
| `android-mid` | Mid-range Android (e.g. Pixel a-series, Galaxy A-series) | ≥ 15% | ≤ 3.0% | ≤ 10.0% |
| `android-low` | Low-end Android (`mode: 'fallback'` flat camera, low light, higher compression) | ≥ 15% | ≤ 3.0% | ≤ 10.0% |

Point-estimate guardrails per cohort stop a strong flagship score from masking a broken low-end cohort.

## Sample sizes and confidence intervals

- **Minimum sample size per task type (per holdout version):** `n_cheat ≥ 300` and `n_genuine ≥ 300` (`N ≥ 600` total, so every cohort has ≥ 90 pairs at the 15% floor).
- **Proportion CI (FAR, FRR):** Two-sided **95% Wilson score confidence interval**, gated on the **upper bound (`UCB95`)** so small-sample luck cannot open the gate. At `n = 300`, 1 false approval gives point FAR 0.33% and `UCB95 = 1.86%` (< 2.0%), while 2 false approvals give `UCB95 = 2.40%` (> 2.0%, fail).
- **Cost CI:** Mean `costUsd` per verified genuine task across the judging pipeline (on-device + cloud router calls) gated on its **95% bootstrap upper bound (`UCB95`, 10,000 resamples)**.

## Metrics and thresholds to switch full camera XP on

- **FAR (False Approval Rate):** `approved cheats / n_cheat`. PRD target: `< 2%` (`docs/prd/README.md`).
- **FRR (False Rejection Rate):** `rejected genuines / n_genuine`. Vendor outages stay `pending` (`AGENTS.md`, E3.R4) and never count as rejections.
- **Cost per verified task:** `total pipeline costUsd / approved genuine tasks` (aligned with the per-player AI cost ceiling in #9 / #110).

| Task type | Default proof kind | Camera-eligible | Max FAR (`UCB95`) | Max FRR (`UCB95`) | Max cost / verified task (`UCB95`) |
| --- | --- | --- | --- | --- | --- |
| `chore` | `housemate` | Yes | ≤ 2.0% | ≤ 6.0% | ≤ $0.015 |
| `study` | `housemate` | Yes | ≤ 2.0% | ≤ 8.0% | ≤ $0.015 |
| `workout` | `housemate` | Yes | ≤ 2.0% | ≤ 8.0% | ≤ $0.015 |
| `reading` | `recall` | No (closed by default) | ≤ 2.0% | ≤ 6.0% | ≤ $0.010 |
| `coding` | `linked_service` | No (closed by default) | ≤ 2.0% | ≤ 6.0% | ≤ $0.010 |

## Opening and closing the gate

A task type switches to **open** (full camera XP enabled) only when **all** five checks pass:

1. Fixtures have `consent.scope === 'study'` and replay has `provenance.source === 'pipeline'`.
2. Holdout is sealed (κ ≥ 0.85), meets sample minimums (`n_cheat ≥ 300`, `n_genuine ≥ 300`), cheat mix (≥ 20% per `cheatKind`), and cohort shares (≥ 15% each).
3. Aggregate `FAR UCB95`, `FRR UCB95` and `Cost UCB95` are at or below the table above.
4. Every device cohort meets its point-estimate FAR (≤ 3.0%) and FRR (≤ 10.0%) guardrails.
5. Persia has approved the threshold table and recorded it in `docs/decisions.md`.

**Auto-close (rollback):** Any judging pipeline or model version bump re-runs `npm run eval:proof` against the active holdout before deploy. Failing any threshold above, breaching the AI cost ceiling (#9), or a live spot-check / appeal overturn rate > 5% over a rolling 7-day window flips that task type back to **closed** (`housemate` fallback; pending proofs are never rejected).
