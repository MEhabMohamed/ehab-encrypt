import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatHash, parseHash } from '../src/format.ts';

const salt = new Uint8Array(32).map((_, i) => i);
const digest = new Uint8Array(32).map((_, i) => 255 - i);
const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64').replace(/=+$/, '');

test('formatHash produces the PHC-style string', () => {
  const s = formatHash({ m: 12, t: 3, d: 3 }, salt, digest);
  assert.equal(s, `$ehab$v=1$m=12,t=3,d=3$${b64(salt)}$${b64(digest)}`);
});

test('formatHash includes the pepper id', () => {
  const s = formatHash({ m: 12, t: 3, d: 3 }, salt, digest, 'k2026');
  assert.match(s, /^\$ehab\$v=1\$m=12,t=3,d=3,k=k2026\$/);
});

test('parseHash round-trips', () => {
  const parsed = parseHash(formatHash({ m: 14, t: 2, d: 4 }, salt, digest, 'prod_1'));
  assert.deepEqual(parsed.params, { m: 14, t: 2, d: 4 });
  assert.equal(parsed.version, 1);
  assert.equal(parsed.pepperId, 'prod_1');
  assert.deepEqual([...parsed.salt], [...salt]);
  assert.deepEqual([...parsed.digest], [...digest]);
});

test('parseHash without pepper leaves pepperId undefined', () => {
  assert.equal(parseHash(formatHash({ m: 12, t: 3, d: 3 }, salt, digest)).pepperId, undefined);
});

test('parseHash rejects malformed strings with TypeError', () => {
  const good = formatHash({ m: 12, t: 3, d: 3 }, salt, digest);
  const S = b64(salt);
  const D = b64(digest);
  const bad = [
    '',
    'not a hash',
    good.replace('$ehab$', '$argon2id$'),
    good.replace('v=1', 'v=2'),
    `$ehab$v=1$m=12,t=3$${S}$${D}`,
    `$ehab$v=1$m=12,t=3,d=3$${S}`,
    `$ehab$v=1$m=30,t=3,d=3$${S}$${D}`,
    `$ehab$v=1$m=12,t=0,d=3$${S}$${D}`,
    `$ehab$v=1$m=012,t=3,d=3$${S}$${D}`,
    `$ehab$v=1$m=12,t=3,d=3,x=1$${S}$${D}`,
    `$ehab$v=1$m=12,m=12,t=3,d=3$${S}$${D}`,
    `$ehab$v=1$m=12,t=3,d=3,k=bad!id$${S}$${D}`,
    `$ehab$v=1$m=12,t=3,d=3$${S}!$${D}`,
    `$ehab$v=1$m=12,t=3,d=3$${b64(salt.subarray(0, 16))}$${D}`,
    `$ehab$v=1$m=12,t=3,d=3$${S}$${b64(digest.subarray(0, 31))}`,
    `$ehab$v=1$m=12,t=3,d=3$${S}=$${D}`,
    `${good}$extra`,
  ];
  for (const s of bad) assert.throws(() => parseHash(s), TypeError, s);
});

test('parseHash rejects non-strings', () => {
  assert.throws(() => parseHash(undefined as unknown as string), TypeError);
  assert.throws(() => parseHash('x'.repeat(10_000)), TypeError);
});
