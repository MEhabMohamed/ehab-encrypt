/**
 * ehab-encrypt — memory-hard, post-quantum-minded password hashing.
 *
 * Balloon hashing over SHAKE256 with a bcrypt-style API.
 */
import { parseHash } from './format.ts';
import { resolveHashOptions, type HashOptions } from './options.ts';

export { hashSync, compareSync } from './sync.ts';
export { DEFAULTS, type HashOptions, type CompareOptions } from './options.ts';
export type { Params, Pepper } from './core/derive.ts';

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
