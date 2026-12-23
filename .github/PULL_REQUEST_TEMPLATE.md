## Summary

<!-- What changed and why. Link the issue (e.g. Closes #107). -->

## Validation

<!-- Commands run and their results. -->

## Contracts change protocol (required when touching `packages/contracts`)

See [docs/prd/protocols.md](docs/prd/protocols.md#contracts-change-protocol).

- [ ] PR changes `packages/contracts` (and `test/contracts`) only
- [ ] `packages/contracts/package.json` `version` bumped (additive = minor, breaking = major)
- [ ] Schema diff and contract tests included; lanes that must follow: <!-- e.g. apps, workers -->
- [ ] Consumer review: `ok for apps` (Devin lane)
- [ ] Consumer review: `ok for workers` (Codex / worker lane)
- [ ] Breaking changes keep the old version served until both consumers have moved
