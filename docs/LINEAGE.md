# Lineage: from Baghdad and Cairo to ehab-encrypt

ehab-encrypt is named and structured after two scholars of the Islamic Golden
Age. Their ideas shape the library's **structure, naming, testing discipline
and documentation**. Its **security** comes from Balloon hashing's proof and
from SHAKE256, not from the history; the two are kept separate on purpose.

Full research notes: `D:\Coding\Github clones\khwarizmi-ibn-al-haytham-research\`
(see `09-from-history-to-ehab-encrypt.md`).

## محمد بن موسى الخوارزمي — Muhammad ibn Musa al-Khwarizmi (c. 780 – c. 850)

| Idea | Where it lives in ehab-encrypt |
|---|---|
| *Algoritmi*: a finite, definite, step-by-step procedure | The algorithm is a fixed sequence of named stages with a normative spec ([ALGORITHM.md](ALGORITHM.md)) |
| **al-jabr** (الجبر, restoration) | Stage 1, *expand*: the seed is restored into a full memory buffer |
| **al-muqabala** (المقابلة, balancing) | Stage 2, *mix*: each block is weighed against its neighbour and against pseudo-random others. Also the *balanced encoding*: every input is length-prefixed so no two different inputs can collide by concatenation |
| **al-hisab** (الحساب, reckoning) | Stage 3, *extract*: the final digest |
| Hindu-Arabic positional numerals | All integers are fixed-width, positional, 8-byte little-endian |

## الحسن بن الهيثم — al-Hasan ibn al-Haytham (Alhazen, c. 965 – c. 1040)

| Idea | Where it lives in ehab-encrypt |
|---|---|
| *al-i'tibar* (الاعتبار): verification by controlled experiment | The core reproduces the published Balloon reference vector; v1 known-answer vectors are shipped in the tests |
| Measure, don't assume | `calibrate()` times real derivations on your hardware |
| *al-Shukuk* (Doubts concerning Ptolemy): question authority | No security through obscurity: public spec and vectors. The README states plainly where Argon2id is faster |
| Congruences and modular reasoning (his remainder problem; the property now called Wilson's theorem) | Block selection `mod s` with `s = 2^m`, so the modulo has no bias |

## Post-quantum cryptography

| Idea | Where it lives |
|---|---|
| NIST PQC standards (ML-KEM, ML-DSA, SLH-DSA) are built on SHA-3/SHAKE | SHAKE256 is the only primitive |
| Grover's algorithm gives at most a square-root speed-up against hashes | 256-bit salt and 256-bit digest |
| Lattice KEMs / signatures | Not used: they solve key exchange and signing, not password hashing |
