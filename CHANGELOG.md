# Changelog

## 0.1.2 — 2026-12-09

- Switch GitHub Actions release pipeline (`.github/workflows/publish.yml`) to automated `npm stage publish --provenance --access public` on push with deferred 2FA approval (`npm stage approve`).

## 0.1.1 — 2026-12-09

- Harden `WorkerPool` recovery, DataCloneError handling, and main-thread validation (`calibrate`, `compareSync`, prototype-safe pepper lookup).
- Add cross-OS GitHub Actions CI & tag-gated npm provenance publishing (`.github/workflows/publish.yml`) and `repository` metadata.

## 0.1.0 — 2026-12-08

- First release: Balloon hashing over SHAKE256 with a bcrypt-style API (`hash`, `hashSync`, `compare`, `compareSync`, `needsRehash`, `getParams`, `calibrate`).
- PHC-style hash strings (`$ehab$v=1$…`), pepper with key ids, NFC normalisation, no truncation.
- Reference Balloon vector and v1 known-answer vectors in the test suite.
