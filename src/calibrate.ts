import { performance } from 'node:perf_hooks';
import { derive, LIMITS, SALT_LEN, validateParams, type Params } from './core/derive.ts';
import { DEFAULTS } from './options.ts';

export interface CalibrateOptions {
  /** Desired upper bound for one hash, in milliseconds. */
  readonly targetMs: number;
  /** Time cost to hold fixed while searching memory cost (default DEFAULTS.t). */
  readonly t?: number;
  /** Dependencies per block (default DEFAULTS.d). */
  readonly d?: number;
}

export interface CalibrateResult extends Params {
  /** Measured duration of one hash with the returned parameters. */
  readonly ms: number;
}

/**
 * Ibn al-Haytham's rule: measure, don't assume. Runs real derivations on this
 * machine, doubling memory until the next step would exceed `targetMs`, and
 * returns the largest memory cost that fits (never below the minimum m = 10).
 * Run it once at deploy time, not per request.
 */
export function calibrate(options: CalibrateOptions): CalibrateResult {
  const { targetMs } = options;
  if (typeof targetMs !== 'number' || !(targetMs > 0)) throw new RangeError('targetMs must be a positive number');
  const t = options.t ?? DEFAULTS.t;
  const d = options.d ?? DEFAULTS.d;
  const pw = new Uint8Array(16);
  const salt = new Uint8Array(SALT_LEN);

  let best: CalibrateResult | undefined;
  for (let m: number = LIMITS.m[0]; m <= LIMITS.m[1]; m++) {
    const params = { m, t, d };
    validateParams(params);
    const start = performance.now();
    derive(pw, salt, params);
    const ms = performance.now() - start;
    if (best !== undefined && ms > targetMs) break;
    best = { m, t, d, ms };
    if (ms > targetMs) break; // even the minimum exceeds the target
  }
  return best!;
}
