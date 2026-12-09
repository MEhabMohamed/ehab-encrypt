/**
 * Generic Balloon hashing core — Boneh, Corrigan-Gibbs, Schechter (ASIACRYPT 2016).
 *
 * Parameterised by the underlying hash function so tests verify the published
 * SHA-256 vector while production runs over SHAKE256.
 * Stages follow al-Khwarizmi's al-Jabr wal-Muqabala:
 *   al-jabr (restoration / expand) -> fill buffer from seed
 *   al-muqabala (balancing / mix)  -> combine neighbour & pseudo-random blocks
 */

/** Raw bytes or a non-negative safe integer encoded as 8-byte little-endian. */
export type HashPart = Uint8Array | number;

/** Hashes the concatenation of `parts` and returns `outLen` bytes. */
export type HashFn = (parts: readonly HashPart[], outLen: number) => Uint8Array;

const MAX_BLOCKS = 2 ** 30;
const isPowerOfTwo = (n: number): boolean =>
  Number.isSafeInteger(n) && n > 0 && n <= MAX_BLOCKS && (n & (n - 1)) === 0;

const lowU32 = (b: Uint8Array): number =>
  ((b[0] ?? 0) | ((b[1] ?? 0) << 8) | ((b[2] ?? 0) << 16) | ((b[3] ?? 0) << 24)) >>> 0;

/**
 * Runs Balloon hashing and returns the final block (`buf[sCost - 1]`).
 * `sCost` must be a power of two so `mod sCost` has zero bias.
 */
export function balloon(
  hashFn: HashFn,
  password: Uint8Array,
  salt: Uint8Array,
  sCost: number,
  tCost: number,
  delta: number,
  blockLen: number,
  indexLen: number = blockLen,
): Uint8Array {
  if (!isPowerOfTwo(sCost)) {
    throw new RangeError(`sCost must be a power of two <= 2^30, got ${sCost}`);
  }
  if (!Number.isSafeInteger(tCost) || tCost < 1) throw new RangeError(`tCost must be >= 1, got ${tCost}`);
  if (!Number.isSafeInteger(delta) || delta < 1) throw new RangeError(`delta must be >= 1, got ${delta}`);
  if (!Number.isSafeInteger(blockLen) || blockLen < 1) throw new RangeError(`blockLen must be >= 1, got ${blockLen}`);
  if (!Number.isSafeInteger(indexLen) || indexLen < 4) throw new RangeError(`indexLen must be >= 4, got ${indexLen}`);

  const mask = sCost - 1;
  const buf: Uint8Array[] = new Array<Uint8Array>(sCost);
  let cnt = 0;

  // al-jabr — restoration: expand the seed across the buffer.
  buf[0] = hashFn([cnt++, password, salt], blockLen);
  for (let m = 1; m < sCost; m++) {
    buf[m] = hashFn([cnt++, buf[m - 1]!], blockLen);
  }

  // al-muqabala — balancing: data-independent mixing rounds.
  for (let t = 0; t < tCost; t++) {
    for (let m = 0; m < sCost; m++) {
      const prev = buf[(m - 1 + sCost) & mask]!;
      buf[m] = hashFn([cnt++, prev, buf[m]!], blockLen);
      for (let i = 0; i < delta; i++) {
        const idxBlock = hashFn([t, m, i], indexLen);
        const other = lowU32(hashFn([cnt++, salt, idxBlock], indexLen)) & mask;
        buf[m] = hashFn([cnt++, buf[m]!, buf[other]!], blockLen);
      }
    }
  }

  return buf[sCost - 1]!;
}
