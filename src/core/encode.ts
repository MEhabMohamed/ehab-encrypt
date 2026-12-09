/**
 * Balanced, unambiguous input encoding.
 *
 * al-muqabala ("balancing") in al-Khwarizmi's algebra keeps both sides of an
 * equation commensurable. Here every input is weighed by its exact length before
 * it is hashed, so no two different input tuples can ever produce the same byte
 * string (cf. NIST SP 800-185 `encode_string`). Integers use fixed-width
 * positional (little-endian) notation.
 */

/** Encodes a non-negative safe integer as 8 bytes little-endian. */
export function u64le(n: number): Uint8Array {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`u64le expects a non-negative safe integer, got ${n}`);
  const out = new Uint8Array(8);
  let lo = n >>> 0;
  let hi = Math.floor(n / 0x1_0000_0000);
  for (let i = 0; i < 4; i++) {
    out[i] = lo & 0xff;
    lo >>>= 8;
  }
  for (let i = 4; i < 8; i++) {
    out[i] = hi & 0xff;
    hi >>>= 8;
  }
  return out;
}

/** Length-prefixes `x` with its byte length as u64le. */
export function enc(x: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + x.length);
  out.set(u64le(x.length), 0);
  out.set(x, 8);
  return out;
}

const encoder = new TextEncoder();

/** UTF-8 encodes a string. */
export const utf8 = (s: string): Uint8Array => encoder.encode(s);
