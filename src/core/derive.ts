import { balloon } from './balloon.ts';
import { enc, utf8 } from './encode.ts';
import {
  BLOCK_LEN,
  DIGEST_LEN,
  SALT_LEN,
  validateParams,
  validatePepper,
  type Params,
  type Pepper,
} from './params.ts';
import { shake256 } from './shake.ts';

export {
  BLOCK_LEN,
  DIGEST_LEN,
  LIMITS,
  MAX_PASSWORD_BYTES,
  MIN_PEPPER_KEY_BYTES,
  PEPPER_ID_RE,
  SALT_LEN,
  detachBytes,
  normalizePassword,
  validateParams,
  validatePepper,
  type Params,
  type Pepper,
} from './params.ts';

const SEED_DOMAIN = utf8('ehab-encrypt/v1');
const EXTRACT_DOMAIN = utf8('ehab-encrypt/v1/al-hisab');
const SEED_LEN = 64;
const INDEX_LEN = 32;
const EMPTY = new Uint8Array(0);

/**
 * Derives the 32-byte digest:
 *   0. balanced seed (SHAKE256 over length-prefixed inputs)
 *   1-2. al-jabr & al-muqabala (Balloon over 2^m x 1 KiB blocks)
 *   3. al-hisab (domain-separated SHAKE256 extraction)
 */
export function derive(password: Uint8Array, salt: Uint8Array, p: Params, pepper?: Pepper): Uint8Array {
  validateParams(p);
  const cleanPepper = pepper === undefined ? undefined : validatePepper(pepper);
  if (!(salt instanceof Uint8Array) || salt.length !== SALT_LEN) throw new RangeError(`salt must be ${SALT_LEN} bytes`);

  const seed = shake256(
    [
      enc(SEED_DOMAIN),
      enc(utf8(`m=${p.m},t=${p.t},d=${p.d}`)),
      enc(cleanPepper ? utf8(cleanPepper.id) : EMPTY),
      enc(cleanPepper ? cleanPepper.key : EMPTY),
      enc(password),
      enc(salt),
    ],
    SEED_LEN,
  );
  const last = balloon(shake256, seed, salt, 2 ** p.m, p.t, p.d, BLOCK_LEN, INDEX_LEN);
  return shake256([enc(EXTRACT_DOMAIN), last], DIGEST_LEN);
}
