import { test } from 'node:test';
import assert from 'node:assert/strict';
import { derive, normalizePassword, validateParams, type Params } from '../src/core/derive.ts';
import { compareSync, hashSync } from '../src/index.ts';

const salt = new Uint8Array(32).fill(7);
const P: Params = { m: 10, t: 1, d: 1 };

test('passwords longer than 4096 bytes are rejected, not truncated', () => {
  assert.throws(() => normalizePassword('a'.repeat(4097)), RangeError);
  assert.throws(() => normalizePassword('a'.repeat(50_000)), RangeError);
  assert.doesNotThrow(() => normalizePassword('a'.repeat(4096)));
  assert.throws(() => normalizePassword(new Uint8Array(4097)), RangeError);
});

test('validateParams enforces bounds', () => {
  assert.doesNotThrow(() => validateParams({ m: 10, t: 1, d: 1 }));
  assert.doesNotThrow(() => validateParams({ m: 20, t: 32, d: 8 }));
  for (const bad of [
    { m: 9, t: 1, d: 1 },
    { m: 21, t: 1, d: 1 },
    { m: 10, t: 0, d: 1 },
    { m: 10, t: 33, d: 1 },
    { m: 10, t: 1, d: 0 },
    { m: 10, t: 1, d: 9 },
    { m: 10.5, t: 1, d: 1 },
  ]) {
    assert.throws(() => validateParams(bad), RangeError, JSON.stringify(bad));
  }
});

test('derive rejects a short or non-Uint8Array pepper key and malformed pepper id', () => {
  const pw = normalizePassword('pw');
  assert.throws(() => derive(pw, salt, P, { id: 'k', key: new Uint8Array(31) }), RangeError);
  assert.throws(() => derive(pw, salt, P, { id: 'k', key: 'hex'.repeat(20) as unknown as Uint8Array }), TypeError);
  assert.throws(() => derive(pw, salt, P, { id: 'bad id!', key: new Uint8Array(32) }), TypeError);
});

test('normalizePassword detaches pooled Node Buffer views into tight Uint8Arrays', () => {
  const secret = Buffer.from('SECRET_NEIGHBOUR_IN_POOL_SLAB');
  const pw = Buffer.from('tiny');
  assert.equal(secret.buffer, pw.buffer);
  const out = normalizePassword(pw);
  assert.equal(out.buffer.byteLength, pw.byteLength);
  assert.notEqual(out.buffer, secret.buffer);
});

test('compareSync rejects non-object options or peppers dictionary with TypeError', () => {
  const h = hashSync('pw', P);
  assert.throws(() => compareSync('pw', h, null as never), TypeError);
  assert.throws(() => compareSync('pw', h, 'bad' as never), TypeError);
  assert.throws(() => compareSync('pw', h, { peppers: 'bad' as never }), TypeError);
});
