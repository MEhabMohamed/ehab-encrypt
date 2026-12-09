# CI & Tag-Gated npm Publish (`publish.yml`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `.github/workflows/publish.yml` to run cross-OS matrix CI on every commit/PR and publish `ehab-encrypt` to npm with cryptographic provenance on `v*` tag pushes.

**Architecture:** Single two-job GitHub Actions workflow (`test` matrix across `{ubuntu-latest, windows-latest} × {Node 22, Node 24}`, followed by a `v*`-tag-gated `publish` job on `ubuntu-latest` Node 24 with job-scoped `id-token: write`), verified by a zero-dependency contract test in `test/ci-workflow.test.ts`.

**Tech Stack:** GitHub Actions (`actions/checkout@v4`, `actions/setup-node@v4`), Node 22 & 24, `node:test`, TypeScript 7, npm provenance (`--provenance --access public`).

**Spec:** `docs/superpowers/specs/2026-12-09-publish-ci-design.md`

## Global Constraints

- Zero runtime or new dev dependencies; every hand-written `.ts` file must stay `<= 80` lines.
- Top-level workflow `permissions` locked to `contents: read`; `id-token: write` scoped strictly to the `publish` job.
- Zero hardcoded secrets or `||` credential fallbacks (`credential-encryption-and-security` invariant).
- `concurrency` cancels superseded branch/PR runs but never cancels `refs/tags/v*` publish runs (`cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}`).
- `tsconfig.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`.

## Review Focus

- `pull_request` or non-tag branch push triggering `publish` → blocked by `if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')` and `needs: test`.
- Rapid commits pushed after a `v*` tag → `cancel-in-progress` evaluates `false` on `refs/tags/v*`, preventing half-finished npm publishes.
- Tag/version mismatch (e.g., `git tag v0.1.1` when `package.json` is `0.1.0`) → `publish` job fails closed before `npm publish`.
- Secretless npm OIDC Trusted Publishing (`secrets.NPM_TOKEN` unset) → empty `NODE_AUTH_TOKEN` is **not** written into `.npmrc`, and npm is ensured `>= 11.5.1` before `npm publish --provenance --access public`.
- Compiled `./dist/index.js` worker resolution (`dist/worker/worker.js`) broken while `.ts` source tests pass → caught in CI by post-build `./dist/index.js` async/sync smoke step on both Linux and Windows.

---

### Task 1: Contract test + `.github/workflows/publish.yml` workflow

**Files:**
- Create: `.github/workflows/publish.yml`
- Test: `test/ci-workflow.test.ts` (`<= 80` lines)

**Interfaces:**
- Consumes: `package.json` scripts (`typecheck`, `test`, `build`) and built entrypoint `./dist/index.js` (`hash`, `compare`, `hashSync`, `compareSync`).
- Produces: `.github/workflows/publish.yml` (`test` and `publish` jobs).

- [x] **Step 1: Write the failing contract test in `test/ci-workflow.test.ts` (`<= 80` lines)**

Assert on `.github/workflows/publish.yml`:
1. File exists, contains no tab indentation, and has top-level `permissions:\n  contents: read`.
2. Triggers cover `push` (`branches: ['**']`, `tags: ['v*']`) and `pull_request`, with `cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}`.
3. `test` job matrix includes `ubuntu-latest`, `windows-latest`, Node `'22'` and `'24'`, `fail-fast: false`, and steps for `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `./dist/index.js` async/sync smoke test, and `npm pack --dry-run`.
4. `publish` job has `needs: test`, `if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')`, `id-token: write`, tag-to-`package.json` version check, conditional `NODE_AUTH_TOKEN` export (only when `NPM_TOKEN` is non-empty, without `registry-url` injecting a blank token in `setup-node`), npm `>= 11.5.1` upgrade guard for OIDC, and `npm publish --provenance --access public`.

- [x] **Step 2: Run test to verify RED**

Run: `node --test test/ci-workflow.test.ts`
Expected: FAIL (`ENOENT: no such file or directory, open '.../.github/workflows/publish.yml'`).

- [x] **Step 3: Implement `.github/workflows/publish.yml`**

Note on OIDC + `NPM_TOKEN` compatibility: In `publish`, omit `registry-url` on `actions/setup-node@v4` (which unconditionally writes `//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}` into `.npmrc` and breaks secretless OIDC when `NODE_AUTH_TOKEN` is unset); instead write `//registry.npmjs.org/:_authToken=${NPM_TOKEN}` to `~/.npmrc` **only** when `NPM_TOKEN` is non-empty, ensure npm `>= 11.5.1` for OIDC Trusted Publishing when secretless, and run `npm publish --provenance --access public`.

- [x] **Step 4: Verify GREEN across typecheck, build, dist smoke check, pack dry-run, secret scan, and full test suite**

Run:
- `npm run typecheck` → exit 0
- `npm run build` → exit 0
- `npm test` → all tests pass (`0` failures)
- `npm pack --dry-run` → exit 0, tarball lists `dist/`, `README.md`, `SECURITY.md`, `LICENSE`, `docs/ALGORITHM.md`, `docs/LINEAGE.md` (and excludes `docs/superpowers/`)
- `test/ci-workflow.test.ts` line count `<= 80`
- `scan-secrets.mjs` → `[OK] No exposed secrets or credential fallbacks found`
