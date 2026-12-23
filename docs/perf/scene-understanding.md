# On-device scene understanding performance (E2.R1)

Recorded for issue #29 against `apps/mobile/src/lens/scene.ts` (`classifyScene`) and the 50-fixture labelled room set in `fixtures/scene/fixtures.jsonl`.

## Summary

- **Dataset:** 50 labelled room fixtures (`scope: synthetic`, 10 per surface across `desk`, `sink`, `floor`, `bed`, `shelf`, spanning `daylight`, `warm-lamp`, `cool-led`, `dim` lighting and `tidy`, `cluttered`, `angled`, `close-up`, `wide`, `shadowed` variants).
- **Overall accuracy:** 49 / 50 (**98.0%**) at both 320×240 and 1280×720.
- **Throughput (15 fps / 66.67 ms budget):**
  - 320×240: **0.11 ms** avg, **0.27 ms** p95 (~8,900 fps) — passes 15 fps floor.
  - 1280×720 (warmed): **0.02 ms** avg, **0.02 ms** p95 (~55,000 fps) — O(1) 16×16 stride sampling keeps latency independent of camera resolution.

## Per-surface accuracy (320×240)

| Surface | Correct | Total | Accuracy | Mean confidence |
| --- | ---: | ---: | ---: | ---: |
| `desk` | 10 | 10 | 100.0% | 87.1% |
| `sink` | 9 | 10 | 90.0% | 95.1% |
| `floor` | 10 | 10 | 100.0% | 86.4% |
| `bed` | 10 | 10 | 100.0% | 91.9% |
| `shelf` | 10 | 10 | 100.0% | 100.0% |

### Miss analysis

- `room-16` (`sink`, `shadowed` + `dim` lighting) was misclassified as `floor` (51.2% confidence at 320×240). Combined dim exposure and shadowing drop the basin luminance below the specular threshold (`0.78`), removing the primary ceramic cue.

## Caveats and next steps

- **Synthetic fixtures:** The 50 fixtures are deterministic procedural room frames (`scope: synthetic`), not consented real phone photographs. Real-room accuracy must be re-measured once a consented `study` photo set is collected (matching the `fixtures/proof` provenance policy).
- **Host vs. reference phones:** Timings above were measured on Linux Node.js (`v22+`), not on physical iOS/Android reference phones. Re-run `scripts/perf/scene-eval.ts` on target hardware (including camera frame-copy overhead) before signing off the on-phone 15 fps gate.
