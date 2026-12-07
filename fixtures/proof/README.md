# Proof verification fixtures

Labelled, consented fixtures for the verification gate (issue #8). No real user data lives here.

- `fixtures.jsonl`: one JSON object per line: `id` (unique), `taskType`, `label` (`genuine` | `cheat`),
  `cheatKind` (`reused-photo` | `wrong-room` | `staged-before-after`; required for a cheat, forbidden for genuine),
  `consent` (`consentId`, `grantedAt`, `scope`: `synthetic` | `study`), and `before` / `after` image refs.
- `replay.json`: `{provenance: {source, pipelineVersion}, verdicts: {<id>: {verdict: approve|reject, costUsd}}}`,
  the recorded output of the proof-judging pipeline, so CI needs no network or vendor.

The seed set here is `synthetic` with hand-written verdicts. It exercises the format only and
must never qualify a task type for full camera XP; only `study` consent under a `pipeline`
provenance will count towards the gate (later slices).

Load with `scripts/proof-eval/fixture.ts` (`loadFixtures`, `loadReplay`, `requireRecordings`).
