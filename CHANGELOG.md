# Changelog

## 0.1.0 — 2026-12-08

- First release: Balloon hashing over SHAKE256 with a bcrypt-style API (`hash`, `hashSync`, `compare`, `compareSync`, `needsRehash`, `getParams`, `calibrate`).
- PHC-style hash strings (`$ehab$v=1$…`), pepper with key ids, NFC normalisation, no truncation.
- Reference Balloon vector and v1 known-answer vectors in the test suite.
