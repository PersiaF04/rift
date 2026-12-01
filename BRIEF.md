# BRIEF: RIFT first playable

## The idea, in Persia's words

A real-life progression game, original IP, with E to S letter ranks. "Gamify the grind": household chores (he runs a weekly rota for five people), LeetCode, system design and books. Accountability without faking. "A lot of wow factor", "product-worthy", "push harmony to its limits". The UI must be top notch, unique, not AI slop: manhwa-style system windows and level-up moments with sound effects, as a reference, never copied.

The full concept: the RIFT concept doc (Claude Doc). Decisions: `docs/decisions.md`. Rules: `AGENTS.md`. Design: `DESIGN.md`.

## Users

- **Player:** at home or at their desk, a few minutes at a time, often with busy hands.
- **Housemate:** shares the rota; confirms, spot-checks and appeals.

## The primary action and the wow moment

- **Primary action:** clear the Rift in front of you.
- **Wow moment (under 2 minutes from install):** the Lens opens on your own desk, the Keeper's system window snaps in ("A Rift has opened. Clear the desk."), you clear it, the before/after proof seals with impact lettering and a sound, and the rank XP rolls up.

## First playable (one complete loop, all real)

1. The Keeper opens a Rift from what the camera sees.
2. The player clears it and captures before/after proof (redacted on the phone; nothing uploads if redaction fails).
3. The proof is judged: on-device check first, cloud model only on doubt, behind the per-task verification gate; otherwise housemate confirmation; appeal in one tap.
4. The server awards rank XP with the shared rules; a system window and rank-up play.
5. The household rota runs itself: weekly, fair by effort, with claims, swaps and spot-checks.
6. A player can subscribe (Stripe test mode on web; store billing through the subscription layer).

## Stack

React Native + Expo (TypeScript) with native modules; Next.js web; TypeScript modular monolith API with `packages/rules` (pure, shared); managed Postgres; Redis; outbox then Postgres queue; proof workers with a model router and circuit breakers; realtime WebSocket gateway; media workers. Workspace layout: `apps/mobile`, `apps/web`, `services/api`, `services/workers`, `services/realtime`, `packages/rules`, `packages/contracts`.

## Fallbacks (every external API)

Every AI, payment and identity call goes through an interface with a **fake** for tests and a **replay** mode that serves recorded responses, so the whole loop runs offline: `RIFT_PROVIDERS=replay`. A failed vendor holds a proof as pending; it never rejects it.

## Acceptance checks for the first playable

- `npm test` green; rules tested as pure functions; each module has unit tests with injected I/O.
- The proof loop runs end to end in replay mode with seeded data.
- Idempotency: a retried proof or purchase webhook never double-awards (tested).
- Races: two concurrent rota claims or XP grants resolve to one (tested at the named isolation level).
- A seed with production-sized skew (1M players, a few heavy households) and a recorded p95 for the leaderboard and rota queries.
- Accessibility: screen-reader labels, Dynamic Type, reduced-motion versions of every signature moment.
- The 10-second test passes on cold screenshots of the first screen.

## First-run checklist

One entry point; one primary button per screen; sample data instead of blank states; designed error, offline and expired-link states (never raw JSON); progress for anything over about 1 s; step N of M inside onboarding; the first Rift within a minute.

## Keep up to date

Keep the README standard (badge row, At a glance overview, the idea, the demo section, the C4 views): add to it, never replace it. Update `docs/architecture/architecture.yaml` and regenerate the diagrams in the same PR as any new box or arrow.

## Build order

The GitHub issues labelled `overnight`, in number order. Contracts and rules first so the rest can run in parallel.
