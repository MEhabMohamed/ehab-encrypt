import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

/** A request handled by worker.ts. */
export type Job =
  | { readonly op: 'hash'; readonly password: string | Uint8Array; readonly options: unknown }
  | { readonly op: 'compare'; readonly password: string | Uint8Array; readonly hash: string; readonly options: unknown };

/** Reply from worker.ts. */
export type Reply =
  | { readonly id: number; readonly ok: true; readonly value: string | boolean }
  | { readonly id: number; readonly ok: false; readonly name: string; readonly message: string };

interface Pending {
  readonly id: number;
  readonly job: Job;
  readonly resolve: (v: string | boolean) => void;
  readonly reject: (e: Error) => void;
}

interface Slot {
  readonly worker: Worker;
  current: Pending | undefined;
}

const ext = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
const WORKER_URL = new URL(`./worker${ext}`, import.meta.url);

function rebuildError(name: string, message: string): Error {
  if (name === 'TypeError') return new TypeError(message);
  if (name === 'RangeError') return new RangeError(message);
  return new Error(message);
}

/**
 * Small lazily-started pool of worker threads so async hashing never blocks the
 * event loop (bcrypt does the same on libuv's thread pool). Idle workers are
 * unref'd so they never keep the process alive.
 */
export class WorkerPool {
  readonly #size: number;
  readonly #slots: Slot[] = [];
  readonly #queue: Pending[] = [];
  #nextId = 1;

  constructor(size: number = Math.max(1, Math.min(4, availableParallelism()))) {
    this.#size = size;
  }

  run(job: Job): Promise<string | boolean> {
    return new Promise((resolve, reject) => {
      this.#queue.push({ id: this.#nextId++, job, resolve, reject });
      this.#drain();
    });
  }

  #drain(): void {
    while (this.#queue.length > 0) {
      let slot = this.#slots.find((s) => s.current === undefined);
      if (slot === undefined && this.#slots.length < this.#size) slot = this.#spawn();
      if (slot === undefined) return;
      const task = this.#queue.shift()!;
      slot.current = task;
      slot.worker.ref();
      slot.worker.postMessage({ id: task.id, ...task.job });
    }
  }

  #spawn(): Slot {
    const worker = new Worker(WORKER_URL, {
      // The worker only loads this package and Node built-ins, so it needs none
      // of the host's CLI flags; inheriting them breaks e.g. `--input-type`.
      execArgv: [],
    });
    const slot: Slot = { worker, current: undefined };
    worker.unref();
    worker.on('message', (reply: Reply) => {
      const task = slot.current;
      if (task === undefined || task.id !== reply.id) return;
      slot.current = undefined;
      worker.unref();
      if (reply.ok) task.resolve(reply.value);
      else task.reject(rebuildError(reply.name, reply.message));
      this.#drain();
    });
    const fail = (err: Error): void => {
      const i = this.#slots.indexOf(slot);
      if (i >= 0) this.#slots.splice(i, 1);
      const task = slot.current;
      slot.current = undefined;
      task?.reject(err);
      this.#drain();
    };
    worker.on('error', fail);
    worker.on('exit', (code) => fail(new Error(`ehab-encrypt worker exited with code ${code}`)));
    this.#slots.push(slot);
    return slot;
  }
}
