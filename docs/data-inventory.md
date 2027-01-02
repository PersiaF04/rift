# RIFT data inventory

Living inventory of every data store and external processor (E14.R1, `AGENTS.md`, issue #82). Cross-checked against `docs/architecture/architecture.yaml`; must stay in sync with export (#80) and 30-day account deletion (#81, #119).

## Binding privacy rules

- **Frames never leave the phone unredacted.** On-device redaction failure returns `null` and blocks upload (`apps/mobile/src/lens/redact.ts`, `proof.ts`). Each camera proof carries a redaction receipt (verdict and region count only, no pixels or boxes), and intake refuses a camera proof without one (`services/api/src/modules/proof/redaction-receipt.ts`).
- **Zero-retention AI tiers only.** Every external AI vendor (`vision-ai`, `realtime-ai`, `voice-ai`) runs on a zero-retention, no-training tier; live frames are never stored.
- **Export & deletion (E14.R2).** Players can export all owned JSON records and kept images (#80) and delete their account with hard delete within 30 days, leaving minimal audit tombstones only (#81, #119).
- **No secrets in git.** `.env.example` lists variable names only; credentials live in the host secret store.

## Inventory by store and external system

| System (`architecture.yaml`) | Data held | Sensitivity | Retention & protection | Export / Delete |
| --- | --- | --- | --- | --- |
| `mobile` (on-device) | Raw camera frames (RAM only), redacted frames prior to upload, `local_only` redaction audit metadata (`audit/sample.ts`), auth session tokens (OS keychain) | High (raw frames), Low (audit counts) | Raw frames discarded immediately; audit rows never hold image data; tokens in OS keychain | Local wipe on sign-out / uninstall |
| `db` (Postgres) | Accounts (handle, auth subject, passkey public keys and sign counts (`identity-credentials.sql`), age-gate/terms version, timezone), households/roles/invites, quests/rota/claims, nonces, proof metadata, verdicts (status and the judge's rejection reason, at most 280 characters; `proof_verdict_reason.sql`), appeals, XP/ranks/Echoes, subscription provider IDs & entitlements, house-chat links (Telegram/WhatsApp chat ID, opt-in; no messages or images) and delivered outbox positions (`house-chat.sql`), Keeper tone and quiet hours (`keeper-settings.sql`), notification preferences: quiet hours, kinds turned off, weekly cap, smart send (`notification-settings.sql`), the push-mirror inbox: each sent notification's kind, title, body, deep-link target and read time (`notification-inbox.sql`), player profiles: handle, timezone, energy pattern (`player-profiles.sql`), quests players add themselves (`custom-quests.sql`), in-app problem reports (description, screen name, redacted screenshot reference only; `problem-reports.sql`), data export requests: when each was asked for and when its download expires (`data-exports.sql`), linked services: which service a player linked, its status and the public handle it reports, no tokens (`linked-services.sql`; in the export under `account.linked_services`), outbox, tombstones | PII (account), Confidential (proofs/households) | Encrypted at rest/in transit; unique constraints for idempotency; nonces expire (5 min, #169) | Full JSON export (#80); hard delete <=30 d, anonymised audit tombstones kept (#81) |
| `cache` (Redis) | Derived weekly leaderboards, per-user rate-limit counters, realtime presence | Low (IDs & scores) | Short TTL; rebuildable from Postgres outbox; no frames or contact PII | Not exported (derived); evicted on delete (#119) |
| `media-store` (Encrypted object storage) | Player-kept redacted proof frames, generated weekly Ledger panels and narration audio | Confidential (home photos, redacted) | Encrypted at rest with per-purpose keys; purged on schedule; live frames never stored | Included in export (#80); hard deleted <=30 d (#81) |
| `vision-ai` (External VLM / Claude) | Redacted proof frames (on doubt/appeal only), spoken Recall transcripts, Keeper template fill inputs | Confidential | **Zero-retention** tier, no model training, TLS in transit; EXIF stripper in place but not yet wired to an upload path (#170) | Ephemeral; not retained by vendor |
| `realtime-ai` (External live voice/vision) | Live Keeper audio/video frames over `wss` using short-lived server-issued tokens | Confidential | **Zero-retention** tier, ephemeral session, no server persistence | Ephemeral; not retained by vendor |
| `voice-ai` (External TTS / image gen) | Keeper script text, Ledger narration text, Echo portrait prompts | Low | **Zero-retention** tier; no user room photos sent | Ephemeral; outputs in `media-store` |
| `payments` (Stripe, App Store, Google Play) | Billing identity, checkout/subscription state, store transaction IDs | Financial (no raw PANs in RIFT) | Provider-managed PCI scope; RIFT keeps provider IDs & entitlement status only | Subscription history exported; tax/billing tombstones retained as required by law |
| `identity` (Passkeys, Apple/Google, App Attest, Play Integrity) | Sign-in assertions, device attestation tokens bound to server nonce | Auth / Security | Tokens verified and discarded; only public key IDs and verification outcomes kept | Auth links removed on account delete |
| `chat-providers` (Telegram Bot API, WhatsApp Cloud API) | Text-only rota, turn and verdict summaries sent to opted-in household test chats; never proof images or media | Low (household chore text) | TLS in transit; allowlisted test chats only until launch; RIFT stores chat link ID only | Unlink removes link row; chat history governed by chat provider |
| `telemetry` (`services/api/src/telemetry/`) | OTel traces, HTTP metrics, stdout JSON logs | Low (operational) | Spans omit URL, query, headers; `PRIVATE_FIELD` drops secrets/PII (scrubbed recursively at every depth, including nonce, invite, frame and image keys) | Operational only; no player PII |

## Review notes (2026-12-21)

- Verified `apps/mobile/src/audit/sample.ts` strips frame/URI fields via field-by-field `toAuditRow`.
- Verified `services/api/.env.example` contains variable names only (`DATABASE_URL`, `RIFT_TEST_DATABASE_URL`).
- Verified `services/api/src/telemetry/log.ts` strips `PRIVATE_FIELD` on top-level log fields; nested objects and arrays are scrubbed recursively and `nonce|invite|frame|image` are covered (`test/api/log-scrub.test.mjs`).
