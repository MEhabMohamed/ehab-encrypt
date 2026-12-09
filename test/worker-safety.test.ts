import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compare, hash } from '../src/index.ts';
import { WorkerPool } from '../src/worker/pool.ts';

const FAST = { m: 10, t: 1, d: 1 } as const;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = new URL('../src/index.ts', import.meta.url).href;

const runSub = (code: string): string => {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 2500,
    env,
  }).trim();
};

test('calibrate rejects Infinity, NaN, and non-positive targets', () => {
  const out = runSub(`import { calibrate } from ${JSON.stringify(ENTRY)};
    const bad = [Infinity, -Infinity, Number.NaN, 0, -5];
    let rejected = 0;
    for (const targetMs of bad) {
      try { calibrate({ targetMs }); } catch (e) { if (e instanceof RangeError) rejected++; }
    }
    console.log(rejected);`);
  assert.equal(out, '5');
});

test('non-cloneable inputs reject with TypeError and do not hang the process', () => {
  const out = runSub(`import { hash, compare, hashSync } from ${JSON.stringify(ENTRY)};
    const h = hashSync('ok', { m: 10, t: 1, d: 1 });
    let caught = 0;
    try { await hash((() => {})); } catch (e) { if (e instanceof TypeError) caught++; }
    const ok = await compare('ok', h, { extraFn: () => {} });
    console.log(caught + ':' + ok);`);
  assert.equal(out, '1:true');
});

test('concurrent async hash calls produce distinct valid hashes', async () => {
  const hashes = await Promise.all(Array.from({ length: 6 }, () => hash('same-pw', FAST)));
  assert.equal(new Set(hashes).size, 6);
  for (const h of hashes) assert.equal(await compare('same-pw', h), true);
});

test('async missing pepper rejects and prototype pepper ids fail closed', async () => {
  const key = new Uint8Array(32).fill(5);
  const h = await hash('pw', { ...FAST, pepper: { id: 'toString', key } });
  await assert.rejects(compare('pw', h, { peppers: {} }), /pepper/);
  assert.equal(await compare('pw', h, { peppers: { toString: key } }), true);
});

test('WorkerPool recovers cleanly after a worker exits mid-task', async () => {
  const pool = new WorkerPool(1);
  const salt = new Uint8Array(32).fill(1);
  await assert.rejects(pool.run({ op: 'crash' as never, password: salt, salt, params: FAST }));
  const digest = await pool.run({ op: 'derive', password: new Uint8Array([1, 2]), salt, params: FAST });
  assert.equal(digest instanceof Uint8Array && digest.length, 32);
});

test('WorkerPool survives queued DataCloneError without leaking slots or crashing', async () => {
  const pool = new WorkerPool(1);
  const salt = new Uint8Array(32).fill(2);
  const p1 = pool.run({ op: 'derive', password: new Uint8Array([1]), salt, params: FAST });
  const pBad = pool.run({ op: 'derive', password: (() => {}) as never, salt, params: FAST });
  const p2 = pool.run({ op: 'derive', password: new Uint8Array([2]), salt, params: FAST });
  assert.equal((await p1).length, 32);
  await assert.rejects(pBad);
  assert.equal((await p2).length, 32);
});
