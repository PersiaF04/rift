# Decisions

Newest first. Each entry: the decision, why, and who made it.

## 2026-12-21: Linked services supported in v1 (#115)

Proposed for Persia's pick (Codex review 3.5); confirmed on PR approval. No scraping and no third-party session cookies or passwords (#43). Every provider sits behind an adapter port with a fake for tests and `RIFT_PROVIDERS=replay` for offline runs.

- **Coding — GitHub (official API, v1):** GitHub App user-to-server OAuth 2.0 (Authorization Code + PKCE) with REST/GraphQL API. Default scopes: `read:user` (binds immutable numeric `user.id`) plus public repo reads — never classic `repo` or write scopes. Optional private-repo mode uses fine-grained `contents: read` and `metadata: read` on player-selected repositories only.
- **Coding — LeetCode (no direct link in v1):** LeetCode has no official public OAuth API, and scraping or capturing `LEETCODE_SESSION` cookies breaks its terms. LeetCode-style quests verify via a linked GitHub solution commit plus a Keeper Recall check, or via standalone Recall (approach and complexity). Codeforces (official public `user.status` REST API with nonce-in-profile ownership) is deferred to v1.1 unless Persia opts it in.
- **Reading — Open Library + CSV import + Recall (v1):** Goodreads closed new API keys in 2020 and StoryGraph/Kindle have no public APIs, so v1 has no live reading-service OAuth. Book metadata uses the official read-only Open Library API (unauthenticated HTTPS, cached); players can seed shelves from their own Goodreads/StoryGraph CSV export. Reading proof is always the Keeper Recall check (2 questions per chapter), with a server unique constraint so a chapter cannot pay twice (#44).
- **Freshness and anti-replay:** Proofs verify on demand with conditional requests (`ETag` / `If-None-Match`) behind a per-provider circuit breaker and timeout; vendor outages hold a proof as `pending verification`, never `rejected`. External events must be timestamped after the Rift opened (or within 24 h for daily quests) and are deduplicated by a unique `(provider, external_event_id)` constraint. GitHub App user tokens (8 h TTL) refresh automatically via encrypted refresh tokens.
- **Revocation and deletion:** In-app disconnect (S28) revokes the grant at the provider (`DELETE /applications/{client_id}/token`), deletes encrypted tokens, marks the link `disconnected`, and keeps past XP receipts. External revocation (`401`/`403` or `invalid_grant`) marks the link `revoked` on S28 (#47) and stops retries without penalising past awards. Account deletion purges stored tokens, external IDs and imported shelf data.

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
