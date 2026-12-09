import type { Worker } from 'node:worker_threads';
import type { Params, Pepper } from '../core/params.ts';

/** Pre-validated derivation request sent across worker_threads. */
export interface Job {
  readonly op: 'derive';
  readonly password: Uint8Array;
  readonly salt: Uint8Array;
  readonly params: Params;
  readonly pepper?: Pepper;
}

/** Reply from worker.ts. */
export type Reply =
  | { readonly id: number; readonly ok: true; readonly value: Uint8Array }
  | { readonly id: number; readonly ok: false; readonly name: string; readonly message: string };

export interface Pending {
  readonly id: number;
  readonly job: Job;
  readonly resolve: (v: Uint8Array) => void;
  readonly reject: (e: Error) => void;
}

export interface Slot {
  readonly worker: Worker;
  current: Pending | undefined;
}

/** Reconstructs matching Error subclasses across the thread boundary. */
export function rebuildError(name: string, message: string): Error {
  if (name === 'TypeError') return new TypeError(message);
  if (name === 'RangeError') return new RangeError(message);
  return new Error(message);
}

export const toError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

const ext = new URL(import.meta.url).pathname.endsWith('.ts') ? '.ts' : '.js';
export const WORKER_URL = new URL(`./worker${ext}`, import.meta.url);
