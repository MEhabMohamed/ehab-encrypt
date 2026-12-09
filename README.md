# ehab-encrypt

**Memory-hard, post-quantum-minded password hashing for Node.js** — Balloon
hashing over SHAKE256 (SHA-3), with an API you already know from
[`bcrypt`](https://www.npmjs.com/package/bcrypt).

```js
import { hash, compare } from 'ehab-encrypt';

const stored = await hash('my secret password');
// $ehab$v=1$m=12,t=2,d=3$k5wTtXoloLngkBU3iTvkED8mXl0sODLXDxw7JFl/vv4$gQG8ucNT4CSMN2h/WTIyCCWSeBPS197MTF/g+4QFYAA

await compare('my secret password', stored); // true
await compare('wrong guess', stored);        // false
```

> [!WARNING]
> v0.x is **unaudited**. The core is an unmodified, proven construction and is
> checked against the published reference vector, but no third party has
> reviewed this code yet. See [SECURITY.md](SECURITY.md).

## Why

| | bcrypt | ehab-encrypt |
|---|---|---|
| Memory per guess (slows GPUs/ASICs) | ~4 KiB | **4 MiB default**, up to 1 GiB |
| Primitive | Blowfish (1993) | **SHAKE256 / SHA-3** (FIPS 202, the hash family inside NIST's post-quantum standards) |
| Salt / output | 128-bit / 184-bit | **256-bit / 256-bit** |
| Long passwords | silently truncated at 72 bytes | **whole password** (≤ 4096 bytes, rejected beyond) |
| Unicode | raw bytes | **NFC-normalised** (Arabic, accented text verify consistently) |
| Pepper (server secret) + rotation | — | **built in** (`k=<id>` in the hash) |
| Side-channel-safe memory access | n/a | **data-independent** (like Argon2i) |
| Upgrade path | `getRounds` | `getParams`, **`needsRehash`** |
| Runtime dependencies | native addon | **zero** (Node built-ins only) |

## API

Mirrors bcrypt: async functions run on a small `worker_threads` pool so they
never block the event loop; `*Sync` variants run inline.

```ts
hash(password: string | Uint8Array, options?: HashOptions): Promise<string>
hashSync(password, options?): string
compare(password, hash: string, options?: CompareOptions): Promise<boolean>
compareSync(password, hash, options?): boolean
needsRehash(hash, options?: HashOptions): boolean
getParams(hash): { version: 1, m, t, d, pepperId? }
calibrate({ targetMs, t?, d? }): { m, t, d, ms }
DEFAULTS // { m: 12, t: 2, d: 3 }
```

| Option | Meaning | Range | Default |
|---|---|---|---|
| `m` | memory cost: 2^m KiB | 10–20 (1 MiB–1 GiB) | 12 (4 MiB) |
| `t` | time cost: mixing rounds | 1–32 | 2 |
| `d` | random dependencies per block | 1–8 | 3 |
| `pepper` | `{ id, key }`, key ≥ 32 bytes | — | none |

**Errors:** a wrong password returns `false`. A malformed or out-of-bounds hash
string throws `TypeError` (bugs and corruption are never hidden as "wrong
password"). A peppered hash verified without its key throws (fail closed).

### Pepper and rotation

```js
const peppers = { '2026a': keyFromSecretManager }; // >= 32 random bytes, never in source
const stored = await hash(pw, { pepper: { id: '2026a', key: peppers['2026a'] } });
await compare(pw, stored, { peppers });
```

To rotate: add the new key, hash new passwords with it, and on successful login
call `needsRehash(stored, { pepper: newPepper })` to re-hash.

### Tuning: measure, don't assume

```js
import { calibrate } from 'ehab-encrypt';
calibrate({ targetMs: 300 }); // -> { m: 11, t: 2, d: 3, ms: 234 } on the machine below
```

Run it once at deploy time and store the result in config.

### Migrating from bcrypt

Keep `bcrypt` installed during migration. On login:

```js
if (stored.startsWith('$2')) {
  if (await bcrypt.compare(pw, stored)) saveHash(user, await ehab.hash(pw)); // upgrade
} else if (await ehab.compare(pw, stored)) {
  if (ehab.needsRehash(stored)) saveHash(user, await ehab.hash(pw));
}
```

## Benchmarks

`npm run build && npm run bench` — Node v26.13.1, Windows x64, median of 5:

| Function | Memory | ms |
|---|---|---|
| bcrypt cost=10 | 4 KiB | 52.7 |
| bcrypt cost=12 | 4 KiB | 205.5 |
| ehab-encrypt m=10,t=2,d=3 | 1 MiB | 109.1 |
| ehab-encrypt m=11,t=2,d=3 | 2 MiB | 234.1 |
| **ehab-encrypt m=12,t=2,d=3 (default)** | **4 MiB** | **450.6** |
| ehab-encrypt m=13,t=2,d=3 | 8 MiB | 894.7 |
| node:crypto argon2id (OWASP m=19 MiB, t=2) | 19 MiB | 24.2 |

At the same wall-clock time as bcrypt cost 12, ehab-encrypt makes every guess
use ~500× more memory, which is what hurts GPU and ASIC crackers.

**Honest comparison with Argon2id:** native Argon2id fills memory far faster per
millisecond than Balloon-over-SHAKE256 does from JavaScript, because each 1 KiB
SHAKE256 call costs ~10 µs. ehab-encrypt's reasons to exist are its SHA-3
foundation, its simple and provable construction, its bcrypt-compatible
ergonomics and its pepper/Unicode/no-truncation handling. A native or WASM
Keccak core is the main item on the roadmap.

## How it works

Three stages, named after al-Khwarizmi's *al-Jabr wal-Muqabala*:

1. **Balanced seed:** every input is length-prefixed and domain-separated, then SHAKE256 compresses them into a 64-byte seed.
2. **al-jabr (restoration):** expand the seed into `2^m` blocks of 1 KiB.
3. **al-muqabala (balancing):** `t` rounds in which every block is combined with its neighbour and with `d` pseudo-random blocks chosen from the salt.
4. **al-hisab (reckoning):** SHAKE256 of the last block gives the 32-byte digest.

The full specification is in [docs/ALGORITHM.md](docs/ALGORITHM.md). The ideas
behind the design are in [docs/LINEAGE.md](docs/LINEAGE.md).

## Development

```bash
npm test          # node:test, runs the TypeScript sources directly (Node >= 22.18 / 23.6)
npm run typecheck
npm run build     # emits dist/
npm run bench
```

Requires Node ≥ 22.12 at runtime.

## License

MIT © Ehab
