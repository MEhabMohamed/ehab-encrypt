import { parentPort } from 'node:worker_threads';
import { compareSync, hashSync } from '../sync.ts';
import type { CompareOptions, HashOptions } from '../options.ts';
import type { Job, Reply } from './pool.ts';

if (parentPort === null) throw new Error('ehab-encrypt worker must run inside worker_threads');
const port = parentPort;

port.on('message', (msg: Job & { id: number }) => {
  let reply: Reply;
  try {
    const value =
      msg.op === 'hash'
        ? hashSync(msg.password, msg.options as HashOptions | undefined)
        : compareSync(msg.password, msg.hash, (msg.options ?? {}) as CompareOptions);
    reply = { id: msg.id, ok: true, value };
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    reply = { id: msg.id, ok: false, name: err.name, message: err.message };
  }
  port.postMessage(reply);
});
