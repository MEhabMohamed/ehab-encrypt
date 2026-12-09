# Security Policy

## Status

ehab-encrypt **v0.x has not been independently audited.** Its security core is
an unmodified construction with a published proof — Balloon hashing over
SHAKE256 — and its correctness is pinned by the reference Balloon test vector.
Still, until a third-party review exists, treat it as **experimental**. For
regulated or high-stakes systems today, prefer Argon2id (`node:crypto.argon2`,
RFC 9106).

## What it protects against

| Threat | Defence |
|---|---|
| Offline GPU/ASIC guessing after a database leak | Memory-hard Balloon hashing (default 4 MiB per guess vs ~4 KiB for bcrypt), tunable time cost |
| Rainbow tables / cross-user reuse | 256-bit random salt per hash |
| Quantum speed-ups (Grover) | SHA-3/SHAKE256 primitive, 256-bit salt and digest; Grover gives at most a square-root speed-up on guessing, and memory-hardness is unaffected |
| Database-only leak | Optional pepper (server secret kept outside the DB), with key ids for rotation |
| Cache-timing side channels | Data-independent memory access pattern |
| Timing attacks on verification | `crypto.timingSafeEqual` |
| Long-password truncation (bcrypt's 72-byte limit) | No truncation; whole password hashed, max 4096 bytes |
| DoS via hostile hash strings | Parameters bounded and validated before any allocation |

## What it does not protect against

- Weak passwords: every password hash only slows guessing down.
- A compromised server that sees passwords in memory at login.
- Leaked peppers: store them in a secret manager (e.g. GCP Secret Manager bound with `--set-secrets`), never in source or `.env` files that get committed.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository (or email the
maintainer) with a description and reproduction. Do not open public issues for
vulnerabilities. We aim to respond within 7 days.
