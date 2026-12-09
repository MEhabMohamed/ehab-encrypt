/**
 * ehab-encrypt — memory-hard, post-quantum-minded password hashing.
 * Balloon hashing over SHAKE256 with a bcrypt-style API.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizePassword, SALT_LEN } from './core/params.ts';
import { formatHash, parseHash } from './format.ts';
import { resolveComparePepper, resolveHashOptions, type CompareOptions, type HashOptions } from './options.ts';
import { WorkerPool } from './worker/pool.ts';

export { hashSync, compareSync } from './sync.ts';
export { DEFAULTS, type HashOptions, type CompareOptions } from './options.ts';
export { calibrate, type CalibrateOptions, type CalibrateResult } from './calibrate.ts';
export type { Params, Pepper } from './core/params.ts';

let pool: WorkerPool | undefined;
const getPool = (): WorkerPool => (pool ??= new WorkerPool());

/** Hashes a password on a worker thread. Validates inputs on the main thread first. */
export async function hash(password: string | Uint8Array, options?: HashOptions): Promise<string> {
  const pw = normalizePassword(password);
  const { params, pepper } = resolveHashOptions(options);
  const salt = new Uint8Array(randomBytes(SALT_LEN));
  const job = pepper === undefined
    ? { op: 'derive' as const, password: pw, salt, params }
    : { op: 'derive' as const, password: pw, salt, params, pepper };
  const digest = await getPool().run(job);
  return formatHash(params, salt, digest, pepper?.id);
}

/**
 * Verifies a password on a worker thread. Resolves false for a wrong password;
 * rejects with TypeError for a malformed hash or Error for a missing pepper key.
 */
export async function compare(
  password: string | Uint8Array,
  hash: string,
  options?: CompareOptions,
): Promise<boolean> {
  const pw = normalizePassword(password);
  const parsed = parseHash(hash);
  const pepper = resolveComparePepper(parsed.pepperId, options);
  const job = pepper === undefined
    ? { op: 'derive' as const, password: pw, salt: parsed.salt, params: parsed.params }
    : { op: 'derive' as const, password: pw, salt: parsed.salt, params: parsed.params, pepper };
  const candidate = await getPool().run(job);
  return timingSafeEqual(candidate, parsed.digest);
}

/** Cost parameters stored in a hash (like `bcrypt.getRounds`). */
export interface HashInfo {
  readonly version: 1;
  readonly m: number;
  readonly t: number;
  readonly d: number;
  readonly pepperId?: string;
}

/** Reads the parameters stored in a hash string. Throws TypeError if malformed. */
export function getParams(hash: string): HashInfo {
  const { version, params, pepperId } = parseHash(hash);
  return pepperId === undefined ? { version, ...params } : { version, ...params, pepperId };
}

/** True when the stored hash is weaker than target options/DEFAULTS or uses an older pepper id. */
export function needsRehash(hash: string, options?: HashOptions): boolean {
  const { params, pepperId } = parseHash(hash);
  const target = resolveHashOptions(options);
  return (
    params.m < target.params.m ||
    params.t < target.params.t ||
    params.d < target.params.d ||
    pepperId !== target.pepper?.id
  );
}
