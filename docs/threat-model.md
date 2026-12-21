# RIFT threat model

Security review of attestation, redaction, payments and households (E14.R5, issue #82). Grounded in `main` and `docs/architecture/architecture.yaml`; findings are filed as issues and ready for Codex adversarial review (`docs/prd/protocols.md`).

## Trust boundaries

- **Untrusted:** mobile and web clients (`apps/mobile`, `apps/web`), device clocks, client-side `WeakSet` checks, unverified webhooks, invite links.
- **Authoritative:** `services/api`, Postgres (`db`) with unique constraints and named isolation, `packages/rules` reward calculation.
- **External (least-privilege):** zero-retention AI vendors (`vision-ai`, `realtime-ai`, `voice-ai`), payment providers (`payments`), identity and device integrity (`identity`).

## Attestation

| Threat | Surface / code | Severity | Existing control & required mitigation | Issue |
| --- | --- | --- | --- | --- |
| Forged `placeholder` attestation | `services/api/src/modules/proof/attestation.ts`, `apps/mobile/src/lens/proof.ts` | High | Done (#436): `checkAttestation` rejects `placeholder` unless `RIFT_ATTESTATION_MODE=replay`, which is ignored when `NODE_ENV=production`. | #169 |
| Attestation reuse over tampered frames | `services/api/src/modules/proof/types.ts` | High | Done (#436): production requires `attestation.clientDataHash` = `clientDataHash(nonce, riftId, beforeSha256, afterSha256)` and passes it to the vendor verifier, which must check the token signs it. Mobile still sends neither hashes nor a real attestation. | #169 |
| Nonce table flooding / stockpiling | `services/api/src/modules/proof/nonce.ts`, `pg-intake.ts`, `db/proof_nonces.sql` | Medium | 5 min TTL and atomic conditional `UPDATE`. Done: `expires_at` and active-per-player indexes, `pruneNonces`, and a per-player cap of 5 active nonces (SERIALIZABLE count-then-insert, `NonceLimitError` with `retryAfterSeconds`). Still to wire: the scheduled prune job, the HTTP 429 + Retry-After mapping, and mobile handling of a refused nonce. | #169 |
| Capture time-travel & duplicate replay | `apps/mobile/src/lens/proof.ts`, `services/api/src/modules/proof/submit.ts`, `db/proof_frames.sql` | Medium | Client `capturedAt` order is spoofable. Server enforces the 5 min single-use nonce window and rejects any frame SHA-256 already backing a proof (any player, before or after) and identical before/after, in the SERIALIZABLE intake tx. | #169 |

## Redaction

| Threat | Surface / code | Severity | Existing control & required mitigation | Issue |
| --- | --- | --- | --- | --- |
| Reversible face/document pixelation | `apps/mobile/src/lens/redact.ts` | High | Fails closed (`null` never uploads, `WeakSet` gate). Coarse 6-block mosaic can be reversed; must solid-fill faces and documents before native camera lands. | #158 |
| Unredacted text regions & EXIF/GPS leak | `apps/mobile/src/lens/redact.ts`, `audit/sample.ts` | High | `audit/sample.ts` tracks `text` regions, but `redact.ts` only handles `face`, `screen`, `document`. Add `text` parity, strip EXIF/GPS on upload, and require a redaction receipt at proof intake. | #170 |
| Sensitive fields leaking to logs | `services/api/src/telemetry/log.ts` | Medium | `PRIVATE_FIELD` drops top-level keys; spans omit URLs/queries/headers. Must scrub nested objects recursively and add `nonce`, `invite`, `frame`, `image`. | #170 |
| AI vendor retention of room frames | `docs/architecture/architecture.yaml` | High | `AGENTS.md` mandates zero-retention tiers only. Enforce vendor zero-retention headers/contracts in workers and never log frame URLs (`docs/data-inventory.md`). | #170 |

## Payments

| Threat | Surface / code | Severity | Existing control & required mitigation | Issue |
| --- | --- | --- | --- | --- |
| Forged or replayed webhooks | `payments` -> `services/api` (#73, #74) | High | Not built yet. Must verify Stripe HMAC + timestamp window, Apple JWS chains, and Google RTDN signatures before parsing payloads. | #171 |
| Double-grant or out-of-order downgrade | Entitlement updates (#73, #118) | High | Must dedupe `event_id` by unique constraint in the same DB transaction as entitlement updates and reject stale events via monotonic timestamps/periods. | #171 |
| Cross-account receipt restore sharing | Mobile restore flow (#74, #118) | Medium | Must bind `original_transaction_id` / purchase token to one `player_id` with a unique constraint; reject conflicting restores. | #171 |

## Households

| Threat | Surface / code | Severity | Existing control & required mitigation | Issue |
| --- | --- | --- | --- | --- |
| Invite brute-force or stale reuse | `apps/mobile/src/api/types.ts`, #48 | High | Expiry field exists on client type. Server must issue >=128-bit cryptographic tokens, support lead revocation, and rate-limit join attempts per IP and user. | #172 |
| Cross-household IDOR & role escalation | `services/api/src/modules/households/` (#48, #50) | High | Module is an empty port today. Every mutation (invites, disputes, house-chat opt-in) must enforce server-side `household_id` membership and `lead`/`member` roles. | #172 |
| Spot-check collusion & rota claim races | `apps/mobile/src/house/rota.ts`, #50 | Medium | Client preview resolves ties locally. Server must enforce `checker_id <> proof_owner_id`, audit mutual rubber-stamping, and guard rota claims with `SELECT ... FOR UPDATE` + unique slot constraint. | #172 |
| House group-chat data leakage | Opt-in Telegram/WhatsApp (#51) | Medium | Opt-in defaults off. Only leads bind chat webhooks; outbound Keeper posts must never include proof images or private player identifiers. | #172 |

## Findings filed

- **#158** (existing): Solid-fill faces and documents in `apps/mobile/src/lens/redact.ts` before native camera lands.
- **#169**: Block `placeholder` attestation in prod, bind payload hash, cap/prune `nonces`, and enforce server-side anti-replay checks.
- **#170**: Add `text` region parity, strip EXIF/GPS, require redaction receipt at intake, and recursively scrub `PRIVATE_FIELD` in logs.
- **#171**: Verify Stripe/Apple/Google webhook signatures, enforce monotonic idempotent entitlements, and bind store receipts to one player.
- **#172**: Harden household invite tokens, membership/role authz, spot-check anti-collusion, and rota claim isolation.
