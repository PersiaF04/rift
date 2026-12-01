# Decisions

Newest first. Each entry: the decision, why, and who made it.

## 2026-12-01: Camera proof ships in the first playable

Camera proof is RIFT's signature, so it is in the first playable, behind a per-task-type verification gate (measured false approvals, false rejections and cost per verified task). Housemate confirmation and a one-tap appeal cover every task type that has not passed. A witness-only launch was proposed by one judge and declined by Persia.

## 2026-12-01: Manhwa-style system UI is the lead art direction

Reference: manhwa-style level-up systems. Borrow the properties (hard-edged system windows, a blunt "you have been assigned" voice, level-up ceremonies with a stat roll-up, impact lettering with real sound effects, comic-panel framing); never copy a series' look, fonts, sounds or names. Three directions are rendered and Persia picks (web-design process, as for Bloom): manhwa system, ink and gold manuscript, cartographer's survey.

## 2026-12-01: Tech stack

- **Mobile:** React Native with Expo, TypeScript, native modules where the hardware needs them. One team ships both platforms; the hardest AR work still needs some native code.
- **Web:** Next.js for sign-up, the Domain viewer, shared Ledgers and web payments.
- **Backend:** a TypeScript modular monolith (Clean Architecture 16) with the game rules as a shared pure package used by the app and the server (Clean Architecture 20). Proof workers, media workers and the realtime gateway are split out because their load differs. Rust only for a hot path that measurement proves.
- **Data:** managed Postgres with unique constraints, idempotency keys and named isolation levels (DDIA 8, 13); Redis for leaderboards and rate limits fed from the outbox (DDIA 12); an outbox then a Postgres-backed queue, a managed queue when volume demands it; scale in order (DDIA 1).
- **AI:** a model router with a circuit breaker and timeout per vendor (SRE 22); zero-retention tiers only; Claude for the Keeper, Rank Trials and the judging council.
- **Auth and payments:** passkeys plus Sign in with Apple and Google; Stripe on the web and store billing on mobile through one subscription layer. Payments ship in the first release.
- **Hosting:** containers in one region to start; OpenTelemetry; an SLO per journey on p99 with burn-rate alerts (SRE 4).

## 2026-12-01: Judge panel changes adopted

Four judges (architecture and data, security and privacy, product and delivery, and a second model on the biggest bet) each recalled the team's book notes and approved with changes. Adopted: server-authoritative rewards with attestation; redaction validated on device with no upload on failure; an AI cost ceiling per active user and per-user rate limits; isolation levels per race; leaderboards from the outbox; idempotent consumers; no AI calls in transactions; client-made idempotency keys; device gates for camera and AR with a non-AR flow; asynchronous co-op before real-time raids; a production-sized seed from day one.
