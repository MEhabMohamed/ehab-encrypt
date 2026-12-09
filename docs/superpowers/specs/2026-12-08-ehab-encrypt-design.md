# ehab-encrypt — Design

**Date:** 2026-12-08 · **Status:** approach A approved by Ehab; full review together once built.

## Intent

An open-source npm library for **hashing and verifying passwords**, used like
[`bcrypt`](https://www.npmjs.com/package/bcrypt) (`hash` → one storable string,
`compare` → boolean), but **harder to crack** and **post-quantum minded**. Its
structure, naming, testing discipline and documentation come from
al-Khwarizmi's and Ibn al-Haytham's work (see
`D:\Coding\Github clones\khwarizmi-ibn-al-haytham-research\09-from-history-to-ehab-encrypt.md`).

"Harder to crack" means: more expensive per guess *in memory and time* for GPU /
ASIC attackers. It does **not** mean a more convoluted recipe — complexity alone
adds nothing because the attacker runs the same code.

## Goals

- `hash` / `compare` async (off the main thread) + `hashSync` / `compareSync`, mirroring bcrypt.
- Memory-hard: default uses MiBs of RAM per guess (bcrypt uses ~4 KiB).
- Post-quantum hygiene: SHA-3 family (SHAKE256, FIPS 202 — the XOF inside ML-KEM / ML-DSA / SLH-DSA), 256-bit random salt, 256-bit output.
- Self-describing, versioned PHC-style hash string so parameters can be raised later (`needsRehash`).
- No 72-byte truncation (bcrypt's known limit); Unicode-safe (NFC), so Arabic passwords behave predictably.
- Optional **pepper** (server secret) with key id for rotation.
- Zero runtime dependencies (Node built-ins only).
- Verified correctness: the Balloon core reproduces published reference test vectors.

## Non-goals

- Reversible encryption of passwords (impossible by design — one-way only).
- Browser support in v1 (relies on `node:crypto` SHAKE256 and `worker_threads`).
- Verifying legacy bcrypt hashes inside the library (documented migration recipe instead).
- Lattice / KEM primitives: they solve key exchange and signatures, not password hashing.

## Anti-goals (failure even if it "works")

- Any custom, unreviewed mixing math in the security core.
- Silent truncation or silent `false` on corrupted hashes that hides bugs.
- An attacker-supplied hash string able to force huge memory/CPU (DoS).
- Timing leaks in comparison.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **A** | Proven Balloon hashing core on SHAKE256; history shapes stages, encoding, tests, calibration | Strong & honest; historical math is structural, not the security source | **Picked** |
| B | Novel prime/modular mixing inside the memory fill | More "original", but unreviewed and easy to weaken | Rejected |
| C | Everything from scratch | Classic way homemade crypto gets broken | Rejected |

## The algorithm (v1)

Primitive: `H(parts…, outLen) = SHAKE256(concat(parts), outLen)`. Integers in
`parts` are 8-byte little-endian (positional numerals, fixed width).

**Stage 0 — al-muqabala of inputs (balanced encoding).**
`seed = H(enc("ehab-encrypt/v1"), enc(paramsString), enc(pepperId), enc(pepperKey), enc(password), enc(salt), 64)`
where `enc(x) = u64le(len(x)) ‖ x` (unambiguous, like SP 800-185 `encode_string`).

**Stages 1–3 — Balloon hashing** (Boneh, Corrigan-Gibbs, Schechter 2016), faithful to the reference:
- *al-jabr (restoration / expand):* `buf[0] = H(cnt++, seed, salt)`; `buf[m] = H(cnt++, buf[m-1])` for `m = 1..s-1`.
- *al-muqabala (balancing / mix):* for `t` in `0..T-1`, `m` in `0..s-1`:
  `buf[m] = H(cnt++, buf[m-1 mod s], buf[m])`; then `d` times:
  `other = u32le(H(cnt++, salt, H(t, m, i))) mod s`; `buf[m] = H(cnt++, buf[m], buf[other])`.
- *al-hisab (reckoning / extract):* `digest = H(enc("ehab-encrypt/v1/al-hisab"), buf[s-1], 32)`.

Block size: **1024 bytes** (SHAKE256 is an XOF, so blocks can be any size).
`s = 2^m` blocks, a power of two so `mod s` has no bias; memory = `2^m` KiB.
Access pattern is data-independent (indices depend on salt and counters only) →
cache-timing resistant, like Argon2i.

The core is generic over `H` so tests can run it with SHA-256 and match the
published Balloon vector: `("hunter42", "examplesalt", s=1024, t=3, d=3)` →
`716043dff777b44aa7b88dcbab12c078abecfac9d289c5b5195967aa63440dfb`.

## Hash string format (PHC style)

```
$ehab$v=1$m=12,t=3,d=3[,k=<pepperId>]$<salt b64>$<digest b64>
```
Unpadded standard base64 (PHC). Salt 32 bytes, digest 32 bytes.

## Public API

```ts
hash(password, options?): Promise<string>        // worker thread
hashSync(password, options?): string
compare(password, hashString, options?): Promise<boolean>
compareSync(password, hashString, options?): boolean
needsRehash(hashString, options?): boolean        // params weaker than options/defaults
getParams(hashString): { version, m, t, d, pepperId? }   // like bcrypt.getRounds
calibrate({ targetMs, t?, d? }): { m, t, d, ms }   // Ibn al-Haytham: measure, don't assume
```
`password: string | Uint8Array`. `options: { m?, t?, d?, pepper?: { id, key } }`
for hashing; `{ peppers?: Record<id, key> }` for compare/needsRehash.

## Rules and bounds

- Strings are NFC-normalized, then UTF-8 encoded. Max password 4096 bytes → `RangeError` (no truncation). Empty allowed (like bcrypt).
- `m ∈ [10, 20]` (1 MiB–1 GiB), `t ∈ [1, 32]`, `d ∈ [1, 8]` — enforced on hashing **and** on parsing (DoS guard).
- Pepper key ≥ 32 bytes; id matches `[A-Za-z0-9_-]{1,32}`. Hash with `k=` but no matching key → throws (fail closed).
- Malformed hash string → throws `TypeError`; wrong password → `false`.
- Digest comparison with `crypto.timingSafeEqual`.
- Defaults chosen from benchmarks so `hashSync` takes roughly 250–500 ms on a typical dev machine; recorded in README.

## Tooling

TypeScript (strict, `noUnusedLocals`, `noUnusedParameters`), ESM, Node ≥ 22.12,
`node:test` running `.ts` via native type stripping, `tsc` build to `dist/` with
`rewriteRelativeImportExtensions`. Dev deps only: `typescript`, `@types/node`,
`bcrypt` (benchmark/comparison only). MIT license.

## Left to the builder

File layout, worker-pool sizing, error message wording, benchmark script shape,
README structure.
