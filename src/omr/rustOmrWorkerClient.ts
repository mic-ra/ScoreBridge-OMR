import { Worker } from 'node:worker_threads';
import type {
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedNotehead,
  GuidedStaffSystem,
  LyricSearchBand,
} from '../types/omr.ts';
import type {
  RustOmrArcsOptions,
  RustOmrClassicalOptions,
  RustOmrClassicalResult,
  RustOmrGeometryStepPayload,
  RustOmrGeometryStepResult,
  RustOmrLocalAccidentalsOptions,
  RustOmrLyricBandsOptions,
  RustOmrPreprocessMeta,
  RustOmrPreprocessOptions,
  RustOmrSessionInfo,
} from './rustOmrAdapter.ts';
import type {
  RustOmrWorkerInitData,
  RustOmrWorkerRequest,
  RustOmrWorkerResponse,
} from './rustOmrWorker.ts';

export interface RustOmrWorkerClientOptions {
  wasmModuleUrl: string;
  /** Optional override for bundled worker script URL (e.g. dist-desktop ESM output). */
  workerUrl?: URL | string;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

export interface RustOmrWorkerClient {
  initSessionFromImage(
    bytes: Uint8Array,
    mimeType: string,
    filename: string,
    options?: RustOmrPreprocessOptions
  ): Promise<RustOmrPreprocessMeta>;
  getSessionInfo(sessionId: string): Promise<RustOmrSessionInfo>;
  getSessionBin(sessionId: string): Promise<Uint8Array>;
  hasSession(sessionId: string): Promise<boolean>;
  evictSession(sessionId: string): Promise<boolean>;
  clearSessions(): Promise<void>;
  getSessionCount(): Promise<number>;
  runGuidedGeometryStep(
    sessionId: string,
    targetStep: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12,
    payload?: RustOmrGeometryStepPayload
  ): Promise<RustOmrGeometryStepResult>;
  detectArcs(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    beams: GuidedBeam[],
    options?: RustOmrArcsOptions
  ): Promise<GuidedArc[]>;
  detectLocalAccidentals(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    options?: RustOmrLocalAccidentalsOptions
  ): Promise<GuidedNotehead[]>;
  detectLyricBands(
    sessionId: string,
    systems: GuidedStaffSystem[],
    options?: RustOmrLyricBandsOptions
  ): Promise<Record<string, LyricSearchBand>>;
  runClassicalOfflineOmr(
    bytes: Uint8Array,
    mimeType: string,
    options?: RustOmrClassicalOptions
  ): Promise<RustOmrClassicalResult>;
  terminate(): Promise<number>;
}

/**
 * Promise-based client that executes all `omr-wasm` compute inside a dedicated Node Worker Thread
 * so long multi-page PDF rasterizations and CV steps never block Express or UI responsiveness.
 */
export function createRustOmrWorkerClient(
  options: RustOmrWorkerClientOptions
): RustOmrWorkerClient {
  const workerTarget = options.workerUrl ?? new URL('./rustOmrWorker.ts', import.meta.url);
  const initData: RustOmrWorkerInitData = {
    wasmModuleUrl: options.wasmModuleUrl,
  };

  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, PendingCall>();
  let terminated = false;

  const rejectAll = (err: Error) => {
    for (const entry of pending.values()) {
      entry.reject(err);
    }
    pending.clear();
  };

  const ensureWorker = (): Worker => {
    if (terminated) {
      throw new Error('Rust OMR worker client has been terminated.');
    }
    if (worker) {
      return worker;
    }
    const created = new Worker(workerTarget, { workerData: initData });
    created.on('message', (msg: RustOmrWorkerResponse) => {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error));
      }
    });
    created.on('error', (err) => {
      const normalized = err instanceof Error ? err : new Error(String(err));
      worker = null;
      rejectAll(normalized);
    });
    created.on('exit', (code) => {
      worker = null;
      if (pending.size > 0) {
        rejectAll(new Error(`Rust OMR worker exited unexpectedly with code ${code}.`));
      }
    });
    worker = created;
    return created;
  };

  const call = <T>(method: RustOmrWorkerRequest['method'], args: unknown[]): Promise<T> => {
    const activeWorker = ensureWorker();
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
      activeWorker.postMessage({ id, method, args } as RustOmrWorkerRequest);
    });
  };

  return {
    initSessionFromImage(bytes, mimeType, filename, opts) {
      return call<RustOmrPreprocessMeta>('initSessionFromImage', [bytes, mimeType, filename, opts]);
    },
    getSessionInfo(sessionId) {
      return call<RustOmrSessionInfo>('getSessionInfo', [sessionId]);
    },
    getSessionBin(sessionId) {
      return call<Uint8Array>('getSessionBin', [sessionId]);
    },
    hasSession(sessionId) {
      return call<boolean>('hasSession', [sessionId]);
    },
    evictSession(sessionId) {
      return call<boolean>('evictSession', [sessionId]);
    },
    async clearSessions() {
      await call<null>('clearSessions', []);
    },
    getSessionCount() {
      return call<number>('getSessionCount', []);
    },
    runGuidedGeometryStep(sessionId, targetStep, payload) {
      return call<RustOmrGeometryStepResult>('runGuidedGeometryStep', [
        sessionId,
        targetStep,
        payload,
      ]);
    },
    detectArcs(sessionId, systems, barlines, noteheads, beams, opts) {
      return call<GuidedArc[]>('detectArcs', [
        sessionId,
        systems,
        barlines,
        noteheads,
        beams,
        opts,
      ]);
    },
    detectLocalAccidentals(sessionId, systems, barlines, noteheads, opts) {
      return call<GuidedNotehead[]>('detectLocalAccidentals', [
        sessionId,
        systems,
        barlines,
        noteheads,
        opts,
      ]);
    },
    detectLyricBands(sessionId, systems, opts) {
      return call<Record<string, LyricSearchBand>>('detectLyricBands', [
        sessionId,
        systems,
        opts,
      ]);
    },
    runClassicalOfflineOmr(bytes, mimeType, opts) {
      return call<RustOmrClassicalResult>('runClassicalOfflineOmr', [bytes, mimeType, opts]);
    },
    async terminate() {
      terminated = true;
      const active = worker;
      worker = null;
      rejectAll(new Error('Rust OMR worker client was terminated.'));
      if (!active) return 0;
      return active.terminate();
    },
  };
}
