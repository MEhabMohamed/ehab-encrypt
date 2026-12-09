/**
 * Known-answer test vectors for ehab-encrypt v1.
 *
 * In the spirit of Ibn al-Haytham's i'tibar (verification by experiment): any
 * independent implementation of the published algorithm must reproduce these
 * exact digests. Changing them is a breaking change and requires v=2.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { derive, normalizePassword } from '../src/core/derive.ts';
import { compareSync } from '../src/index.ts';
import { formatHash } from '../src/format.ts';

const salt = new Uint8Array(32).map((_, i) => i); // 00 01 02 ... 1f
const hex = (b: Uint8Array): string => Buffer.from(b).toString('hex');

export const VECTORS = [
  {
    name: 'ASCII password, no pepper',
    password: 'hunter42',
    params: { m: 10, t: 3, d: 3 },
    pepper: undefined,
    digest: '9e223ceb9ffd724e36d562a3c1881917d172510956f81c09b586cf96ad6a219c',
  },
  {
    name: 'Arabic password (الخوارزمي) with pepper k1 = 0x42 * 32',
    password: '\u0627\u0644\u062e\u0648\u0627\u0631\u0632\u0645\u064a',
    params: { m: 10, t: 1, d: 3 },
    pepper: { id: 'k1', key: new Uint8Array(32).fill(0x42) },
    digest: 'ef93ca1132036c882c47962798acf5c9a30a697a26c141824dace9c8b8a124a4',
  },
] as const;

for (const v of VECTORS) {
  test(`KAT: ${v.name}`, () => {
    assert.equal(hex(derive(normalizePassword(v.password), salt, v.params, v.pepper)), v.digest);
  });

  test(`KAT verifies through the public API: ${v.name}`, () => {
    const h = formatHash(v.params, salt, Buffer.from(v.digest, 'hex'), v.pepper?.id);
    const peppers = v.pepper ? { [v.pepper.id]: v.pepper.key } : {};
    assert.equal(compareSync(v.password, h, { peppers }), true);
  });
}
