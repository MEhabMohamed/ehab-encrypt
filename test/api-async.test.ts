import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrate, compare, compareSync, hash, hashSync } from '../src/index.ts';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FAST = { m: 10, t: 1, d: 1 } as const;

test('async hash verifies with compareSync', async () => {
  const h = await hash('async-pw', FAST);
  assert.equal(compareSync('async-pw', h), true);
});

test('async compare verifies a hashSync hash', async () => {
  const h = hashSync('sync-pw', FAST);
  assert.equal(await compare('sync-pw', h), true);
  assert.equal(await compare('nope', h), false);
});

test('8 concurrent compare calls all resolve correctly', async () => {
  const h = hashSync('parallel', FAST);
  const inputs = ['parallel', 'x', 'parallel', 'y', 'parallel', 'z', 'parallel', 'w'];
  const results = await Promise.all(inputs.map((p) => compare(p, h)));
  assert.deepEqual(results, inputs.map((p) => p === 'parallel'));
});

test('async pepper round trip', async () => {
  const key = new Uint8Array(32).fill(3);
  const h = await hash('pw', { ...FAST, pepper: { id: 'p1', key } });
  assert.equal(await compare('pw', h, { peppers: { p1: key } }), true);
});

test('async errors reject with the same error type', async () => {
  await assert.rejects(compare('pw', 'garbage'), TypeError);
  await assert.rejects(hash('pw', { m: 99 }), RangeError);
  await assert.rejects(hash('a'.repeat(5000), FAST), RangeError);
});

test('async API works when the host process was started with --input-type', () => {
  const entry = new URL('../src/index.ts', import.meta.url).href;
  const script = `import { hash, compare } from ${JSON.stringify(entry)};
    const h = await hash('pw', { m: 10, t: 1, d: 1 });
    console.log(await compare('pw', h));`;
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
    env,
  });
  assert.equal(out.trim(), 'true');
});

test('calibrate returns valid parameters and a measured time', () => {
  const r = calibrate({ targetMs: 30, t: 1, d: 1 });
  assert.ok(r.m >= 10 && r.m <= 20);
  assert.equal(r.t, 1);
  assert.equal(r.d, 1);
  assert.ok(r.ms > 0);
});
