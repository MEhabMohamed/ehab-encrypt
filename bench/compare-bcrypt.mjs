// Benchmark: ehab-encrypt vs bcrypt (npm) vs Node's native Argon2id.
// Usage: npm run build && npm run bench
import { performance } from 'node:perf_hooks';
import crypto from 'node:crypto';
import * as ehab from '../dist/index.js';

const PASSWORD = 'correct horse battery staple';
const RUNS = 5;

function time(fn) {
  fn(); // warm-up
  const samples = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    fn();
    samples.push(performance.now() - t);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

const rows = [];
const add = (name, memory, fn) => rows.push({ name, memory, 'median ms': time(fn).toFixed(1) });

let bcrypt;
try {
  bcrypt = (await import('bcrypt')).default;
} catch {
  console.warn('bcrypt not available (native build missing) - skipping bcrypt rows');
}
if (bcrypt) {
  for (const cost of [10, 12]) add(`bcrypt cost=${cost}`, '4 KiB', () => bcrypt.hashSync(PASSWORD, cost));
}

for (const p of [
  { m: 10, t: 2, d: 3 },
  { m: 11, t: 2, d: 3 },
  ehab.DEFAULTS,
  { m: 12, t: 3, d: 3 },
  { m: 13, t: 2, d: 3 },
]) {
  const tag = p === ehab.DEFAULTS ? ' (default)' : '';
  add(`ehab-encrypt m=${p.m},t=${p.t},d=${p.d}${tag}`, `${2 ** p.m / 1024} MiB`, () => ehab.hashSync(PASSWORD, p));
}

if (typeof crypto.argon2Sync === 'function') {
  const nonce = crypto.randomBytes(16);
  add('node:crypto argon2id m=19MiB,t=2 (OWASP)', '19 MiB', () =>
    crypto.argon2Sync('argon2id', { message: PASSWORD, nonce, parallelism: 1, tagLength: 32, memory: 19456, passes: 2 }),
  );
}

console.log(`Node ${process.version}, ${process.platform}/${process.arch}, ${RUNS} runs (median)`);
console.table(rows);
