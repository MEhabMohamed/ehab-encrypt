import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enc, u64le } from '../src/core/encode.ts';
import { derive, normalizePassword, validateParams, type Params } from '../src/core/derive.ts';

const hex = (b: Uint8Array): string => Buffer.from(b).toString('hex');
const salt = new Uint8Array(32).fill(7);
const P: Params = { m: 10, t: 1, d: 1 };

test('u64le encodes integers as fixed-width little-endian', () => {
  assert.equal(hex(u64le(258)), '0201000000000000');
});

test('enc length-prefixes its input', () => {
  assert.equal(hex(enc(new TextEncoder().encode('ab'))), '02000000000000006162');
});

test('derive is deterministic and returns 32 bytes', () => {
  const pw = normalizePassword('correct horse');
  const a = derive(pw, salt, P);
  const b = derive(pw, salt, P);
  assert.equal(a.length, 32);
  assert.equal(hex(a), hex(b));
});

test('derive changes when any input changes', () => {
  const pw = normalizePassword('correct horse');
  const base = hex(derive(pw, salt, P));
  const variants = [
    derive(normalizePassword('correct horsf'), salt, P),
    derive(pw, new Uint8Array(32).fill(8), P),
    derive(pw, salt, { ...P, m: 11 }),
    derive(pw, salt, { ...P, t: 2 }),
    derive(pw, salt, { ...P, d: 2 }),
    derive(pw, salt, P, { id: 'k1', key: new Uint8Array(32).fill(1) }),
  ];
  for (const v of variants) assert.notEqual(hex(v), base);
});

test('pepper id is bound into the result', () => {
  const pw = normalizePassword('pw');
  const key = new Uint8Array(32).fill(1);
  assert.notEqual(hex(derive(pw, salt, P, { id: 'a', key })), hex(derive(pw, salt, P, { id: 'b', key })));
});

test('NFC and NFD forms of a password normalise to the same bytes', () => {
  const nfc = 'caf\u00e9 \u0645\u0631\u062d\u0628\u0627';
  const nfd = 'cafe\u0301 \u0645\u0631\u062d\u0628\u0627';
  assert.equal(hex(normalizePassword(nfc)), hex(normalizePassword(nfd)));
});

test('passwords longer than 4096 bytes are rejected, not truncated', () => {
  assert.throws(() => normalizePassword('a'.repeat(4097)), RangeError);
  assert.doesNotThrow(() => normalizePassword('a'.repeat(4096)));
  assert.throws(() => normalizePassword(new Uint8Array(4097)), RangeError);
});

test('passwords differing after byte 72 derive differently (no bcrypt truncation)', () => {
  const a = 'x'.repeat(75) + 'A' + 'y'.repeat(4);
  const b = 'x'.repeat(75) + 'B' + 'y'.repeat(4);
  assert.notEqual(hex(derive(normalizePassword(a), salt, P)), hex(derive(normalizePassword(b), salt, P)));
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

test('derive rejects a short pepper key and a malformed pepper id', () => {
  const pw = normalizePassword('pw');
  assert.throws(() => derive(pw, salt, P, { id: 'k', key: new Uint8Array(31) }), RangeError);
  assert.throws(() => derive(pw, salt, P, { id: 'bad id!', key: new Uint8Array(32) }), TypeError);
});
