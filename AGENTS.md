# AGENTS.md: working agreement for RIFT

RIFT is a **product** (`.harness/project.json`), built to serve millions of players. Claude builds, a second agent reviews, and PRs merge on green CI.

## Binding rules

- **The requested approach is binding.** Build what the issue and `BRIEF.md` ask for. Never swap in a simpler technique, cut scope or ship a reduced version. If another approach looks better, say so on the issue with the trade-off, and keep building what was asked.
- **Simplicity is for how, not what.** SOLID and DRY, KISS for the implementation only. One responsibility per module, files under about 400 lines, I/O injected so tests use fakes.
- **Tests with every change.** Game rules are tested as pure functions without a server, browser or phone (Clean Architecture 28). Keep only a few end-to-end tests that check wiring.
- **Honest validation.** Never weaken a test to make it pass. Report what you measured, not what you hope.
- **Small PRs.** About 50–150 changed lines, never over 200 (tests count, generated files don't). Bigger work is a stacked series, each PR green alone.
- **Every PR links its issue.** The required `linked-issue` check wants `Closes #N` (or Fixes/Resolves) for an open issue, or `Part of #N` for a slice of a stack; the last PR of a stack says `Closes #N`. Merged PRs close their issues on any base.
- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`).
- **No secrets in git.** Keys live in the host's environment or secret store; `.env.example` lists names only.

## Architecture rules (from the judge panel, `docs/decisions.md`)

- The **server decides every reward** with the shared rules package (`packages/rules`); the app only previews. Proof captures carry App Attest / Play Integrity and a server nonce.
- **Idempotency keys are created on the client** where an action starts and enforced by a unique constraint in the same transaction as the effect (DDIA 13).
- **Name the isolation level** for every read-then-write race (XP grants, rota claims, duel results): `SERIALIZABLE` or `SELECT ... FOR UPDATE` plus a unique constraint (DDIA 8).
- **Never call an AI model inside a database transaction.** Commit, then enqueue. Consumers ack after their commit and dedupe on the message id.
- **Derived state comes from the outbox**: Redis leaderboards and realtime events are fed by the outbox relay and rebuildable from Postgres (DDIA 12).
- **Frames never leave the phone unredacted.** If on-device redaction fails, nothing uploads. Only zero-retention AI vendor tiers. Keep `docs/data-inventory.md` current.
- **Every AI vendor sits behind a circuit breaker with a timeout**, and every journey has a fallback: a proof waits as "pending verification", never rejected because a vendor failed (SRE 22). Per-user rate limits on AI routes return 429 with Retry-After (SRE 21).
- **Camera proof pays full XP only for task types that pass the verification gate** (measured false approvals, false rejections and cost per verified task). Everything else uses housemate confirmation; an appeal is always one tap away.
- **Scale in order**: bigger box, then replicas, then shards, each step only when a measured number forces it (DDIA 1).

## Design rules

- Follow `DESIGN.md`. No default component kits, gradient heroes, glass cards or emoji icons. Every screen has designed empty, loading and error states, and every signature moment has a reduced-motion version.
- Borrow properties from references, never a series' look, fonts, sounds, names or characters. RIFT's world is original.

## Diagrams

`docs/architecture/architecture.yaml` is the single source. Change it in the same PR as any new box or arrow, then regenerate the README views and the overview from a harmony checkout:

```sh
node scripts/diagrams/cli.mjs --model <rift>/docs/architecture/architecture.yaml \
  --readme <rift>/docs/architecture/README.md --img <rift>/docs/architecture/img \
  --overview <rift>/docs/architecture/overview.svg
```

Keep the README standard (badge row, At a glance overview, the idea, the demo section, the C4 views). Add to it; never replace it with a plain README.
