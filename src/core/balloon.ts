/**
 * Generic Balloon hashing core.
 *
 * Boneh, Corrigan-Gibbs, Schechter — "Balloon Hashing: A Memory-Hard Function
 * Providing Provable Protection Against Sequential Attacks" (ASIACRYPT 2016).
 *
 * This module is faithful to the reference construction and is parameterised by
 * the underlying hash function so it can be checked against the published
 * SHA-256 test vector and then used with SHAKE256 in production.
 *
 * Stage names follow al-Khwarizmi's al-Kitab al-Mukhtasar fi Hisab al-Jabr wal-Muqabala:
 *   al-jabr      (restoration)  -> expand: fill the memory buffer from the seed
 *   al-muqabala  (balancing)    -> mix:    weigh every block against its neighbour
 *                                          and against pseudo-randomly chosen others
 *   (al-hisab, the final reckoning, lives in derive.ts)
 */

/** A part is raw bytes or a non-negative integer encoded as 8-byte little-endian. */
export type HashPart = Uint8Array | number;

/** Hashes the concatenation of `parts` and returns `outLen` bytes. */
export type HashFn = (parts: readonly HashPart[], outLen: number) => Uint8Array;

const isPowerOfTwo = (n: number): boolean => Number.isSafeInteger(n) && n > 0 && (n & (n - 1)) === 0;

/** Reads the low 32 bits (little-endian) of a digest. */
const lowU32 = (b: Uint8Array): number =>
  ((b[0] ?? 0) | ((b[1] ?? 0) << 8) | ((b[2] ?? 0) << 16) | ((b[3] ?? 0) << 24)) >>> 0;

/**
 * Runs Balloon hashing and returns the last block of the buffer.
 *
 * @param hashFn   underlying hash
 * @param password password bytes (or a pre-hashed seed)
 * @param salt     salt bytes
 * @param sCost    number of blocks in the buffer; must be a power of two (no modulo bias)
 * @param tCost    number of mixing rounds (>= 1)
 * @param delta    number of pseudo-random dependencies per block (>= 1)
 * @param blockLen block length in bytes requested from `hashFn`
 * @param indexLen output length for the two index-derivation hashes (defaults to
 *                 `blockLen`, as in the reference). An XOF such as SHAKE256 can
 *                 produce a short index digest without changing the construction.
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
  if (!isPowerOfTwo(sCost) || sCost > 2 ** 30) {
    throw new RangeError(`sCost must be a power of two <= 2^30, got ${sCost}`);
  }
  if (!Number.isSafeInteger(tCost) || tCost < 1) throw new RangeError(`tCost must be >= 1, got ${tCost}`);
  if (!Number.isSafeInteger(delta) || delta < 1) throw new RangeError(`delta must be >= 1, got ${delta}`);
  if (!Number.isSafeInteger(blockLen) || blockLen < 1) throw new RangeError(`blockLen must be >= 1, got ${blockLen}`);
  if (!Number.isSafeInteger(indexLen) || indexLen < 4) throw new RangeError(`indexLen must be >= 4, got ${indexLen}`);

  const mask = sCost - 1;
  const buf: Uint8Array[] = new Array<Uint8Array>(sCost);
  let cnt = 0;

  // al-jabr — restoration: expand the seed into the whole buffer.
  buf[0] = hashFn([cnt++, password, salt], blockLen);
  for (let m = 1; m < sCost; m++) {
    buf[m] = hashFn([cnt++, buf[m - 1]!], blockLen);
  }

  // al-muqabala — balancing: each block is weighed against its predecessor and
  // against `delta` pseudo-random blocks chosen from the salt and position only
  // (data-independent access pattern).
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
