import { validateParams, validatePepper, type Params, type Pepper } from './core/params.ts';

/**
 * Default cost: 2^12 KiB = 4 MiB of memory (1000x bcrypt's ~4 KiB), 2 mixing
 * rounds, 3 dependencies per block (~450 ms on the reference dev machine).
 */
export const DEFAULTS: Params = Object.freeze({ m: 12, t: 2, d: 3 });

/** Options for `hash` / `hashSync` / `needsRehash`. */
export interface HashOptions {
  /** Memory cost: 2^m KiB (10..20). */
  readonly m?: number;
  /** Time cost: mixing rounds (1..32). */
  readonly t?: number;
  /** Dependencies per block (1..8). */
  readonly d?: number;
  /** Optional server-side secret; its id is stored in the hash for rotation. */
  readonly pepper?: Pepper;
}

/** Options for `compare` / `compareSync`. */
export interface CompareOptions {
  /** Pepper keys by id. Required when the hash was created with a pepper. */
  readonly peppers?: Readonly<Record<string, Uint8Array>>;
}

/** Merges options over DEFAULTS, validates, and detaches any pepper key buffer. */
export function resolveHashOptions(options: HashOptions = {}): { params: Params; pepper?: Pepper } {
  if (options === null || typeof options !== 'object') throw new TypeError('options must be an object');
  const params: Params = {
    m: options.m ?? DEFAULTS.m,
    t: options.t ?? DEFAULTS.t,
    d: options.d ?? DEFAULTS.d,
  };
  validateParams(params);
  if (options.pepper === undefined) return { params };
  return { params, pepper: validatePepper(options.pepper) };
}

/** Resolves and validates the single matching pepper key for a parsed hash. */
export function resolveComparePepper(pepperId: string | undefined, options: CompareOptions = {}): Pepper | undefined {
  if (options === null || typeof options !== 'object') throw new TypeError('options must be an object');
  if (options.peppers !== undefined && (options.peppers === null || typeof options.peppers !== 'object')) {
    throw new TypeError('options.peppers must be an object');
  }
  if (pepperId === undefined) return undefined;
  const peppers = options.peppers ?? {};
  const key = Object.hasOwn(peppers, pepperId) ? peppers[pepperId] : undefined;
  if (key === undefined) throw new Error(`hash requires pepper "${pepperId}" but no key was supplied`);
  return validatePepper({ id: pepperId, key });
}
