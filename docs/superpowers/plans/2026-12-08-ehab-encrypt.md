# ehab-encrypt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a zero-dependency, bcrypt-style password hashing library built on Balloon hashing over SHAKE256.

**Architecture:** A generic Balloon core (`src/core/balloon.ts`) parameterised by a hash function; a SHAKE256 binding plus balanced input encoding (`src/core/encode.ts`, `src/core/shake.ts`); a PHC-format codec (`src/format.ts`); the public API (`src/index.ts`) with sync paths inline and async paths on a `worker_threads` pool (`src/worker/*`).

**Tech Stack:** TypeScript 5.9+, Node ≥ 22.12, `node:test`, `node:crypto`, `node:worker_threads`.

**Spec:** `docs/superpowers/specs/2026-12-08-ehab-encrypt-design.md`

## Global Constraints

- Zero runtime dependencies. Dev deps: `typescript`, `@types/node`, `bcrypt`.
- Block size 1024 bytes; salt 32 bytes; digest 32 bytes; `s = 2^m`.
- Bounds: `m ∈ [10,20]`, `t ∈ [1,32]`, `d ∈ [1,8]`, password ≤ 4096 UTF-8 bytes (NFC), pepper key ≥ 32 bytes, pepper id `/^[A-Za-z0-9_-]{1,32}$/`.
- Format: `$ehab$v=1$m=<m>,t=<t>,d=<d>[,k=<id>]$<b64 salt>$<b64 digest>` (unpadded standard base64).
- Domain strings: `"ehab-encrypt/v1"` (seed), `"ehab-encrypt/v1/al-hisab"` (extract).
- tsconfig: `strict`, `noUnusedLocals`, `noUnusedParameters`, `rewriteRelativeImportExtensions`.

## Review Focus

- Corrupted / truncated / hand-edited hash strings → `TypeError`, never a crash or silent `true`.
- Attacker-supplied hash with `m=30` → rejected before allocating.
- Same password in NFC vs NFD Unicode form → same verification result.
- Passwords longer than 72 bytes differing only after byte 72 → different hashes (bcrypt regression).
- Async `hash`/`compare` called concurrently (e.g. 8 at once) → all resolve correctly, process exits cleanly (workers unref'd).

---

### Task 1: Repo scaffold + generic Balloon core with reference vector

**Files:** Create `package.json`, `tsconfig.json`, `.gitignore`, `LICENSE`, `src/core/balloon.ts`; Test `test/balloon.test.ts`

**Interfaces — Produces:**
- `type HashFn = (parts: readonly (Uint8Array | number)[], outLen: number) => Uint8Array` (numbers → u64le)
- `balloon(hashFn: HashFn, password: Uint8Array, salt: Uint8Array, sCost: number, tCost: number, delta: number, blockLen: number): Uint8Array` — returns `buf[s-1]`; `sCost` must be a power of two.

- [ ] Test: `balloon(sha256Fn, utf8("hunter42"), utf8("examplesalt"), 1024, 3, 3, 32)` hex equals `716043dff777b44aa7b88dcbab12c078abecfac9d289c5b5195967aa63440dfb`; non-power-of-two `sCost` throws `RangeError`.
- [ ] Run `npm test` → FAIL (module missing). Implement. Run → PASS. Commit.

### Task 2: Encoding + SHAKE256 binding + `derive`

**Files:** Create `src/core/encode.ts`, `src/core/shake.ts`, `src/core/derive.ts`; Test `test/derive.test.ts`

**Interfaces — Produces:**
- `enc(x: Uint8Array): Uint8Array` (u64le length ‖ x); `u64le(n: number): Uint8Array`
- `shake256: HashFn`
- `normalizePassword(p: string | Uint8Array): Uint8Array` (NFC, ≤ 4096 bytes else `RangeError`)
- `derive(password: Uint8Array, salt: Uint8Array, p: Params, pepper?: Pepper): Uint8Array` (32 bytes)
- `interface Params { m: number; t: number; d: number }`, `interface Pepper { id: string; key: Uint8Array }`, `validateParams(p: Params): void`

- [ ] Tests: `enc` of `"ab"` is `02 00 00 00 00 00 00 00 61 62`; `derive` deterministic for same inputs and m=10; differs when any of password/salt/m/t/d/pepper changes; NFC vs NFD `"é"` normalise equal; 4097-byte password throws `RangeError`; two 80-byte passwords differing at byte 75 derive differently; `validateParams({m:21,…})` throws.
- [ ] Fail → implement → pass → commit.

### Task 3: PHC format codec

**Files:** Create `src/format.ts`; Test `test/format.test.ts`

**Interfaces — Produces:** `formatHash(p: Params, salt: Uint8Array, digest: Uint8Array, pepperId?: string): string`; `parseHash(s: string): { params: Params; version: 1; pepperId?: string; salt: Uint8Array; digest: Uint8Array }` (throws `TypeError` on any malformation, validates bounds before returning).

- [ ] Tests: round trip; rejects wrong prefix, `v=2`, missing field, `m=30`, bad base64, salt ≠ 32 bytes, digest ≠ 32 bytes, duplicate/unknown keys, bad pepper id.
- [ ] Fail → implement → pass → commit.

### Task 4: Sync public API

**Files:** Create `src/index.ts`, `src/options.ts`, `src/errors.ts` if needed; Test `test/api-sync.test.ts`

**Interfaces — Produces:** `hashSync`, `compareSync`, `needsRehash`, `getParams`, `DEFAULTS: Params` (per spec signatures).

- [ ] Tests: hash→compare true; wrong password false; two hashes of same password differ (salt); malformed hash throws `TypeError`; pepper round trip; missing pepper key throws; `needsRehash` true when stored m/t/d below options; `getParams` returns params; Uint8Array password accepted.
- [ ] Fail → implement → pass → commit.

### Task 5: Async API on a worker pool + calibrate

**Files:** Create `src/worker/pool.ts`, `src/worker/worker.ts`, `src/calibrate.ts`; Modify `src/index.ts`; Test `test/api-async.test.ts`

**Interfaces — Produces:** `hash(...)`, `compare(...)` returning Promises; `calibrate({ targetMs, t?, d? }): { m, t, d, ms }`.

Pool: lazily created, size `min(4, availableParallelism())`, workers `unref()`ed while idle, messages carry `Uint8Array` inputs; worker resolves `.ts` or `.js` sibling via `import.meta.url`.

- [ ] Tests: async hash verifies with `compareSync` and vice versa; 8 concurrent `compare` calls all correct; errors from workers reject with same error type; `calibrate({targetMs: 50})` returns valid params with `ms > 0`.
- [ ] Fail → implement → pass → commit.

### Task 6: Docs, benchmark, build, security scan

**Files:** Create `README.md`, `SECURITY.md`, `docs/ALGORITHM.md`, `docs/LINEAGE.md`, `bench/compare-bcrypt.mjs`, `CHANGELOG.md`

- [ ] Benchmark ehab defaults vs `bcrypt` cost 10/12 (time + memory); choose `DEFAULTS` within 250–500 ms; record numbers.
- [ ] `npm run build` succeeds; `node -e "import('./dist/index.js')"` hash/compare works.
- [ ] Run `scan-secrets.mjs` → exit 0. Commit.
