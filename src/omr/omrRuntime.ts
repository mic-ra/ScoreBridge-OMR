import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runClassicalOfflineOmr as runLegacyClassicalOfflineOmr } from './classicalOmr.ts';
import {
  getOrCreateGuidedCachedSession as getOrCreateLegacyGuidedCachedSession,
  initGuidedOmrSession as initLegacyGuidedOmrSession,
  runGuidedStepDetection as runLegacyGuidedStepDetection,
} from './guidedClassicalOmr.ts';
import { detectLyricBandsAndRowsForSystems as detectLegacyLyricBandsAndRowsForSystems } from './lyricOcr.ts';
import {
  createRustOmrWorkerClient,
  type RustOmrWorkerClient,
} from './rustOmrWorkerClient.ts';
import type {
  RustOmrClassicalOptions,
  RustOmrLyricBandsOptions,
} from './rustOmrAdapter.ts';
import {
  buildMusicXml,
  deriveDefaultTitleFromFilename,
} from '../utils/musicXmlBuilder.ts';
import type {
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedBeamSpan,
  GuidedClefItem,
  GuidedKeySignatureBox,
  GuidedLedgerLine,
  GuidedNotehead,
  GuidedOmrSessionState,
  GuidedRest,
  GuidedStaffSystem,
  GuidedStepId,
  GuidedTimeSignature,
  LyricSearchBand,
  OmrScoreResult,
} from '../types/omr.ts';

const MAX_IMAGE_BUFFER_BYTES = 25 * 1024 * 1024;

export type OmrBackendKind = 'rust-wasm-worker' | 'legacy-ts';

export interface OmrCachedRasterSession {
  sessionId: string;
  width: number;
  height: number;
  bin: Uint8Array;
}

export interface OmrRuntimeHandle {
  readonly backend: OmrBackendKind;
  initGuidedSession(
    buffer: Buffer,
    mimeType: string,
    filename: string,
    options?: { skipPreviewDataUrl?: boolean }
  ): Promise<GuidedOmrSessionState>;
  getOrCreateCachedSession(params: {
    sessionId?: string;
    fileBase64?: string;
    mimeType?: string;
    filename?: string;
  }): Promise<OmrCachedRasterSession>;
  runGuidedStep(params: {
    sessionId?: string;
    fileBase64?: string;
    mimeType?: string;
    filename?: string;
    targetStep: GuidedStepId;
    systems: GuidedStaffSystem[];
    barlines: GuidedBarline[];
    noteheads: GuidedNotehead[];
    beams?: GuidedBeam[];
    rests?: GuidedRest[];
    arcs?: GuidedArc[];
    clefs: GuidedClefItem[];
    keyFifths: number;
    keyBoxes: GuidedKeySignatureBox[];
    timeSignature?: GuidedTimeSignature;
    timeSignatures?: GuidedTimeSignature[];
    ledgerLines?: GuidedLedgerLine[];
    beamSpans?: GuidedBeamSpan[];
  }): Promise<Partial<GuidedOmrSessionState> & { sessionId: string }>;
  detectLyricBands(
    cached: OmrCachedRasterSession,
    systems: GuidedStaffSystem[],
    options: RustOmrLyricBandsOptions
  ): Promise<Record<string, LyricSearchBand>>;
  runClassicalOfflineOmr(
    buffer: Buffer,
    mimeType: string,
    options: RustOmrClassicalOptions
  ): Promise<OmrScoreResult>;
  shutdown(): Promise<void>;
}

function findFirstExistingFile(candidates: string[]): string | null {
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore unreadable candidates
    }
  }
  return null;
}

function toOwnedUint8Array(buffer: Buffer): Uint8Array {
  return new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
}

function decodeFallbackBase64(fileBase64?: string, mimeType?: string): { buffer: Buffer; mimeType: string } {
  if (!fileBase64 || !mimeType) {
    throw new Error('Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.');
  }
  const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
  const decodedBuf = Buffer.from(cleanBase64, 'base64');
  if (decodedBuf.length === 0 || decodedBuf.length > MAX_IMAGE_BUFFER_BYTES) {
    throw new Error('Bilddatei ist leer oder überschreitet das Limit von 25 MB.');
  }
  return { buffer: decodedBuf, mimeType };
}

function resolveWasmAndWorkerPaths(appDir: string, moduleDir: string): {
  wasmEntry: string | null;
  workerUrl: URL | string;
} {
  const wasmCandidates = [
    process.env.SCOREBRIDGE_OMR_WASM_PATH?.trim() || '',
    path.join(appDir, 'pkg-omr-wasm', 'omr_wasm.js'),
    path.join(moduleDir, 'pkg-omr-wasm', 'omr_wasm.js'),
    path.resolve(moduleDir, '..', 'pkg-omr-wasm', 'omr_wasm.js'),
    path.join(process.cwd(), 'pkg-omr-wasm', 'omr_wasm.js'),
  ].filter(Boolean);

  const workerCandidates = [
    path.join(appDir, 'rustOmrWorker.mjs'),
    path.join(moduleDir, 'rustOmrWorker.mjs'),
    path.join(appDir, 'dist-desktop', 'rustOmrWorker.mjs'),
  ];

  const wasmEntry = findFirstExistingFile(wasmCandidates);
  const bundledWorker = findFirstExistingFile(workerCandidates);

  return {
    wasmEntry,
    workerUrl: bundledWorker
      ? pathToFileURL(bundledWorker)
      : new URL('./rustOmrWorker.ts', import.meta.url),
  };
}

/**
 * Creates the server-side OMR compute runtime.
 * Prefers the compiled Rust/WASM engine running inside a dedicated Node Worker Thread
 * whenever `pkg-omr-wasm/omr_wasm.js` is present; otherwise falls back to the legacy
 * TypeScript CV modules (so environments without a Rust toolchain continue to run).
 */
export function createOmrRuntime(params: { appDir: string; moduleDir: string }): OmrRuntimeHandle {
  const { wasmEntry, workerUrl } = resolveWasmAndWorkerPaths(params.appDir, params.moduleDir);

  if (!wasmEntry) {
    return {
      backend: 'legacy-ts',

      async initGuidedSession(buffer, mimeType, filename, options) {
        return initLegacyGuidedOmrSession(buffer, mimeType, filename, options);
      },

      async getOrCreateCachedSession(p) {
        const cached = getOrCreateLegacyGuidedCachedSession(p);
        return {
          sessionId: cached.sessionId,
          width: cached.width,
          height: cached.height,
          bin: cached.bin,
        };
      },

      async runGuidedStep(p) {
        return runLegacyGuidedStepDetection(p);
      },

      async detectLyricBands(cached, systems, options) {
        return detectLegacyLyricBandsAndRowsForSystems(
          cached.bin,
          cached.width,
          cached.height,
          systems,
          options
        );
      },

      async runClassicalOfflineOmr(buffer, mimeType, options) {
        return runLegacyClassicalOfflineOmr(buffer, mimeType, options);
      },

      async shutdown() {
        // Nothing to tear down for in-process legacy TS runtime
      },
    };
  }

  const worker: RustOmrWorkerClient = createRustOmrWorkerClient({
    wasmModuleUrl: pathToFileURL(wasmEntry).href,
    workerUrl,
  });

  const ensureWorkerSession = async (p: {
    sessionId?: string;
    fileBase64?: string;
    mimeType?: string;
    filename?: string;
  }): Promise<string> => {
    if (p.sessionId && (await worker.hasSession(p.sessionId))) {
      return p.sessionId;
    }
    const fallback = decodeFallbackBase64(p.fileBase64, p.mimeType);
    const meta = await worker.initSessionFromImage(
      toOwnedUint8Array(fallback.buffer),
      fallback.mimeType,
      p.filename || 'Notenblatt',
      { includePngDataUrl: false }
    );
    return meta.sessionId;
  };

  return {
    backend: 'rust-wasm-worker',

    async initGuidedSession(buffer, mimeType, filename, options) {
      const meta = await worker.initSessionFromImage(
        toOwnedUint8Array(buffer),
        mimeType,
        filename,
        { includePngDataUrl: !options?.skipPreviewDataUrl }
      );
      const step1 = await worker.runGuidedGeometryStep(meta.sessionId, 1, {});
      return {
        sessionId: meta.sessionId,
        filename: meta.filename,
        imageWidth: meta.imageWidth,
        imageHeight: meta.imageHeight,
        normalizedPngDataUrl: meta.normalizedPngDataUrl,
        preprocessingInfo: meta.preprocessingInfo,
        systems: step1.systems ?? [],
        barlines: [],
        noteheads: [],
        beams: [],
        rests: [],
        arcs: [],
        clefs: [],
        keyFifths: 0,
        keyBoxes: [],
        timeSignature: {
          beats: 4,
          beatType: 4,
          x: 60,
          yTop: 40,
          yBottom: 100,
          detectedBy: 'rhythm-fallback',
        },
        timeSignatures: [],
      };
    },

    async getOrCreateCachedSession(p) {
      const sessionId = await ensureWorkerSession(p);
      const [info, bin] = await Promise.all([
        worker.getSessionInfo(sessionId),
        worker.getSessionBin(sessionId),
      ]);
      return {
        sessionId: info.sessionId,
        width: info.width,
        height: info.height,
        bin,
      };
    },

    async runGuidedStep(p) {
      const sessionId = await ensureWorkerSession(p);
      return worker.runGuidedGeometryStep(sessionId, p.targetStep, {
        systems: p.systems,
        barlines: p.barlines,
        noteheads: p.noteheads,
        beams: p.beams,
        rests: p.rests,
        arcs: p.arcs,
        clefs: p.clefs,
        keyFifths: p.keyFifths,
        keyBoxes: p.keyBoxes,
        timeSignature: p.timeSignature,
        timeSignatures: p.timeSignatures,
        ledgerLines: p.ledgerLines,
        beamSpans: p.beamSpans,
      });
    },

    async detectLyricBands(cached, systems, options) {
      return worker.detectLyricBands(cached.sessionId, systems, options);
    },

    async runClassicalOfflineOmr(buffer, mimeType, options) {
      const rustRes = await worker.runClassicalOfflineOmr(
        toOwnedUint8Array(buffer),
        mimeType,
        options
      );
      const cleanTitle = deriveDefaultTitleFromFilename(options.filename);
      const scoreData = {
        title: cleanTitle,
        subtitle: '',
        composer: '',
        lyricist: '',
        arranger: '',
        copyright: '',
        tempoBpm: 112,
        keyFifths: rustRes.keyFifths,
        timeBeats: rustRes.timeBeats,
        timeBeatType: rustRes.timeBeatType,
        clef: rustRes.clef,
        measures: rustRes.measures,
      };
      const musicXml = buildMusicXml(scoreData);
      return {
        ...scoreData,
        musicXml,
        sourceFilename: options.filename,
        diagnostics: rustRes.diagnostics,
      };
    },

    async shutdown() {
      await worker.terminate();
    },
  };
}
