# Cross-lane protocols

Three lanes build in parallel (README.md). These rules make the seams work. From Codex's review of this PRD, 2026-12-05.

## Contracts change protocol
- `packages/contracts` holds every API, event and queue schema. Claude owns it; Devin and Codex are its consumers.
- A change is a PR to `packages/contracts` only, with: the schema diff, a version bump (additive = minor, breaking = major), contract tests, and a note of which lanes must follow.
- **Both consumer lanes review it** (a comment saying "ok for apps" or "ok for workers"). Breaking changes keep the old version served until both consumers have moved.
- CI runs contract tests on every PR in every lane, so a lane can't drift from the schema.
- Urgent cross-lane fix: the blocked lane opens the contracts PR itself and tags Claude; Claude reviews within the session.

## End-to-end owners for journeys that cross lanes
Each owner writes the integration test at every boundary and is accountable for the journey working, not just their lane.

| Journey | E2E owner | Lanes it crosses |
| --- | --- | --- |
| Proof integrity (nonce, attestation, redaction evidence, state transitions, failure semantics) | Claude (Codex reviews) | Devin capture, Claude intake and judging |
| Transactional outbox (event in the same transaction, ids, ordering, acks, retries, dead letters, rebuild) | Claude | Claude writes and relays; Devin's notifier consumes |
| Rate limits and AI cost (enforcement point, atomic budget reservation, 429 + Retry-After, app copy, reconciliation) | Claude | Claude limits and routes, Devin errors |
| Billing (store events, entitlement propagation, restore, support intervention) | Claude | Claude entitlements and webhooks, Devin purchase UI |
| Account deletion (derived artefacts, Ledgers, leaderboards, backups policy) | Claude | all three |

## Review and merge gates
| Change | Reviewer | Merge |
| --- | --- | --- |
| Claude or Codex PR | Devin (Persia's call) | Devin, on green CI |
| Devin PR | Claude, or Codex on security paths | the reviewer, on green CI |
| Security and data paths (attestation, redaction, payments, idempotency, isolation, deletion) | Codex adversarial review, required | after Codex's clean review |
| Contracts PR | both consumer lanes | Claude, after both oks |
| Migrations | the other builder, plus Codex review | CI runs migrate up and down |

## Architecture and docs handoff
A PR that adds a box or arrow updates `docs/architecture/architecture.yaml` and regenerates the views in the same PR. Claude reviews the model change; the lane that adds the box writes the YAML.

## M0 minimums (so milestones don't defer the brief)
`BRIEF.md` first playable includes, in M0: a one-tap appeal that reaches a housemate, and a weekly rota with claims, swaps and spot-checks. M1 adds the polish (appeal council, cover requests, holidays, disputes). Offline play: the tutorial Rift plays offline but awards nothing until the server validates the proof.

## Design direction is not settled
The manhwa system direction leads, but `#11` still renders three directions and Persia picks. Visual work that depends on the pick waits for the tokens issue.
