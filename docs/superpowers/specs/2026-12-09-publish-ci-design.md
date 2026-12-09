# CI & Tag-Gated npm Publish (`publish.yml`) — Design

**Date:** 2026-12-09 · **Status:** Approach 1 approved by Ehab

## Intent & Why

Automate continuous verification of every commit and pull request on GitHub, and publish `ehab-encrypt` to npm with cryptographic provenance only when a version tag (`v*`) is pushed and every check passes.

## Goals

- Single workflow file at `.github/workflows/publish.yml`.
- Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, a compiled `./dist/index.js` async/sync smoke check, and `npm pack --dry-run` on every branch push, `v*` tag push, and pull request across `{ubuntu-latest, windows-latest} × {Node 22, Node 24}`.
- Gate npm publishing behind `startsWith(github.ref, 'refs/tags/v')` and `needs: test`.
- Fail closed before publishing if the pushed git tag (e.g. `v0.1.0`) does not match `package.json` `version` (`0.1.0`).
- Publish with `npm publish --provenance --access public`, supporting both secretless npm OIDC Trusted Publishing (`id-token: write`) and `secrets.NPM_TOKEN` fallback.

## Non-Goals

- Automatic version bumping or changelog generation inside CI (tags are created explicitly via `npm version` / `git tag`).
- Deploying documentation sites or running `bench/compare-bcrypt.mjs` on shared CI runners (noisy hardware timings).

## Anti-Goals

- Granting `id-token: write` or exposing `NPM_TOKEN` to untrusted pull requests or the `test` matrix job.
- Publishing when any OS/Node matrix cell fails or when tag and `package.json` version diverge.
- Passing an empty `NODE_AUTH_TOKEN=""` into `.npmrc` (which breaks secretless npm OIDC Trusted Publishing).

## Constraints

- Zero hardcoded secrets (`credential-encryption-and-security` invariant); default workflow permissions locked to `contents: read`.
- `node --test` runs `.ts` tests directly without flags (requires Node `>= 22.18` on the 22.x line and Node `24.x`, satisfied by `actions/setup-node@v4` with `'22'` and `'24'`).
- Cancel redundant in-progress CI runs on the same branch/PR, **never** cancel `v*` tag publish runs (`cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}`).

## Approaches Considered

| # | Approach | Trade-off | Decision |
|---|---|---|---|
| **1** | Cross-OS matrix (`ubuntu-latest` + `windows-latest`, Node 22 & 24) + `v*` tag-gated provenance publish | ~25s extra Windows runner time; catches Windows/POSIX `worker_threads` & `file://` regressions and releases via git tags | **Picked** |
| 2 | Linux-only matrix (`ubuntu-latest`, Node 22 & 24) + `v*` tag publish | Slightly faster CI, misses Windows path/worker/TTY regressions | Rejected |
| 3 | Matrix CI + GitHub Release UI trigger (`release: [published]`) | Extra manual browser step after tagging | Rejected |

## Workflow Design (Builder Specification)

1. **Triggers (`on`):**
   - `push`: all branches (`branches: ['**']`) and version tags (`tags: ['v*']`).
   - `pull_request`: all branches.
2. **Top-level security & concurrency:**
   - `permissions: { contents: read }`
   - `concurrency`: group `${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: ${{ !startsWith(github.ref, 'refs/tags/v') }}`.
3. **Job 1 — `test`:**
   - `strategy.matrix`: `os: [ubuntu-latest, windows-latest]`, `node: ['22', '24']` (`fail-fast: false` so all OS/Node failures are visible at once).
   - Steps: `actions/checkout@v4` → `actions/setup-node@v4` (`cache: 'npm'`) → `npm ci` → `npm run typecheck` → `npm test` → `npm run build` → smoke-verify `./dist/index.js` (`hash`, `compare`, `hashSync`, `compareSync`) → `npm pack --dry-run`.
4. **Job 2 — `publish`:**
   - Runs on `ubuntu-latest` (Node `24`), `needs: test`, `if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')`.
   - Job-scoped `permissions: { contents: read, id-token: write }`.
   - Steps: `actions/checkout@v4` → `actions/setup-node@v4` (`node-version: '24'`, `cache: 'npm'`) → verify `GITHUB_REF_NAME == "v$(pkg.version)"` → `npm ci` → `npm run build` → upgrade npm if `< 11.5.1` (for OIDC Trusted Publishing compatibility) and publish with `npm publish --provenance --access public` (writing `_authToken` to `~/.npmrc` only when `secrets.NPM_TOKEN` is non-empty so secretless OIDC works cleanly).
