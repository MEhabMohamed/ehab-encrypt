import { createHash } from 'node:crypto';
import type { HashFn } from './balloon.ts';
import { u64le } from './encode.ts';

/**
 * SHAKE256 (FIPS 202) binding for the Balloon core.
 *
 * SHAKE256 is an extendable-output function from the SHA-3 (Keccak) family —
 * the same primitive NIST uses inside the post-quantum standards ML-KEM
 * (FIPS 203), ML-DSA (FIPS 204) and SLH-DSA (FIPS 205). Being an XOF it can emit
 * blocks of any length, which lets ehab-encrypt use 1 KiB memory blocks.
 */
export const shake256: HashFn = (parts, outLen) => {
  const h = createHash('shake256', { outputLength: outLen });
  for (const p of parts) h.update(typeof p === 'number' ? u64le(p) : p);
  const d = h.digest();
  return new Uint8Array(d.buffer, d.byteOffset, d.length);
};
