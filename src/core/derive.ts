import { balloon } from './balloon.ts';
import { enc, utf8 } from './encode.ts';
import { shake256 } from './shake.ts';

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

const SEED_DOMAIN = utf8('ehab-encrypt/v1');
const EXTRACT_DOMAIN = utf8('ehab-encrypt/v1/al-hisab');
const SEED_LEN = 64;
const INDEX_LEN = 32;
const EMPTY = new Uint8Array(0);

const inRange = (v: number, [lo, hi]: readonly [number, number]): boolean => Number.isInteger(v) && v >= lo && v <= hi;

/** Throws RangeError unless every parameter is an integer within LIMITS. */
export function validateParams(p: Params): void {
  for (const k of ['m', 't', 'd'] as const) {
    if (!inRange(p[k], LIMITS[k])) {
      throw new RangeError(`parameter ${k} must be an integer in [${LIMITS[k][0]}, ${LIMITS[k][1]}], got ${p[k]}`);
    }
  }
}

/** Throws unless the pepper is well-formed. */
export function validatePepper(pepper: Pepper): void {
  if (typeof pepper.id !== 'string' || !PEPPER_ID_RE.test(pepper.id)) {
    throw new TypeError('pepper id must match /^[A-Za-z0-9_-]{1,32}$/');
  }
  if (!(pepper.key instanceof Uint8Array) || pepper.key.length < MIN_PEPPER_KEY_BYTES) {
    throw new RangeError(`pepper key must be a Uint8Array of at least ${MIN_PEPPER_KEY_BYTES} bytes`);
  }
}

/**
 * Converts a password to bytes: strings are Unicode-NFC-normalised then UTF-8
 * encoded, so the same visible password (e.g. Arabic with or without composed
 * characters) always verifies. Never truncates; rejects > 4096 bytes.
 */
export function normalizePassword(password: string | Uint8Array): Uint8Array {
  let bytes: Uint8Array;
  if (typeof password === 'string') bytes = utf8(password.normalize('NFC'));
  else if (password instanceof Uint8Array) bytes = password;
  else throw new TypeError('password must be a string or Uint8Array');
  if (bytes.length > MAX_PASSWORD_BYTES) {
    throw new RangeError(`password exceeds ${MAX_PASSWORD_BYTES} bytes; ehab-encrypt never truncates`);
  }
  return bytes;
}

/**
 * Derives the 32-byte digest.
 *
 * 1. balanced seed:  SHAKE256(enc(domain) ‖ enc(params) ‖ enc(pepperId) ‖ enc(pepperKey) ‖ enc(password) ‖ enc(salt))
 * 2. al-jabr + al-muqabala: Balloon(seed, salt, 2^m blocks of 1 KiB, t, d)
 * 3. al-hisab (reckoning): SHAKE256(enc(extract-domain) ‖ lastBlock) -> 32 bytes
 */
export function derive(password: Uint8Array, salt: Uint8Array, p: Params, pepper?: Pepper): Uint8Array {
  validateParams(p);
  if (pepper !== undefined) validatePepper(pepper);
  if (!(salt instanceof Uint8Array) || salt.length !== SALT_LEN) throw new RangeError(`salt must be ${SALT_LEN} bytes`);

  const seed = shake256(
    [
      enc(SEED_DOMAIN),
      enc(utf8(`m=${p.m},t=${p.t},d=${p.d}`)),
      enc(pepper ? utf8(pepper.id) : EMPTY),
      enc(pepper ? pepper.key : EMPTY),
      enc(password),
      enc(salt),
    ],
    SEED_LEN,
  );
  const last = balloon(shake256, seed, salt, 2 ** p.m, p.t, p.d, BLOCK_LEN, INDEX_LEN);
  return shake256([enc(EXTRACT_DOMAIN), last], DIGEST_LEN);
}
