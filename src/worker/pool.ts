import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { rebuildError, toError, WORKER_URL, type Job, type Pending, type Reply, type Slot } from './types.ts';

export type { Job, Reply } from './types.ts';

/** Lazily-started pool of unref'd worker threads for non-blocking derivations. */
export class WorkerPool {
  readonly #size: number;
  readonly #slots: Slot[] = [];
  readonly #queue: Pending[] = [];
  #nextId = 1;

  constructor(size: number = Math.max(1, Math.min(4, availableParallelism()))) {
    this.#size = size;
  }

  run(job: Job): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      this.#queue.push({ id: this.#nextId++, job, resolve, reject });
      this.#drain();
    });
  }

  #drain(): void {
    while (this.#queue.length > 0) {
      let slot = this.#slots.find((s) => s.current === undefined);
      if (slot === undefined && this.#slots.length < this.#size) {
        try {
          slot = this.#spawn();
        } catch (e) {
          this.#queue.shift()!.reject(toError(e));
          continue;
        }
      }
      if (slot === undefined) return;
      const task = this.#queue.shift()!;
      slot.current = task;
      slot.worker.ref();
      try {
        slot.worker.postMessage({ id: task.id, ...task.job });
      } catch (e) {
        slot.current = undefined;
        slot.worker.unref();
        task.reject(toError(e));
      }
    }
  }

  #spawn(): Slot {
    const worker = new Worker(WORKER_URL, { execArgv: [] });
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
      worker.unref();
      const task = slot.current;
      slot.current = undefined;
      task?.reject(err);
      this.#drain();
    };
    worker.on('error', fail);
    worker.on('messageerror', fail);
    worker.on('exit', (code) => fail(new Error(`ehab-encrypt worker exited with code ${code}`)));
    this.#slots.push(slot);
    return slot;
  }
}
