import { utf8 } from './encode.ts';

/** Cost parameters. Memory = 2^m KiB, t mixing rounds, d dependencies per block. */
export interface Params {
  readonly m: number;
  readonly t: number;
  readonly d: number;
}

/** A server-side secret mixed into every hash; `id` is stored so keys can rotate. */
export interface Pepper {
  readonly id: string;
  readonly key: Uint8Array;
}

export const BLOCK_LEN = 1024;
export const SALT_LEN = 32;
export const DIGEST_LEN = 32;
export const MAX_PASSWORD_BYTES = 4096;
export const MIN_PEPPER_KEY_BYTES = 32;
export const LIMITS = { m: [10, 20], t: [1, 32], d: [1, 8] } as const;
export const PEPPER_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

const inRange = (v: number, [lo, hi]: readonly [number, number]): boolean =>
  Number.isInteger(v) && v >= lo && v <= hi;

/** Copies sliced views (e.g. pooled Node Buffers) into a standalone tight Uint8Array. */
export function detachBytes(b: Uint8Array): Uint8Array {
  return b.constructor === Uint8Array && b.byteOffset === 0 && b.buffer.byteLength === b.byteLength
    ? b
    : new Uint8Array(b);
}

/** Throws RangeError unless every parameter is an integer within LIMITS. */
export function validateParams(p: Params): void {
  for (const k of ['m', 't', 'd'] as const) {
    if (!inRange(p[k], LIMITS[k])) {
      throw new RangeError(`parameter ${k} must be an integer in [${LIMITS[k][0]}, ${LIMITS[k][1]}], got ${p[k]}`);
    }
  }
}

/** Validates a pepper and returns a copy with a standalone key buffer. */
export function validatePepper(pepper: Pepper): Pepper {
  if (pepper === null || typeof pepper !== 'object') throw new TypeError('pepper must be an object');
  if (typeof pepper.id !== 'string' || !PEPPER_ID_RE.test(pepper.id)) {
    throw new TypeError('pepper id must match /^[A-Za-z0-9_-]{1,32}$/');
  }
  if (!(pepper.key instanceof Uint8Array)) throw new TypeError('pepper key must be a Uint8Array');
  if (pepper.key.length < MIN_PEPPER_KEY_BYTES) {
    throw new RangeError(`pepper key must be at least ${MIN_PEPPER_KEY_BYTES} bytes`);
  }
  return { id: pepper.id, key: detachBytes(pepper.key) };
}

/** NFC-normalises strings, rejects > 4096 UTF-8 bytes, and detaches pooled Buffers. */
export function normalizePassword(password: string | Uint8Array): Uint8Array {
  let bytes: Uint8Array;
  if (typeof password === 'string') {
    if (password.length > MAX_PASSWORD_BYTES * 4) {
      throw new RangeError(`password exceeds ${MAX_PASSWORD_BYTES} bytes; ehab-encrypt never truncates`);
    }
    bytes = utf8(password.normalize('NFC'));
  } else if (password instanceof Uint8Array) {
    bytes = password;
  } else {
    throw new TypeError('password must be a string or Uint8Array');
  }
  if (bytes.length > MAX_PASSWORD_BYTES) {
    throw new RangeError(`password exceeds ${MAX_PASSWORD_BYTES} bytes; ehab-encrypt never truncates`);
  }
  return detachBytes(bytes);
}
