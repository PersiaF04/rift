## Summary

Closes #

## Verification

- [ ] `npm test` passes

## Contracts change protocol (if touching `packages/contracts/`)

See `docs/prd/protocols.md#contracts-change-protocol`.

- [ ] Schema diff included and `packages/contracts/package.json` `version` bumped (additive = minor, breaking = major)
- [ ] Contract tests added/updated under `test/contracts/`
- [ ] Consumer review: `"ok for apps"` (Devin lane)
- [ ] Consumer review: `"ok for workers"` (Codex lane)
- [ ] Breaking change only: previous contract version stays served until both consumers migrate
- **Lanes to follow:** none
