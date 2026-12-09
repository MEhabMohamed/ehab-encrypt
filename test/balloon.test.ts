import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { balloon, type HashFn } from '../src/core/balloon.ts';

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const toHex = (b: Uint8Array): string => Buffer.from(b).toString('hex');

// SHA-256 binding (ignores outLen, always 32 bytes) — mirrors the Balloon reference implementation.
const sha256: HashFn = (parts) => {
  const h = createHash('sha256');
  for (const p of parts) {
    if (typeof p === 'number') {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(BigInt(p));
      h.update(b);
    } else {
      h.update(p);
    }
  }
  return new Uint8Array(h.digest());
};

test('reproduces the published Balloon (SHA-256) reference vector', () => {
  const out = balloon(sha256, utf8('hunter42'), utf8('examplesalt'), 1024, 3, 3, 32);
  assert.equal(toHex(out), '716043dff777b44aa7b88dcbab12c078abecfac9d289c5b5195967aa63440dfb');
});

test('rejects a space cost that is not a power of two', () => {
  assert.throws(() => balloon(sha256, utf8('a'), utf8('b'), 1000, 1, 3, 32), RangeError);
});

test('is sensitive to the time cost', () => {
  const a = balloon(sha256, utf8('pw'), utf8('salt'), 16, 1, 3, 32);
  const b = balloon(sha256, utf8('pw'), utf8('salt'), 16, 2, 3, 32);
  assert.notEqual(toHex(a), toHex(b));
});
