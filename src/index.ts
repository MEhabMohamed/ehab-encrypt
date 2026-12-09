/**
 * ehab-encrypt — memory-hard, post-quantum-minded password hashing.
 *
 * Balloon hashing over SHAKE256 with a bcrypt-style API.
 */
import { parseHash } from './format.ts';
import { resolveHashOptions, type CompareOptions, type HashOptions } from './options.ts';
import { WorkerPool } from './worker/pool.ts';

export { hashSync, compareSync } from './sync.ts';
export { DEFAULTS, type HashOptions, type CompareOptions } from './options.ts';
export { calibrate, type CalibrateOptions, type CalibrateResult } from './calibrate.ts';
export type { Params, Pepper } from './core/derive.ts';

let pool: WorkerPool | undefined;
const getPool = (): WorkerPool => (pool ??= new WorkerPool());

/** Hashes a password on a worker thread. Resolves to the storable hash string. */
export async function hash(password: string | Uint8Array, options?: HashOptions): Promise<string> {
  return (await getPool().run({ op: 'hash', password, options })) as string;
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
  return (await getPool().run({ op: 'compare', password, hash, options })) as boolean;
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

/**
 * True when the stored hash is weaker than the target options (or DEFAULTS), or
 * when its pepper id differs from the target pepper. Re-hash on next login.
 */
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
