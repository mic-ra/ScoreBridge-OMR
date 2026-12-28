import { parentPort, workerData } from 'node:worker_threads';
import {
  loadRustOmrAdapter,
  type RustOmrAdapter,
  type RustOmrArcsOptions,
  type RustOmrClassicalOptions,
  type RustOmrGeometryStepPayload,
  type RustOmrLocalAccidentalsOptions,
  type RustOmrLyricBandsOptions,
  type RustOmrPreprocessOptions,
} from './rustOmrAdapter.ts';
import type {
  GuidedBarline,
  GuidedBeam,
  GuidedNotehead,
  GuidedStaffSystem,
} from '../types/omr.ts';

export interface RustOmrWorkerInitData {
  wasmModuleUrl: string;
}

export type RustOmrWorkerRequest =
  | {
      id: number;
      method: 'initSessionFromImage';
      args: [Uint8Array, string, string, RustOmrPreprocessOptions?];
    }
  | { id: number; method: 'getSessionInfo'; args: [string] }
  | { id: number; method: 'getSessionBin'; args: [string] }
  | { id: number; method: 'hasSession'; args: [string] }
  | { id: number; method: 'evictSession'; args: [string] }
  | { id: number; method: 'clearSessions'; args: [] }
  | { id: number; method: 'getSessionCount'; args: [] }
  | {
      id: number;
      method: 'runGuidedGeometryStep';
      args: [string, 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12, RustOmrGeometryStepPayload?];
    }
  | {
      id: number;
      method: 'detectArcs';
      args: [
        string,
        GuidedStaffSystem[],
        GuidedBarline[],
        GuidedNotehead[],
        GuidedBeam[],
        RustOmrArcsOptions?,
      ];
    }
  | {
      id: number;
      method: 'detectLocalAccidentals';
      args: [
        string,
        GuidedStaffSystem[],
        GuidedBarline[],
        GuidedNotehead[],
        RustOmrLocalAccidentalsOptions?,
      ];
    }
  | {
      id: number;
      method: 'detectLyricBands';
      args: [string, GuidedStaffSystem[], RustOmrLyricBandsOptions?];
    }
  | {
      id: number;
      method: 'runClassicalOfflineOmr';
      args: [Uint8Array, string, RustOmrClassicalOptions?];
    };

export type RustOmrWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

if (!parentPort) {
  throw new Error('rustOmrWorker must run inside a Node.js Worker Thread.');
}

const initData = workerData as RustOmrWorkerInitData | undefined;
if (!initData?.wasmModuleUrl) {
  throw new Error('rustOmrWorker requires workerData.wasmModuleUrl.');
}
const wasmModuleUrl = initData.wasmModuleUrl;

let adapterPromise: Promise<RustOmrAdapter> | null = null;

function getAdapter(): Promise<RustOmrAdapter> {
  if (!adapterPromise) {
    adapterPromise = loadRustOmrAdapter(wasmModuleUrl);
  }
  return adapterPromise;
}

parentPort.on('message', (req: RustOmrWorkerRequest) => {
  void (async () => {
    try {
      const adapter = await getAdapter();
      let result: unknown;
      switch (req.method) {
        case 'initSessionFromImage':
          result = adapter.initSessionFromImage(...req.args);
          break;
        case 'getSessionInfo':
          result = adapter.getSessionInfo(...req.args);
          break;
        case 'getSessionBin':
          result = adapter.getSessionBin(...req.args);
          break;
        case 'hasSession':
          result = adapter.hasSession(...req.args);
          break;
        case 'evictSession':
          result = adapter.evictSession(...req.args);
          break;
        case 'clearSessions':
          adapter.clearSessions();
          result = null;
          break;
        case 'getSessionCount':
          result = adapter.getSessionCount();
          break;
        case 'runGuidedGeometryStep':
          result = adapter.runGuidedGeometryStep(...req.args);
          break;
        case 'detectArcs':
          result = adapter.detectArcs(...req.args);
          break;
        case 'detectLocalAccidentals':
          result = adapter.detectLocalAccidentals(...req.args);
          break;
        case 'detectLyricBands':
          result = adapter.detectLyricBands(...req.args);
          break;
        case 'runClassicalOfflineOmr':
          result = adapter.runClassicalOfflineOmr(...req.args);
          break;
        default: {
          const unknownMethod = (req as { method?: string }).method;
          throw new Error(`Unsupported rustOmrWorker method: ${String(unknownMethod)}`);
        }
      }
      const response: RustOmrWorkerResponse = { id: req.id, ok: true, result };
      if (
        req.method === 'getSessionBin' &&
        result instanceof Uint8Array &&
        result.buffer instanceof ArrayBuffer &&
        result.byteOffset === 0 &&
        result.byteLength === result.buffer.byteLength
      ) {
        parentPort!.postMessage(response, [result.buffer]);
      } else {
        parentPort!.postMessage(response);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const response: RustOmrWorkerResponse = { id: req.id, ok: false, error: message };
      parentPort!.postMessage(response);
    }
  })();
});
