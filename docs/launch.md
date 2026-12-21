# Launch checklist (E20.R3)

The launch gate for milestone M3 (issue #106, `docs/prd/epics-platform.md#e20-launch`). An item is ticked `[x]` only when seen working in production or beta with evidence named. Unticked `[ ]` items name what blocks them.

Status: **not ready for launch.** M0 is still open (`docs/first-playable.md`); none of the five E20.R3 launch gates have live evidence yet.

## Legal

- [ ] **Terms, privacy and cookies published on web.** Terms of service, privacy policy, data inventory summary and cookie choices (decline by default) live and linked from onboarding and store listings. Blocked: #15, #79.
- [ ] **Data inventory and zero-retention AI tiers verified.** `docs/data-inventory.md` matches every stored field and third-party vendor, with zero-retention tiers confirmed for all AI providers and Codex threat-model sign-off recorded. Blocked: #82.
- [ ] **Data rights tested end to end.** Account export (JSON + images) and account deletion (30-day hard delete across Postgres, object storage and derived artefacts, with audit tombstones) verified. Blocked: #80, #81, #119.
- [ ] **Age gate and store privacy labels aligned.** Under-13 exclusion enforced at sign-up (`docs/prd/README.md`), and App Store / Play privacy nutrition labels match `docs/data-inventory.md`. Blocked: #104.

## Support inbox

- [ ] **Monitored inbox and routing live.** Support address configured, linked from legal pages, store listings (#104) and in-app "report a problem" (redacted screenshot), with triage ownership assigned. Blocked: domain and inbox provisioning.
- [ ] **Appeals and statutory SLAs staffed.** Triage queue separates proof appeals (PRD target: 95% resolved within 24 h), billing/cancellation requests (two-tap cancel, grace periods) and privacy/deletion requests (within 30 days). Blocked: #15, #81, #104.

## Status page

- [ ] **Independent status page live.** Hosted off the RIFT API cluster so an API outage cannot take it down; tracks API (`/healthz`, `/readyz`), Proof judging / AI providers, Realtime gateway, Web & billing, and Notifications. Blocked: hosting and vendor setup.
- [ ] **Linked to telemetry and journey SLOs.** Backed by OpenTelemetry exporters (`docs/observability.md`, #92) and per-journey p99 SLOs with burn-rate alerts (#93, #111), with incident update cadence documented and linked from offline/error help. Blocked: #92, #93, #111.

## Crash-free target

- [ ] **Crash reporter wired with privacy scrubbing.** Native (iOS, Android) and web crash reporting live, stripping frames, tokens, idempotency keys and contact details before upload. Blocked: #105.
- [ ] **>= 99.5% crash-free sessions sustained in beta.** Measured over the beta cohort of 50 players on TestFlight and Play internal track (#105) for a 7-day soak with zero open P0 crashes in Lens, redaction, proof submission or billing. Blocked: #105.

## Rollback plan

- [ ] **Mobile staged rollout and kill switches.** Play staged rollout (1% -> 5% -> 25% -> 100%) and App Store phased release configured; halt immediately if crash-free sessions drop below 99.5% or a journey SLO burns. Feature flags (#95) can disable camera/AR or cloud judging without an app store review; API stays backward-compatible for older installed binaries (`packages/contracts`, #107). Blocked: #95, #105, #107.
- [ ] **API, workers and web one-step redeploy.** Immutable container images tagged per commit with tested rollback to the previous known-good tag; database migrations follow expand-and-contract (no destructive drops in the same release as code); backup restore drill recorded. Blocked: #97.
- [ ] **AI and cost fallbacks verified under fault injection.** Circuit breakers hold proofs as `pending verification` on vendor outage (never reject); per-user rate limits (429 with `Retry-After`) and AI cost ceiling active; runbooks for vendor outage, queue backlog and cost spike rehearsed. Blocked: #9, #97, #110.

## Launch sign-off

| Date | Commit | Gate | Owner | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| none yet | | All five E20.R3 gates | | All checklist items above must be `[x]` before launch | not ready |
