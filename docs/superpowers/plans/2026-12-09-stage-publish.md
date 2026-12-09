# Automated `npm stage publish` on Push (`v0.1.2`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update `.github/workflows/publish.yml` to automatically run `npm stage publish --provenance --access public` on pushes to `main`, `feat/v1`, or `v*` tags whenever `package.json` holds an unstaged/unpublished version, and bump the package version to `0.1.2`.

**Architecture:** Two-job GitHub Actions workflow (`test` cross-OS Node 22/24 matrix with cancellable job-level concurrency, followed by `publish` on `ubuntu-latest` Node 24 serialized with `cancel-in-progress: false`, `npm >= 11.15.0` guard, registry `npm view` pre-check, and already-staged idempotency), verified by `test/ci-workflow.test.ts` (`<= 80` lines).

**Tech Stack:** GitHub Actions (`actions/checkout@v4`, `actions/setup-node@v4`), Node 22 & 24, npm CLI `>= 11.15.0` (`npm stage publish --provenance --access public`), `node:test`, TypeScript 7.

**Spec:** `docs/superpowers/specs/2026-12-09-stage-publish-design.md`

## Global Constraints

- Zero runtime or new dev dependencies; every hand-written `.ts` file must stay `<= 80` lines.
- Top-level workflow `permissions` locked to `contents: read`; `id-token: write` scoped strictly to the `publish` job.
- Zero hardcoded secrets or `||` credential fallbacks (`credential-encryption-and-security` invariant).
- `test` job cancels superseded branch/PR runs; `publish` job uses job-level `concurrency` with `cancel-in-progress: false`.
- `tsconfig.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`.

## Review Focus

- Rapid back-to-back commits on `feat/v1` or `main` → top-level concurrency must NOT cancel an in-flight `publish` job; job-level `concurrency` puts `cancel-in-progress: false` on `publish` and cancellable concurrency on `test`.
- Runner Node 24 shipping npm `< 11.15.0` → `npm stage publish` would fail as an unknown command unless npm is upgraded whenever `< 11015000` (both OIDC and `NPM_TOKEN` paths).
- Follow-up commit pushed before maintainer runs `npm stage approve` (or after `0.1.2` is approved) → `npm view` skips live versions cleanly, and already-staged registry responses exit `0` without masking real `E401`/`E422`/network errors.
- `v*` git tag pushed whose name mismatches `package.json` `version` → still fails closed before staging.
- Untrusted `pull_request` or non-release branch push → blocked by `if: github.event_name == 'push' && (github.ref == 'refs/heads/main' || github.ref == 'refs/heads/feat/v1' || startsWith(github.ref, 'refs/tags/v'))`.

---

### Task 1: Update contract test, `.github/workflows/publish.yml`, and bump to `0.1.2`

**Files:**
- Modify: `test/ci-workflow.test.ts` (`<= 80` lines)
- Modify: `.github/workflows/publish.yml`
- Modify: `package.json`, `package-lock.json`, `CHANGELOG.md`

**Interfaces:**
- Consumes: `package.json` (`version: "0.1.2"`, `repository.url`, `scripts.test`).
- Produces: `.github/workflows/publish.yml` (`test` and `publish` jobs using `npm stage publish --provenance --access public`).

- [x] **Step 1: Update `test/ci-workflow.test.ts` (`<= 80` lines) for the new `npm stage publish` & `0.1.2` contract**

Assert:
1. Top-level `permissions:\n  contents: read`, no top-level `concurrency:` (moved to job level so `test` cancellation cannot abort an active `publish` job).
2. `test` job has job-level `cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}` and `{ubuntu-latest, windows-latest} × {Node 22, Node 24}` matrix + `./dist/index.js` smoke check + `npm pack --dry-run`.
3. `publish` job has `needs: test`, `if` gating `push` on `refs/heads/main`, `refs/heads/feat/v1`, or `refs/tags/v*`, job-level `cancel-in-progress: false`, `id-token: write`, `11015000` (`npm >= 11.15.0`) upgrade check unconditionally before `npm stage publish`, `npm view` pre-check, conditional `NPM_TOKEN` `.npmrc` setup, `npm stage publish --provenance --access public` (and **not** bare `npm publish --provenance`), and `$GITHUB_STEP_SUMMARY` stage-id hint.
4. `package.json` `version` is `'0.1.2'`, `repository.url` matches `git+https://github.com/MEhabMohamed/ehab-encrypt.git`, and `scripts.test` uses `"test/**/*.test.ts"`.

- [x] **Step 2: Run `node --test test/ci-workflow.test.ts` to verify RED**

Run: `node --test test/ci-workflow.test.ts`
Expected: FAIL on the updated `publish.yml` and `0.1.2` assertions.

- [x] **Step 3: Implement `.github/workflows/publish.yml` and bump `package.json`, `package-lock.json`, and `CHANGELOG.md` to `0.1.2`**

Ensure `npm >= 11.15.0` check runs regardless of `NPM_TOKEN`, `npm view "ehab-encrypt@${PKG_VERSION}" version` skips already-published versions cleanly, `npm stage publish --provenance --access public` handles already-staged duplicate responses idempotently while failing closed on any other non-zero exit code, and `GITHUB_STEP_SUMMARY` logs `npm stage approve <stage-id>` when newly staged.

- [x] **Step 4: Verify GREEN across typecheck, full test suite, build, pack dry-run, 80-line limit, and secret scanner**

Run:
- `npm run typecheck` → exit 0
- `npm test` → 54/54 pass
- `npm run build` → exit 0
- `npm pack --dry-run --cache "$env:TEMP\npm-cache"` → `ehab-encrypt-0.1.2.tgz`
- `test/ci-workflow.test.ts` line count `<= 80`
- `scan-secrets.mjs` → `[OK]`
