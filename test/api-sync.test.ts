import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSync, getParams, hashSync, needsRehash, DEFAULTS } from '../src/index.ts';

const FAST = { m: 10, t: 1, d: 1 } as const;
const key = new Uint8Array(32).fill(9);

test('hashSync output verifies with compareSync', () => {
  const h = hashSync('كلمة السر 123', FAST);
  assert.match(h, /^\$ehab\$v=1\$m=10,t=1,d=1\$/);
  assert.equal(compareSync('كلمة السر 123', h), true);
});

test('compareSync returns false for a wrong password', () => {
  const h = hashSync('right', FAST);
  assert.equal(compareSync('wrong', h), false);
  assert.equal(compareSync('', h), false);
});

test('hashing the same password twice yields different strings (random salt)', () => {
  assert.notEqual(hashSync('same', FAST), hashSync('same', FAST));
});

test('Uint8Array passwords are accepted', () => {
  const pw = new Uint8Array([0, 1, 2, 255]);
  assert.equal(compareSync(pw, hashSync(pw, FAST)), true);
});

test('compareSync throws TypeError on a malformed hash', () => {
  assert.throws(() => compareSync('pw', '$2b$10$abcdefghijklmnopqrstuu'), TypeError);
  const h = hashSync('pw', FAST);
  assert.throws(() => compareSync('pw', h.slice(0, -3)), TypeError);
});

test('compareSync detects a tampered digest', () => {
  const h = hashSync('pw', FAST);
  const last = h.at(-2) === 'A' ? 'B' : 'A';
  const tampered = h.slice(0, -2) + last + h.slice(-1);
  assert.equal(compareSync('pw', tampered), false);
});

test('pepper round trip and fail-closed when the key is missing', () => {
  const h = hashSync('pw', { ...FAST, pepper: { id: 'k1', key } });
  assert.match(h, /,k=k1\$/);
  assert.equal(compareSync('pw', h, { peppers: { k1: key } }), true);
  assert.equal(compareSync('pw', h, { peppers: { k1: new Uint8Array(32).fill(8) } }), false);
  assert.throws(() => compareSync('pw', h), /pepper/);
  assert.throws(() => compareSync('pw', h, { peppers: { other: key } }), /pepper/);
});

test('needsRehash compares stored params against the target', () => {
  const h = hashSync('pw', FAST);
  assert.equal(needsRehash(h, FAST), false);
  assert.equal(needsRehash(h, { ...FAST, m: 11 }), true);
  assert.equal(needsRehash(h, { ...FAST, t: 2 }), true);
  assert.equal(needsRehash(h, { ...FAST, d: 2 }), true);
  assert.equal(needsRehash(h), true, 'defaults are stronger than FAST');
  assert.equal(needsRehash(h, { ...FAST, pepper: { id: 'k1', key } }), true, 'pepper added');
});

test('getParams reads the cost parameters like bcrypt.getRounds', () => {
  const h = hashSync('pw', { ...FAST, pepper: { id: 'k1', key } });
  assert.deepEqual(getParams(h), { version: 1, m: 10, t: 1, d: 1, pepperId: 'k1' });
});

test('defaults are within the allowed bounds and partial options merge with them', () => {
  assert.ok(DEFAULTS.m >= 10 && DEFAULTS.t >= 1 && DEFAULTS.d >= 1);
  const h = hashSync('pw', { m: 10, t: 1 });
  assert.equal(getParams(h).d, DEFAULTS.d);
});

test('invalid options throw RangeError', () => {
  assert.throws(() => hashSync('pw', { m: 25 }), RangeError);
});
