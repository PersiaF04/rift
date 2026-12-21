# Chore catalogue fixture

Seeded catalogue of 64 household chores across 8 rooms (`kitchen`, `bathroom`, `bedroom`, `living_room`, `desk`, `laundry`, `hallway`, `outdoor`), used by XP calculation (`@rift/rules`) and effort-fair rota scheduling (E5.R1, E6.R2).

## Effort weights and reasoning

Effort uses the shared `Effort` scale (`1 | 2 | 3`) in `packages/rules/src/types.ts`, which maps to `xpFor('chore', effort)` (`10 / 25 / 50` XP) and weights rota fairness by effort rather than chore count:

| Weight | Band | Typical duration | XP | Reasoning |
| --- | --- | --- | --- | --- |
| `1` | Light | 5–10 min | 10 | Single-surface reset or quick pickup; low physical load; fits low-energy days (E5.R5) and daily upkeep. |
| `2` | Standard | 15–25 min | 25 | Multi-step routine or moderate scrubbing/carrying across a zone; backbone of the weekly rota. |
| `3` | Heavy | 30–45 min | 50 | Deep clean, multi-surface overhaul or messy physical work; weighted 3x so one housemate is not stuck with multiple heavy jobs in a fair rota. |

## Schema and sharing with rota tests

`catalogue.jsonl` has one JSON object per line: `{id, room, name, effort, minutes, cadence}` where `cadence` is `daily | weekly | monthly`.

Load with `services/api/src/modules/quests-rota/index.ts` (`loadCatalogue`, `toRotaItems`) so API and rota tests share the same seeded chore list and weights without duplicating fixtures.
