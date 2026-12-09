import { randomBytes, timingSafeEqual } from 'node:crypto';
import { derive, normalizePassword, SALT_LEN, type Pepper } from './core/derive.ts';
import { formatHash, parseHash } from './format.ts';
import { resolveHashOptions, type CompareOptions, type HashOptions } from './options.ts';

/** Hashes a password synchronously (blocks the calling thread). */
export function hashSync(password: string | Uint8Array, options?: HashOptions): string {
  const pw = normalizePassword(password);
  const { params, pepper } = resolveHashOptions(options);
  const salt = new Uint8Array(randomBytes(SALT_LEN));
  const digest = derive(pw, salt, params, pepper);
  return formatHash(params, salt, digest, pepper?.id);
}

/**
 * Verifies a password against a stored hash synchronously.
 * Returns false for a wrong password; throws TypeError for a malformed hash and
 * Error when the hash needs a pepper key that was not supplied (fail closed).
 */
export function compareSync(password: string | Uint8Array, hash: string, options: CompareOptions = {}): boolean {
  const pw = normalizePassword(password);
  const parsed = parseHash(hash);
  let pepper: Pepper | undefined;
  if (parsed.pepperId !== undefined) {
    const peppers = options.peppers ?? {};
    const key = Object.hasOwn(peppers, parsed.pepperId) ? peppers[parsed.pepperId] : undefined;
    if (key === undefined) throw new Error(`hash requires pepper "${parsed.pepperId}" but no key was supplied`);
    pepper = { id: parsed.pepperId, key };
  }
  const candidate = derive(pw, parsed.salt, parsed.params, pepper);
  return timingSafeEqual(candidate, parsed.digest);
}
