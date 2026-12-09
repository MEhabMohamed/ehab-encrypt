import { parentPort } from 'node:worker_threads';
import { derive } from '../core/derive.ts';
import type { Job, Reply } from './types.ts';

if (parentPort === null) throw new Error('ehab-encrypt worker must run inside worker_threads');
const port = parentPort;

port.on('message', (msg: Job & { id: number }) => {
  if (msg.op !== 'derive') {
    process.exit(1);
  }
  let reply: Reply;
  try {
    const value = derive(msg.password, msg.salt, msg.params, msg.pepper);
    reply = { id: msg.id, ok: true, value };
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    reply = { id: msg.id, ok: false, name: err.name, message: err.message };
  }
  port.postMessage(reply);
});

port.on('messageerror', () => {
  process.exit(1);
});
