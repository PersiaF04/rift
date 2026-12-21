# Shared Ledger privacy and consent (E8.R3, E13.R4, E14)

> **Status:** Spec for issue #114 (Codex review point 3.11). Binds Ledger sharing in `services/api` (#59), Ledger workers (#58), mobile reader `S18` (#60), web viewer `W4` (#78), and account deletion (#81, #119).

Frames never leave the phone unredacted (`AGENTS.md`); a shared Ledger adds a second privacy boundary because it exposes weekly summaries and redacted images outside the player's account.

## 1. Who can share

| Ledger scope | Who may mint / rotate a share link | Who may revoke |
| --- | --- | --- |
| **Solo Ledger** | Ledger owner (`player_id`) only | Owner, moderation, or account deletion |
| **Household Ledger** | Household `lead` (E6.R1) only, subject to §3 consent | Household `lead`, moderation, or deletion; any `member` may withdraw their own consent at any time |

- **Entitlement:** Generating a weekly Ledger requires the paid tier (E12.R1); revoking an existing share link remains available after downgrade or cancellation.
- **Eligibility:** Accounts under the age gate (13+, E1.R5), suspended accounts, or Ledgers under moderation hold (E14.R4) cannot be shared.

## 2. Default visibility and expiry

- **Default visibility:** `private` (owner-only for solo Ledgers; household members-only for household Ledgers). No Ledger is ever shared automatically on generation.
- **Explicit visibility tiers** (chosen per share action):
  - `private` (default): no public URL exists.
  - `friends`: authenticated RIFT friends whose per-friend privacy level allows Ledgers (E10.R1).
  - `link`: logged-out capability URL (`W4`, E13.R4) with an opaque ≥ 128-bit CSPRNG token stored as a SHA-256 hash in Postgres (never sequential IDs or player handles in the URL).
- **Default expiry (`link`):** `7 days` from minting.
- **Allowed expiry options:** `24 hours`, `7 days` (default), or `30 days` (hard maximum — no never-expiring public links in v1).
- **Crawl and referrer controls:** Every `W4` response sends `X-Robots-Tag: noindex, nofollow, noarchive`, `<meta name="robots" content="noindex, nofollow">`, and `Referrer-Policy: no-referrer`.

## 3. Household consent

- **Opt-in by default:** Each household member has a `ledger_share_consent` setting that defaults to `off`, recorded with timestamp and policy version when toggled `on`.
- **Per-member panel gating:** When a household Ledger is shared (or rendered via an active link), every participating member's consent is checked:
  - **Consented (`on`):** member's handle, generated rank badge, and redacted panels appear.
  - **Not consented (`off`) or departed:** their panels and images are **excluded** from the shared view (never shown as blurred placeholders), and `house.won` summaries anonymise or omit them.
- **Solo Ledger with household events:** Sharing a solo Ledger that includes a `house.won` event or another member's spot-check omits other housemates' handles and images unless those members opted in; the owner's own redacted panels still share.
- **No silent re-consent:** Leaving a household or switching consent `off` immediately excludes that member from active household links and triggers cache invalidation (§4).

## 4. Revocation and cache invalidation

- **Triggers:** One-tap revoke by owner / household `lead` (`S18`, `S24`, `W2`), member consent withdrawal (§3), link expiry, moderation takedown (E14.R4), or account deletion (`docs/prd/protocols.md`, E14.R2).
- **Transactional write (`AGENTS.md`):** Minting, rotating, revoking, or withdrawing consent uses a client-generated idempotency key enforced by a unique constraint, takes a row lock (`SELECT ... FOR UPDATE` under `READ COMMITTED`, or `SERIALIZABLE` on concurrent mint/revoke), and writes a `ledger.share.revoked` or `ledger.consent.withdrawn` outbox event in the same transaction.
- **Post-revocation / expiry HTTP behaviour:** `W4` returns HTTP `410 Gone` and renders the designed expired-link page (`docs/prd/screens.md` W4) for both expired and revoked tokens, leaking neither owner identity nor revocation reason.
- **Cache and media invalidation:**
  - `W4` HTML/JSON responses send `Cache-Control: no-store` (never cached by shared proxies).
  - Panel images and OG images are served via short-lived signed URLs (TTL ≤ 5 minutes) keyed by `revocation_epoch`; no `immutable` or long-lived public `max-age` headers.
  - The outbox consumer purges CDN surrogate keys (`ledger-share:<share_id>`, `ledger-media:<ledger_id>`) with an invalidation SLO of **≤ 60 seconds** from commit.
  - **OG image privacy:** Because third-party chat unfurlers cache previews outside RIFT's control, the `W4` OG image contains **no room photos** — only the Ledger title, week range, rank badge, and Keeper headline. Once revoked or expired, the OG endpoint returns `410 Gone`.

## 5. What a viewer sees (`W4`)

| Category | Shown to a logged-out `W4` viewer | Never shown |
| --- | --- | --- |
| **Identity** | Owner's handle and generated rank badge (no face upload, E1.R6); opted-in housemates only | Real name, email, internal IDs, non-consenting housemates, household invite links/QR |
| **Panels & copy** | Week date range, Ledger title, templated Keeper narration (E7.R3), impact lettering, panel headlines | Private notes, appeal history, exact capture timestamps, custom room addresses |
| **Media** | Redacted-only panel images (fail-closed, E8.R1) with EXIF/GPS stripped | Unredacted frames, raw uploads, EXIF/GPS metadata, room photos in OG tags |
| **Actions** | Primary CTA: `Get RIFT` (`screens.md` W4); one-tap `Report` for moderation (E14.R4) | Free-text replies/comments to strangers (E10.R5) |

- **Expired / revoked state:** Zero panels, zero owner handle, zero Ledger OG metadata, and the designed W4 expired-link page.
