# Automated `npm stage publish` on Push (`v0.1.2`) — Design

**Date:** 2026-12-09 · **Status:** Approach 1 approved by Ehab

## Intent & Why

Update `.github/workflows/publish.yml` so pushing a new package version (starting with **`0.1.2`**) automatically stages the release on npm via `npm stage publish --provenance --access public` after all cross-OS CI matrix checks pass, deferring 2FA approval (`npm stage approve <stage-id>`) to the maintainer.

## Goals

- Bump `package.json`, `package-lock.json`, and `CHANGELOG.md` to **`0.1.2`**.
- Trigger the `publish` (stage) job after `test` passes on `push` to `main`, `feat/v1`, or `v*` tags (never on `pull_request` or untrusted branches).
- Move `concurrency` from workflow level to job level:
  - `test` job cancels superseded runs on rapid branch/PR pushes (`cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}`).
  - `publish` job serializes under `${{ github.workflow }}-publish` with `cancel-in-progress: false` so an active `npm stage publish` is never aborted mid-upload.
- Enforce **`npm >= 11.15.0`** (minimum npm CLI version supporting `npm stage publish`) before running `npm stage publish`.
- Keep push runs idempotent on commits that do not bump `version`:
  1. Pre-check `npm view "ehab-encrypt@${PKG_VERSION}" version`: if already live on npm, log notice and exit `0`.
  2. Run `npm stage publish --provenance --access public`: if npm reports `${PKG_VERSION}` was already staged/published on an earlier push (pending 2FA approval), log notice and exit `0`; fail closed on any real auth, provenance, or network failure.
  3. On `v*` tag pushes, keep the strict `GITHUB_REF_NAME == "v${PKG_VERSION}"` check.
- Parse `(staged with id <stageId>)` when present and write a one-line `npm stage approve <stageId>` instruction to `$GITHUB_STEP_SUMMARY`.

## Non-Goals

- Auto-approving staged releases inside CI (impossible by design — `npm stage approve` requires interactive human 2FA).
- Changing the 4-cell `{ubuntu-latest, windows-latest} × {Node 22, Node 24}` `test` matrix.

## Anti-Goals

- Running both `npm stage publish` and `npm publish` in CI (version collision).
- Failing normal non-release commits on `main` / `feat/v1` when `package.json` `version` is already live or already staged.
- Swallowing genuine authentication (`ENEEDAUTH` / `E401`), provenance (`E422`), or build errors.

## Constraints

- Zero hardcoded secrets; top-level `permissions: { contents: read }`; `id-token: write` scoped strictly to `publish`.
- Compatible with both secretless npm OIDC Trusted Publishing (`--allow-stage-publish` / Trusted Publisher) and `secrets.NPM_TOKEN` without polluting `~/.npmrc` when `NPM_TOKEN` is unset.
- All hand-written `.ts` files (`test/ci-workflow.test.ts`) remain `<= 80` lines.

## Approaches Considered

| # | Approach | Trade-off | Decision |
|---|---|---|---|
| **1** | Registry pre-check (`npm view`) + already-staged idempotency on `main`, `feat/v1`, and `v*` tags | ~1s `npm view` check; works on branch pushes, manual re-runs, and follow-up commits | **Picked** |
| 2 | `git diff` version-change detection only | Skips staging if a version-bump commit had a test fixup in the next commit or on manual re-runs | Rejected |
