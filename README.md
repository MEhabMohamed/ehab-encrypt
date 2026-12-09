# ehab-encrypt

**Memory-hard, post-quantum-minded password hashing for Node.js** — provable **Balloon hashing** over **SHAKE256 (SHA-3 / FIPS 202)**, designed with the familiar ergonomics of [`bcrypt`](https://www.npmjs.com/package/bcrypt) and structured around the mathematical & experimental methodology of **Muhammad ibn Musa al-Khwarizmi** and **al-Hasan ibn al-Haytham**.

```js
import { hash, compare } from 'ehab-encrypt';

const stored = await hash('كلمة السر القوية 2026');
// => "$ehab$v=1$m=12,t=2,d=3$k5wTtXoloLngkBU3iTvkED8mXl0sODLXDxw7JFl/vv4$gQG8ucNT4CSMN2h/WTIyCCWSeBPS197MTF/g+4QFYAA"

await compare('كلمة السر القوية 2026', stored); // true
await compare('wrong password', stored);        // false
```

> [!WARNING]
> **Security status:** `ehab-encrypt` v0.x has not yet undergone an external third-party audit. Its cryptographic core is an unmodified, peer-reviewed construction (Balloon hashing over SHAKE256) verified against the published reference test vector, but regulated production workloads should note its experimental status. See [SECURITY.md](SECURITY.md).

---

## Table of Contents

1. [How to Install It](#how-to-install-it)
2. [How It Works](#how-it-works)
3. [How It Is Built](#how-it-is-built)
4. [How It Differs Against Other Libraries](#how-it-differs-against-other-libraries)
5. [What Makes It Special](#what-makes-it-special)
6. [API Reference & Recipes](#api-reference--recipes)
7. [Benchmarks](#benchmarks)
8. [Development](#development)

---

## How to Install It

**Requirements:** Node.js **`>= 22.12.0`**. `ehab-encrypt` has **zero runtime dependencies** and **zero native C++ addons** (`node-gyp`, Python, or Visual Studio Build Tools are never needed).

### From npm (once published)

```bash
npm install ehab-encrypt
# or
pnpm add ehab-encrypt
# or
yarn add ehab-encrypt
```

### From a local clone or GitHub repository

```bash
# Build from source in a local clone:
git clone https://github.com/<your-org>/ehab-encrypt.git
cd ehab-encrypt
npm install
npm run build

# Link or install into another project on your machine:
npm install "D:/Coding/Github clones/ehab-encrypt"
```

### Importing (ESM & CommonJS)

```js
// ES Modules (recommended)
import { hash, compare, needsRehash, calibrate } from 'ehab-encrypt';

// CommonJS (supported natively on Node.js >= 22.12 via require(esm))
const { hash, compare, needsRehash, calibrate } = require('ehab-encrypt');
```

---

## How It Works

Passwords must **never** be encrypted reversibly; they must be passed through a slow, memory-hard, salted **one-way key derivation function**. `ehab-encrypt` executes four deterministic stages named after al-Khwarizmi's *al-Kitab al-Mukhtasar fi Hisab al-Jabr wal-Muqabala*, using `SHAKE256` (NIST FIPS 202 extendable-output sponge) as its sole cryptographic primitive:

```text
password (NFC UTF-8) + 256-bit CSPRNG salt + params (m,t,d) + optional pepper (id,key)
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Stage 0 — Balanced Seed (al-muqabala of inputs)                         │
│ Every field is prefixed with its 64-bit little-endian byte length       │
│ enc(x) = u64le(len(x)) ‖ x so distinct tuples can never collide, then   │
│ compressed with SHAKE256("ehab-encrypt/v1", ...) into a 64-byte seed.   │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Stage 1 — al-jabr (الجبر · Restoration / Expansion)                     │
│ Expands the 64-byte seed sequentially into s = 2^m blocks of 1024 bytes │
│ (default m=12 -> 4,096 blocks = 4 MiB RAM; configurable up to 1 GiB).   │
│ buf[0] = SHAKE256(cnt++, seed, salt; 1024)                              │
│ buf[i] = SHAKE256(cnt++, buf[i - 1]; 1024)                              │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Stage 2 — al-muqabala (المقابلة · Balancing / Mixing)                   │
│ Runs t rounds across all s blocks. Each block is mixed with its ring    │
│ neighbour buf[(i - 1) mod s] and with d pseudo-random blocks buf[other] │
│ where `other` is derived ONLY from (r, i, j, cnt, salt) modulo 2^m:     │
│   • Data-independent memory access -> immune to cache-timing attacks    │
│   • Power-of-two buffer size (2^m) -> zero modulo bias                  │
│   • Provable time-space trade-off (Boneh, Corrigan-Gibbs, Schechter)    │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Stage 3 — al-hisab (الحساب · Reckoning / Extraction)                    │
│ Domain-separated final squeeze:                                         │
│ digest = SHAKE256(enc("ehab-encrypt/v1/al-hisab"), buf[s - 1]; 32)      │
└─────────────────────────────────────────────────────────────────────────┘
```

### Anatomy of a Stored Hash String

`ehab-encrypt` encodes every output as a single self-describing [PHC string](https://github.com/P-H-C/phc-string-format/blob/master/phc-sf-spec.md) (unpadded canonical Base64):

```text
$ehab$v=1$m=12,t=2,d=3,k=2026a$k5wTtXoloLngkBU3iTvkED8mXl0sODLXDxw7JFl/vv4$gQG8ucNT4CSMN2h/WTIyCCWSeBPS197MTF/g+4QFYAA
 └─┬┘ └┬┘ └─────────┬────────┘ └────────────────────┬────────────────────┘ └────────────────────┬────────────────────┘
  id  ver   cost + pepper id              256-bit random salt                         256-bit derived digest
```

When verifying (`compare` / `compareSync`), the parser strictly validates the prefix, version, parameter bounds (`m ∈ [10,20]`, `t ∈ [1,32]`, `d ∈ [1,8]`), and canonical 32-byte Base64 encodings **before allocating any memory**, re-runs the derivation with the stored salt and parameters, and compares the 32-byte digests using `crypto.timingSafeEqual`.

Full byte-level specification: [docs/ALGORITHM.md](docs/ALGORITHM.md).

---

## How It Is Built

`ehab-encrypt` is engineered as a small, auditable TypeScript codebase where **every source and test module is strictly `<= 80` lines**:

```text
src/
├── core/
│   ├── balloon.ts   # Generic Balloon MHF core (hash-agnostic for KAT verification)
│   ├── encode.ts    # Fixed-width positional u64le() and injective enc() framing
│   ├── shake.ts     # Node OpenSSL SHAKE256 (FIPS 202) XOF binding
│   ├── params.ts    # Bounds, NFC password normalisation, Buffer-slab detachment
│   └── derive.ts    # Stages 0–3 pipeline combining encoding + Balloon + SHAKE256
├── worker/
│   ├── types.ts     # Thread-boundary message types & error reconstruction
│   ├── worker.ts    # Dedicated derivation worker thread
│   └── pool.ts      # Lazy, auto-unref'd worker_threads pool with crash recovery
├── format.ts        # Strict canonical PHC string serializer & DoS-safe parser
├── options.ts       # DEFAULTS, option merging, prototype-safe pepper resolution
├── sync.ts          # Synchronous hashSync() and compareSync()
├── calibrate.ts     # Empirical hardware cost tuner
└── index.ts         # Main-thread-validated async hash()/compare() & rehash helpers
```

Key architectural choices:
- **Generic-first core verification:** `src/core/balloon.ts` accepts any `HashFn`. In `test/balloon.test.ts`, we plug in `SHA-256` and prove bit-for-bit equality against Boneh et al.'s published ASIACRYPT 2016 reference vector (`hunter42` / `examplesalt` -> `716043df...63440dfb`) before binding `SHAKE256` in production.
- **Hardened thread boundary:** Async `hash()` and `compare()` validate parameters, parse PHC strings, look up only the single matching pepper key (using `Object.hasOwn` to block prototype pollution), and detach sliced Node `Buffer` views into tight standalone `Uint8Array`s **on the main thread** before posting to `worker_threads`. Idle workers are `unref()`'d so your Node process exits cleanly without teardown boilerplate.
- **Zero external supply-chain risk:** Uses only `node:crypto`, `node:worker_threads`, `node:os`, and `node:perf_hooks`.

---

## How It Differs Against Other Libraries

| Capability | `bcrypt` (npm C++) | `bcryptjs` (JS) | `node:crypto.scrypt` | `argon2` / `crypto.argon2` | **`ehab-encrypt`** |
|---|---|---|---|---|---|
| **Memory per guess** | ~4 KiB (CPU-only) | ~4 KiB (CPU-only) | Tunable (MiBs) | Tunable (MiBs) | **4 MiB default** (1 MiB – 1 GiB) |
| **Underlying primitive** | Blowfish (1993) | Blowfish (1993) | SHA-256 + Salsa20/8 | Blake2b | **SHAKE256 / SHA-3 (FIPS 202)** |
| **Post-quantum alignment** | 128-bit salt, 184-bit hash | 128-bit salt, 184-bit hash | Configurable | Configurable | **256-bit salt & output + NIST PQC hash family** |
| **Max password length** | **Silently truncates at 72 bytes!** | **Silently truncates at 72 bytes!** | Unlimited | High | **4096 bytes (throws `RangeError`, never truncates)** |
| **Unicode handling** | Raw bytes (OS/browser drift) | Raw bytes | Raw bytes | Raw bytes | **Automatic Unicode NFC normalisation** |
| **Cache-timing resistance** | Data-dependent S-box lookups | Data-dependent S-box lookups | Data-dependent (`ROMix`) | Hybrid (`Argon2id`) | **100% data-independent (`Balloon`)** |
| **Rotatable pepper (`k=id`)** | Manual HMAC wrapper needed | Manual wrapper needed | Manual | Associated `secret` (no ID in PHC) | **Built-in `pepper: { id, key }` + `needsRehash`** |
| **Corrupted hash behaviour** | Often returns `false` silently | Often returns `false` | Manual format needed | Varies by wrapper | **Throws `TypeError` (never masks corruption)** |
| **Install dependencies** | Native C++ (`node-gyp` / prebuilds) | Zero | Built-in (low-level API) | Native C++ (`argon2`) or Node 24.7+ raw API | **Zero dependencies, drop-in high-level API** |

### Transparent Trade-off vs Native C `Argon2id`

Because `ehab-encrypt` orchestrates 1 KiB `SHAKE256` calls across `node:crypto` from JavaScript (~10 µs per OpenSSL boundary crossing), native C `Argon2id` fills significantly more RAM per millisecond (~19 MiB in 24 ms vs 4 MiB in 450 ms). Choose `ehab-encrypt` when you want a **pure-Node zero-addon deployment**, a **SHA-3/SHAKE256 post-quantum sponge foundation**, **provable data-independent Balloon memory-hardness** (1,000× bcrypt's memory footprint), and **built-in NFC + pepper rotation ergonomics**.

---

## What Makes It Special

1. **Grounded in Classical Mathematical & Scientific Lineage — Without "Rolling Homemade Crypto":**
   - **al-Khwarizmi (محمد بن موسى الخوارزمي):** Shapes the finite stage pipeline (*al-jabr* expansion, *al-muqabala* mixing, *al-hisab* extraction), injective length-balanced input framing, and fixed-width positional 64-bit little-endian counters.
   - **Ibn al-Haytham (الحسن بن الهيثم):** Shapes the *al-i'tibar* empirical testing discipline (published reference KATs), `calibrate()` on-machine cost measurement ("measure, don't assume"), *al-Shukuk* transparency (full normative spec, zero security-through-obscurity), and unbiased power-of-two modular indexing (`mod 2^m`).
   - Read the full mapping in [docs/LINEAGE.md](docs/LINEAGE.md).
2. **Post-Quantum Hygiene:** Built exclusively on **SHAKE256** — the exact extendable-output primitive powering NIST's post-quantum standards (**ML-KEM / FIPS 203**, **ML-DSA / FIPS 204**, **SLH-DSA / FIPS 205**) — with 256-bit salts and 256-bit digests that leave Grover's quantum search algorithm with no practical shortcut.
3. **Bilingual & Arabic-First Password Safety:** Passwords typed in Arabic or accented Latin scripts can arrive in composed (`NFC`) or decomposed (`NFD`) Unicode form depending on whether the user logs in from iOS, macOS, Windows, or Android. `ehab-encrypt` normalizes strings to `NFC` before UTF-8 encoding so valid passwords never fail across devices.
4. **First-Class Key-ID Pepper Rotation & Fail-Closed Security:** Mixes an optional server secret (`>= 32` bytes, kept in GCP Secret Manager / Vault outside your database) into the seed, records only its key identifier (`k=2026a`) in the PHC string, fails closed if a key is missing, and flags old pepper IDs automatically via `needsRehash()`.

---

## API Reference & Recipes

```ts
hash(password: string | Uint8Array, options?: HashOptions): Promise<string>
hashSync(password: string | Uint8Array, options?: HashOptions): string

compare(password: string | Uint8Array, hash: string, options?: CompareOptions): Promise<boolean>
compareSync(password: string | Uint8Array, hash: string, options?: CompareOptions): boolean

needsRehash(hash: string, options?: HashOptions): boolean
getParams(hash: string): { version: 1; m: number; t: number; d: number; pepperId?: string }
calibrate(options: { targetMs: number; t?: number; d?: number }): { m: number; t: number; d: number; ms: number }
DEFAULTS // { m: 12, t: 2, d: 3 }
```

| Option | Meaning | Allowed Bounds | Default |
|---|---|---|---|
| `m` | Memory cost: $2^m$ KiB ($2^m$ blocks of 1 KiB) | `10..20` (1 MiB – 1 GiB) | `12` (4 MiB) |
| `t` | Time cost: full-buffer mixing rounds | `1..32` | `2` |
| `d` | Pseudo-random block dependencies per step | `1..8` | `3` |
| `pepper` | `{ id: string, key: Uint8Array }` (`key >= 32` bytes) | `id`: `/^[A-Za-z0-9_-]{1,32}$/` | `undefined` |

### 1. Using & Rotating a Server Pepper

```js
import { hash, compare, needsRehash } from 'ehab-encrypt';

// Load from Secret Manager at startup — never hardcode or commit keys!
const keyring = {
  'v2025': Buffer.from(process.env.PEPPER_V2025_HEX, 'hex'),
  'v2026': Buffer.from(process.env.PEPPER_V2026_HEX, 'hex'),
};
const activePepper = { id: 'v2026', key: keyring.v2026 };

// On sign-up / password change:
const stored = await hash(password, { pepper: activePepper });

// On login:
const ok = await compare(password, stored, { peppers: keyring });
if (ok && needsRehash(stored, { pepper: activePepper })) {
  await saveUserHash(userId, await hash(password, { pepper: activePepper }));
}
```

### 2. Calibrating Cost to Your Production Hardware

```js
import { calibrate } from 'ehab-encrypt';

// Run once during deployment sizing — finds highest memory m fitting <= 300 ms:
const tuned = calibrate({ targetMs: 300 });
console.log(tuned); // e.g. { m: 11, t: 2, d: 3, ms: 234.1 }
```

### 3. Zero-Downtime Migration from `bcrypt`

```js
import bcrypt from 'bcrypt';
import * as ehab from 'ehab-encrypt';

async function verifyAndUpgradeLogin(user, plainPassword) {
  if (user.passwordHash.startsWith('$2')) {
    const valid = await bcrypt.compare(plainPassword, user.passwordHash);
    if (!valid) return false;
    user.passwordHash = await ehab.hash(plainPassword);
    await user.save();
    return true;
  }

  const valid = await ehab.compare(plainPassword, user.passwordHash);
  if (valid && ehab.needsRehash(user.passwordHash)) {
    user.passwordHash = await ehab.hash(plainPassword);
    await user.save();
  }
  return valid;
}
```

---

## Benchmarks

Measured via `npm run build && npm run bench` on Node.js `v26.13.1` (`win32/x64`, median of 5 runs):

| Library & Configuration | Memory / Guess | Median Time |
|---|---|---|
| `bcrypt` (`cost=10`) | 4 KiB | 52.7 ms |
| `bcrypt` (`cost=12`) | 4 KiB | 205.5 ms |
| `ehab-encrypt` (`m=10, t=2, d=3`) | 1 MiB | 109.1 ms |
| `ehab-encrypt` (`m=11, t=2, d=3`) | **2 MiB (512× bcrypt)** | **234.1 ms** |
| **`ehab-encrypt` (`m=12, t=2, d=3`, default)** | **4 MiB (1,024× bcrypt)** | **450.6 ms** |
| `ehab-encrypt` (`m=13, t=2, d=3`) | 8 MiB | 894.7 ms |
| `node:crypto` `argon2id` (`m=19 MiB, t=2`, OWASP) | 19 MiB | 24.2 ms |

---

## Development

```bash
npm test          # Runs 50 unit, KAT, parser & worker-safety tests via node:test
npm run typecheck # Strict TypeScript type-check (noEmit)
npm run build     # Emits ESM JS + .d.ts declarations + source maps into dist/
npm run bench     # Benchmarks ehab-encrypt vs bcrypt and node:crypto.argon2id
```

## License

MIT © Ehab
