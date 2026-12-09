import { DIGEST_LEN, PEPPER_ID_RE, SALT_LEN, validateParams, type Params } from './core/params.ts';

/** Parsed contents of an ehab-encrypt hash string. */
export interface ParsedHash {
  readonly version: 1;
  readonly params: Params;
  readonly pepperId?: string;
  readonly salt: Uint8Array;
  readonly digest: Uint8Array;
}

const PREFIX = '$ehab$v=1$';
const MAX_HASH_LEN = 256;
const B64_RE = /^[A-Za-z0-9+/]+$/;
const INT_RE = /^(0|[1-9][0-9]{0,2})$/;

const toB64 = (b: Uint8Array): string => Buffer.from(b).toString('base64').replace(/=+$/, '');

function fromB64(s: string, len: number, what: string): Uint8Array {
  if (!B64_RE.test(s)) throw new TypeError(`invalid ${what} encoding`);
  const bytes = Buffer.from(s, 'base64');
  if (bytes.length !== len || toB64(bytes) !== s) throw new TypeError(`${what} must be ${len} bytes`);
  return new Uint8Array(bytes);
}

/** Serialises `$ehab$v=1$m=<m>,t=<t>,d=<d>[,k=<pepperId>]$<salt>$<digest>`. */
export function formatHash(p: Params, salt: Uint8Array, digest: Uint8Array, pepperId?: string): string {
  validateParams(p);
  if (!(salt instanceof Uint8Array) || salt.length !== SALT_LEN) throw new RangeError(`salt must be ${SALT_LEN} bytes`);
  if (!(digest instanceof Uint8Array) || digest.length !== DIGEST_LEN) {
    throw new RangeError(`digest must be ${DIGEST_LEN} bytes`);
  }
  if (pepperId !== undefined && (typeof pepperId !== 'string' || !PEPPER_ID_RE.test(pepperId))) {
    throw new TypeError('invalid pepper id');
  }
  const k = pepperId === undefined ? '' : `,k=${pepperId}`;
  return `${PREFIX}m=${p.m},t=${p.t},d=${p.d}${k}$${toB64(salt)}$${toB64(digest)}`;
}

/** Parses and validates a hash string, rejecting out-of-bounds parameters before allocation. */
export function parseHash(hash: string): ParsedHash {
  if (typeof hash !== 'string') throw new TypeError('hash must be a string');
  if (hash.length > MAX_HASH_LEN || !hash.startsWith(PREFIX)) throw new TypeError('not an ehab-encrypt v1 hash');

  const fields = hash.slice(PREFIX.length).split('$');
  if (fields.length !== 3) throw new TypeError('malformed hash: expected params, salt and digest');
  const [paramStr, saltStr, digestStr] = fields as [string, string, string];

  const seen = new Map<string, string>();
  for (const pair of paramStr.split(',')) {
    const eq = pair.indexOf('=');
    const key = eq > 0 ? pair.slice(0, eq) : '';
    if (!['m', 't', 'd', 'k'].includes(key) || seen.has(key)) throw new TypeError(`malformed parameter "${pair}"`);
    seen.set(key, pair.slice(eq + 1));
  }

  const num = (key: 'm' | 't' | 'd'): number => {
    const v = seen.get(key);
    if (v === undefined || !INT_RE.test(v)) throw new TypeError(`missing or invalid parameter ${key}`);
    return Number(v);
  };
  const params: Params = { m: num('m'), t: num('t'), d: num('d') };
  try {
    validateParams(params);
  } catch (e) {
    throw new TypeError(`hash parameters out of bounds: ${(e as Error).message}`);
  }

  const pepperId = seen.get('k');
  if (pepperId !== undefined && !PEPPER_ID_RE.test(pepperId)) throw new TypeError('invalid pepper id');
  const salt = fromB64(saltStr, SALT_LEN, 'salt');
  const digest = fromB64(digestStr, DIGEST_LEN, 'digest');
  return pepperId === undefined ? { version: 1, params, salt, digest } : { version: 1, params, pepperId, salt, digest };
}
