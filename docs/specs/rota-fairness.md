# Rota fairness specification (#112)

Normative fairness rules for the household weekly rota (E6.R2, E6.R3; Codex review point 3.3).
Worked examples live in `fixtures/rota/fairness.json` and are verified by `test/rota/fairness-fixtures.test.mjs`.

## 1. Rolling window

- Default window length is **W = 4 weeks**, covering `[max(0, w - W + 1), w]` for current week index `w >= 0`.
- Weeks strictly earlier than `w - W + 1` expire and do not affect targets or deficits.
- Each member `m` has integer `availableDays` in `0..7` for week `w` (`7` full week, `0` holiday/away) and prior records `{ week, load, availableDays }` for completed weeks (post-swap/post-cover effort).
- Within the window:
  - Prior load `L_m = sum(load)` over `m`'s records in `[max(0, w - W + 1), w - 1]`.
  - Window availability `A_m = sum(availableDays in prior window weeks) + availableDays_{m,w}`.
  - Total window effort `E = sum_k(L_k) + sum_{c in chores}(c.effort)` and total availability `A_total = sum_k(A_k)`.

## 2. Availability-adjusted target

- When `A_total > 0`, member `m`'s exact rolling-window target is `T_m = E * A_m / A_total`.
- Members with `availableDays_{m,w} === 0` are **ineligible** for week `w` assignments; their prior `L_m` and `A_m` stay in the window so returning from holiday does not trigger catch-up overload.
- Equal availability (`A_m` equal for all `m`) reduces `T_m = E / |M|`, matching `planWeek` cumulative-load fairness.
- **Fairness metric (E6 done check):** `max_{m: T_m > 0} |l_m - T_m| / T_m`, where `l_m` is `m`'s post-week window load. Target for a 5-person house over 4 weeks is `<= 0.10` (10%).

## 3. Rounding

- Assignment comparisons use **exact integer arithmetic** (no floating-point rounding): scaled deficit `D_m = l_m * A_total - E * A_m`. Lower `D_m` means further below target.
- Integer display targets `T_hat_m` summing to `E` use **largest-remainder (Hamilton) rounding**:
  1. `base_m = floor((E * A_m) / A_total)`, `rem_m = (E * A_m) % A_total`.
  2. Distribute `R = E - sum(base_m)` extra `+1` units to the first `R` members sorted by `rem_m` descending, ties broken by the week's rotated member order.

## 4. Tie-breaker

Pure and deterministic (no RNG or wall clock):

- **Chore order:** `effort` descending (`3, 2, 1`), ties by `chore.id` ascending (ASCII).
- **Rotated member order:** sort `members` by `id` ascending (ASCII), then rotate left by `shift = ((w % n) + n) % n`.
- **Assignment pick:** for each chore in chore order, among eligible members (`availableDays > 0` and remaining `maxEffort` capacity `>= chore.effort`), pick the member with:
  1. Lowest exact scaled deficit `D_m`;
  2. Ties: lowest current-week assigned effort `c_m`;
  3. Ties: earliest in the rotated member order for week `w`.

## 5. Infeasible and degenerate cases

| Case | Condition | Result |
| --- | --- | --- |
| Empty chores | `chores.length === 0` | `status: "ok"`, `assignments: {}`, loads unchanged |
| No members | `chores.length > 0` and `members.length === 0` | `status: "infeasible"`, `reason: "no_members"`, `assignments: {}` |
| All away | `chores.length > 0` and all `availableDays === 0` | `status: "infeasible"`, `reason: "no_available_members"`, `assignments: {}` |
| Capacity exceeded | Optional per-member `maxEffort` cannot fit all chores | `status: "infeasible"`, `reason: "capacity_exceeded"`, `unassigned: [...]`, `assignments: {}` |

Single-week indivisibility (e.g. one effort-3 chore across 3 members) is **feasible**, not an error; the 4-week rolling window rebalances it on subsequent weeks.
