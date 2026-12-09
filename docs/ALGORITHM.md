# ehab-encrypt v1 — Algorithm Specification

This document is normative. An independent implementation that follows it must
reproduce the known-answer vectors in [`test/vectors.test.ts`](../test/vectors.test.ts).

## Notation

| Symbol | Meaning |
|---|---|
| `H(x₁, …, xₙ; L)` | SHAKE256 (FIPS 202) of the concatenation of the parts, `L` output bytes |
| integer part | encoded as **8-byte little-endian** (`u64le`) |
| `enc(x)` | `u64le(len(x)) ‖ x` |
| `s` | number of blocks, `s = 2^m` |
| `B` | block length, **1024 bytes** |

## Inputs

- `password`: bytes. Strings are Unicode **NFC**-normalised then UTF-8 encoded; at most 4096 bytes (longer inputs are rejected, never truncated).
- `salt`: 32 random bytes from a CSPRNG.
- `m ∈ [10, 20]`, `t ∈ [1, 32]`, `d ∈ [1, 8]`.
- Optional pepper: `id` matching `[A-Za-z0-9_-]{1,32}`, `key` ≥ 32 bytes.

## Stage 0 — balanced seed (al-muqabala of the inputs)

```
P    = ASCII("m=<m>,t=<t>,d=<d>")
seed = H( enc("ehab-encrypt/v1"), enc(P), enc(pepperId or ""), enc(pepperKey or ""),
          enc(password), enc(salt) ; 64 )
```

## Stage 1 — al-jabr (restoration / expand)

```
cnt = 0
buf[0] = H(cnt++, seed, salt ; B)
for i in 1 .. s-1:
    buf[i] = H(cnt++, buf[i-1] ; B)
```

## Stage 2 — al-muqabala (balancing / mix)

```
for r in 0 .. t-1:
  for i in 0 .. s-1:
    buf[i] = H(cnt++, buf[(i-1) mod s], buf[i] ; B)
    for j in 0 .. d-1:
      idx   = H(r, i, j ; 32)
      other = u32le(H(cnt++, salt, idx ; 32)[0..4]) mod s
      buf[i] = H(cnt++, buf[i], buf[other] ; B)
```

This is Balloon hashing (Boneh, Corrigan-Gibbs, Schechter 2016) exactly as in
the reference implementation, with two deliberate parameterisations:
the hash is SHAKE256, and the two index-derivation hashes emit 32 bytes rather
than a full block (index derivation only needs the low 32 bits; an XOF's output
length does not change its pseudo-randomness). With `H = SHA-256` and `B = 32`
the same code reproduces the published Balloon vector
`balloon("hunter42", "examplesalt", 1024, 3, δ=3) = 716043df…63440dfb`.

The access pattern depends only on `salt`, `r`, `i`, `j` and `cnt` — never on
the password — so cache-timing side channels reveal nothing about it.

## Stage 3 — al-hisab (reckoning / extract)

```
digest = H( enc("ehab-encrypt/v1/al-hisab"), buf[s-1] ; 32 )
```

## Encoding

```
$ehab$v=1$m=<m>,t=<t>,d=<d>[,k=<pepperId>]$<base64(salt)>$<base64(digest)>
```

Standard base64 alphabet, no padding, canonical (re-encoding must reproduce the
string). Parameters are decimal without leading zeros, in the order `m,t,d[,k]`
when produced; parsers accept any order but reject unknown or duplicate keys
and out-of-range values **before** doing any work.

## Verification

Parse, re-derive with the stored salt and parameters, compare digests with a
constant-time equality check. A hash carrying `k=<id>` requires the matching key;
if it is absent, verification fails closed with an error.
