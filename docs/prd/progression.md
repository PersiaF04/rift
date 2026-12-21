# Progression specification: XP, stats, ranks and Rank Trials (E4)

Fixed numbers for E4 (`packages/rules` only; server decides every award, app only previews). Worked examples below are mirrored as machine-checked fixtures in `packages/rules/fixtures/progression.json`.

## 1. Base XP by task type and effort (`XP_TABLE`)

| Task type | Effort 1 | Effort 2 | Effort 3 | Primary stat (`+effort`) | Secondary stat (`+1`) |
| --- | ---: | ---: | ---: | --- | --- |
| `chore` | 10 | 25 | 50 | `Order` | `Discipline` |
| `study` | 15 | 35 | 70 | `Discipline` | `Knowledge` |
| `workout` | 15 | 35 | 65 | `Vitality` | `Discipline` |
| `reading` | 10 | 30 | 60 | `Knowledge` | `Focus` |
| `coding` | 20 | 45 | 90 | `Focus` | `Knowledge` |

## 2. Proof strength multipliers

Final Rift XP is `Math.round(baseXp * multiplier)`. Camera proof pays full XP only when the task type's verification gate is open (`AGENTS.md`); while closed, `housemate` confirmation pays full XP.

| Proof kind | Gate open | Gate closed | Rule |
| --- | ---: | ---: | --- |
| `camera` | `1.0` | `0.5` | Full XP only when the task type's verification gate is open |
| `linked_service` | `1.0` | `1.0` | Verified external submission (e.g. coding) |
| `recall` | `1.0` | `1.0` | Spoken Recall check (e.g. reading) |
| `housemate` | `0.8` | `1.0` | Full XP while camera gate is closed; `0.8×` once camera gate opens |

## 3. Stat mappings (E4.R3)

The five stats (`Discipline`, `Focus`, `Order`, `Knowledge`, `Vitality`) start at `0`, never decay, and grow on every approved Rift: `+effort` to the task type's primary stat and `+1` to its secondary stat (table in §1). Rest days award `0` stat points.

## 4. Rank thresholds (`RANK_THRESHOLDS`)

| Rank | Floor XP | Next rank | Trial to enter rank (mixed tasks) |
| --- | ---: | --- | --- |
| `E` | 0 | `D` | — |
| `D` | 500 | `C` | 2 (`chore:2`, `study:2`) |
| `C` | 1500 | `B` | 3 (`chore:2`, `coding:2`, `reading:2`) |
| `B` | 4000 | `A` | 3 (`chore:3`, `coding:2`, `workout:3`) |
| `A` | 10000 | `S` | 4 (`chore:3`, `coding:3`, `study:3`, `reading:2`) |
| `S` | 25000 | `null` | 5 (`chore:3`, `study:3`, `workout:3`, `reading:3`, `coding:3`) |

## 5. Rank Trials: eligibility, window, attempts and retry

- **Eligibility:** `rank !== 'S'`, no currently open trial, `totalXp >= RANK_THRESHOLDS[nextRank]`, and retry cooldown elapsed.
- **Pass rule & window:** Every task in the target rank's mixed set must be approved within **72 hours** of trial start. Rank never changes from XP alone; only a passed trial promotes by one step (`nextRank(rank)`). Excess XP carries over.
- **Attempts & retry:** Unlimited attempts (no permanent lockout), at most 1 open trial at a time, and a **24-hour** cooldown after an expired/failed trial before starting a retry. Failing a trial never deducts XP; approved tasks keep their Rift XP.

## 6. Rest-day XP and return bonus (no streak loss)

- **Rest day:** `+10 XP` flat, `0` stat points, when a player declares a rest day with no Rift cleared that day. Capped at **1 per calendar day** (player timezone) and **2 per ISO week** (Mon–Sun). Never breaks any streak (RIFT has no streak loss).
- **Return bonus:** After **≥ 3 consecutive inactive days** (no cleared Rift and no rest-day claim), the first cleared Rift adds a one-time **`+25 XP`** return bonus. Capped at **1 return bonus per 14 days**.

## 7. Overturned appeals and demotion

**Overturned appeals never demote rank.**

- **Approved proof overturned (revoked):** Server subtracts that proof's awarded XP (`totalXp = Math.max(0, totalXp - awardedXp)`) and reverses its stat gains (clamped at `0`). An already-earned rank stays intact, though the player must earn back any XP deficit before reaching the next rank's threshold. If the revoked proof belonged to an *open* Rank Trial, that trial task reverts to `pending`.
- **Rejected proof overturned (upheld for player):** Server awards the Rift's XP and stats idempotently; crossing a threshold unlocks trial eligibility without auto-promoting.

## 8. Worked examples (fixtures in `packages/rules/fixtures/progression.json`)

1. **XP + proof strength + stats:** `coding` effort 2 via `linked_service` (gate closed) → `45 XP`, `Focus +2`, `Knowledge +1`. `chore` effort 3 via `housemate` → `50 XP` (gate closed) vs `40 XP` (gate open), `Order +3`, `Discipline +1`. `chore` effort 2 via `camera` → `25 XP` (gate open) vs `13 XP` (gate closed).
2. **Threshold, trial eligibility & retry:** `E` at `499 XP` (`below_threshold`, `1 XP` to `D`) → `+10 XP` rest day → `509 XP` (`eligible` for `D`). Trial expires at `t = 72 h` → retry blocked until `t = 96 h` (`24 h` cooldown) → retry passes → promoted to `D` with `509 XP` carried over.
3. **Rest & return caps:** 3rd rest day in one ISO week pays `0 XP` (cap `2/week`). After `4` inactive days, clearing `chore` effort 1 (`camera`, gate open) pays `10 + 25 = 35 XP`; a second `3`-day lapse `7` days later pays `0` return bonus (cap `1/14 days`).
4. **Overturned appeal (no demotion):** `D` player at `520 XP` has a `50 XP` `chore` (effort 3) overturned → `totalXp` becomes `470`, rank stays `D`, `Order -3`, `Discipline -1`, `xpToNextRank('D', 470) = 1030`.
