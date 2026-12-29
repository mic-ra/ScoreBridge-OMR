import type {
  ChordSearchBand,
  ClefType,
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedBeamSpan,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedLedgerLine,
  GuidedNotehead,
  GuidedRest,
  GuidedStaffSystem,
  GuidedTimeSignature,
  LyricSearchBand,
  NoteType,
  Pitch,
} from '../types/omr.ts';

export const MAX_RUST_CACHED_SESSIONS = 8;

export interface RustOmrPreprocessMeta {
  sessionId: string;
  filename: string;
  imageWidth: number;
  imageHeight: number;
  otsuThreshold: number;
  usedAdaptive: boolean;
  skewAngleDeg: number;
  preprocessingInfo: string;
  normalizedPngDataUrl: string;
}

export interface RustOmrSessionInfo {
  sessionId: string;
  filename: string;
  width: number;
  height: number;
  otsuThreshold: number;
  usedAdaptive: boolean;
  skewAngleDeg: number;
  preprocessingInfo: string;
}

export interface RustOmrKeySignatureResult {
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
}

export interface RustOmrTimeSignatureResult {
  timeSignature: GuidedTimeSignature;
  timeSignatures: GuidedTimeSignature[];
}

export interface RustOmrNoteheadsResult {
  noteheads: GuidedNotehead[];
  ledgerLines: GuidedLedgerLine[];
  beamSpans: GuidedBeamSpan[];
}

export interface RustOmrStemsBeamsResult {
  noteheads: GuidedNotehead[];
  beams: GuidedBeam[];
  beamSpans: GuidedBeamSpan[];
}

export interface RustOmrDotsResult {
  noteheads: GuidedNotehead[];
  rests: GuidedRest[];
}

export interface RustOmrGeometryStepPayload {
  systems?: GuidedStaffSystem[];
  barlines?: GuidedBarline[];
  noteheads?: GuidedNotehead[];
  rests?: GuidedRest[];
  beams?: GuidedBeam[];
  arcs?: GuidedArc[];
  clefs?: GuidedClefItem[];
  keyFifths?: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  ledgerLines?: GuidedLedgerLine[];
  beamSpans?: GuidedBeamSpan[];
}

export interface RustOmrGeometryStepResult {
  sessionId: string;
  systems?: GuidedStaffSystem[];
  barlines?: GuidedBarline[];
  clefs?: GuidedClefItem[];
  keyFifths?: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  noteheads?: GuidedNotehead[];
  ledgerLines?: GuidedLedgerLine[];
  beamSpans?: GuidedBeamSpan[];
  beams?: GuidedBeam[];
  rests?: GuidedRest[];
  arcs?: GuidedArc[];
}

export interface RustOmrArcsOptions {
  existingBeamSpans?: GuidedBeamSpan[];
}

export interface RustOmrLocalAccidentalsOptions {
  clefs?: GuidedClefItem[];
  keyFifths?: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
}

export interface RustOmrLyricBandsOptions {
  clefs?: GuidedClefItem[];
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  barlines?: GuidedBarline[];
  noteheads?: GuidedNotehead[];
  beams?: GuidedBeam[];
  rests?: GuidedRest[];
  arcs?: GuidedArc[];
  harmonies?: GuidedHarmonyItem[];
  chordSearchBands?: Record<string, ChordSearchBand>;
  searchBands?: Record<string, LyricSearchBand>;
}

export type RustOmrClassicalClefHint = 'auto' | 'treble' | 'bass' | 'alto';

export interface RustOmrClassicalOptions {
  filename?: string;
  clefHint?: RustOmrClassicalClefHint;
  autoQuantize?: boolean;
  includeDynamics?: boolean;
}

export interface RustOmrClassicalNote {
  id: string;
  isRest: boolean;
  pitch?: Pitch;
  chordPitches?: Pitch[];
  type: NoteType;
  dots?: number;
  durationBeats: number;
}

export interface RustOmrClassicalMeasure {
  number: number;
  notes: RustOmrClassicalNote[];
  confidence: number;
  isPickup?: boolean;
  implicit?: boolean;
  noteHint?: string;
}

export interface RustOmrClassicalResult {
  keyFifths: number;
  timeBeats: number;
  timeBeatType: number;
  clef: ClefType;
  measures: RustOmrClassicalMeasure[];
  diagnostics: string[];
  width: number;
  height: number;
  otsuThreshold: number;
  usedAdaptive: boolean;
  skewAngleDeg: number;
  systemCount: number;
  avgGap: number;
  totalDetectedNotes: number;
}

export interface RustOmrWasmExports {
  max_cached_sessions?: () => number;
  session_count: () => number;
  has_session: (sessionId: string) => boolean;
  evict_session: (sessionId: string) => boolean;
  clear_sessions: () => void;
  init_session_from_image: (
    bytes: Uint8Array,
    mimeType: string,
    filename: string,
    includePngDataUrl: boolean
  ) => RustOmrPreprocessMeta;
  get_session_info: (sessionId: string) => RustOmrSessionInfo;
  get_session_bin: (sessionId: string) => Uint8Array;
  detect_staves: (sessionId: string) => GuidedStaffSystem[];
  detect_barlines: (sessionId: string, systems: GuidedStaffSystem[]) => GuidedBarline[];
  detect_clefs: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[]
  ) => GuidedClefItem[];
  detect_key_signatures: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    clefs: GuidedClefItem[]
  ) => RustOmrKeySignatureResult;
  detect_time_signatures: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    rests: GuidedRest[],
    keyBoxes: GuidedKeySignatureBox[],
    clefs: GuidedClefItem[]
  ) => RustOmrTimeSignatureResult;
  detect_noteheads?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    clefs: GuidedClefItem[],
    keyFifths: number,
    keyBoxes: GuidedKeySignatureBox[],
    timeSignature?: GuidedTimeSignature,
    timeSignatures?: GuidedTimeSignature[],
    existingLedgerLines?: GuidedLedgerLine[],
    existingBeamSpans?: GuidedBeamSpan[]
  ) => RustOmrNoteheadsResult;
  detect_stems_and_beams?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    noteheads: GuidedNotehead[],
    barlines: GuidedBarline[],
    clefs: GuidedClefItem[],
    keyBoxes: GuidedKeySignatureBox[],
    timeSignature?: GuidedTimeSignature,
    timeSignatures?: GuidedTimeSignature[]
  ) => RustOmrStemsBeamsResult;
  detect_dots?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    noteheads: GuidedNotehead[],
    barlines: GuidedBarline[],
    beams: GuidedBeam[],
    rests: GuidedRest[]
  ) => RustOmrDotsResult;
  detect_rests?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    clefs: GuidedClefItem[],
    keyBoxes: GuidedKeySignatureBox[],
    timeSignature?: GuidedTimeSignature,
    timeSignatures?: GuidedTimeSignature[]
  ) => GuidedRest[];
  detect_arcs?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    beams: GuidedBeam[],
    existingBeamSpans?: GuidedBeamSpan[]
  ) => GuidedArc[];
  detect_local_accidentals?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    clefs: GuidedClefItem[],
    keyFifths: number,
    keyBoxes: GuidedKeySignatureBox[],
    timeSignature?: GuidedTimeSignature,
    timeSignatures?: GuidedTimeSignature[]
  ) => GuidedNotehead[];
  detect_lyric_bands?: (
    sessionId: string,
    systems: GuidedStaffSystem[],
    options?: RustOmrLyricBandsOptions
  ) => Record<string, LyricSearchBand>;
  run_classical_offline_omr?: (
    bytes: Uint8Array,
    mimeType: string,
    options?: RustOmrClassicalOptions
  ) => RustOmrClassicalResult;
  recompute_noteheads?: (
    noteheads: GuidedNotehead[],
    systems: GuidedStaffSystem[],
    clefs: GuidedClefItem[],
    keyFifths: number,
    keyBoxes: GuidedKeySignatureBox[]
  ) => GuidedNotehead[];
  run_guided_geometry_step?: (
    sessionId: string,
    targetStep: number,
    payload: RustOmrGeometryStepPayload
  ) => RustOmrGeometryStepResult;
}

export interface RustOmrPreprocessOptions {
  /**
   * When false, Rust omits Base64 PNG encoding and returns `""` for `normalizedPngDataUrl`,
   * keeping only binary raster (`bin`, `width`, `height`) inside the WASM LRU cache.
   */
  includePngDataUrl?: boolean;
}

export interface RustOmrTimeSignatureOptions {
  noteheads?: GuidedNotehead[];
  rests?: GuidedRest[];
  keyBoxes?: GuidedKeySignatureBox[];
  clefs?: GuidedClefItem[];
}

export interface RustOmrNoteheadsOptions {
  clefs?: GuidedClefItem[];
  keyFifths?: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  existingLedgerLines?: GuidedLedgerLine[];
  existingBeamSpans?: GuidedBeamSpan[];
}

export interface RustOmrStemsBeamsOptions {
  barlines?: GuidedBarline[];
  clefs?: GuidedClefItem[];
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
}

export interface RustOmrDotsOptions {
  barlines?: GuidedBarline[];
  beams?: GuidedBeam[];
  rests?: GuidedRest[];
}

export interface RustOmrRestsOptions {
  clefs?: GuidedClefItem[];
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
}

export interface RustOmrAdapter {
  readonly backend: 'rust-wasm';
  readonly maxCachedSessions: number;
  initSessionFromImage(
    bytes: Uint8Array,
    mimeType: string,
    filename: string,
    options?: RustOmrPreprocessOptions
  ): RustOmrPreprocessMeta;
  getSessionInfo(sessionId: string): RustOmrSessionInfo;
  getSessionBin(sessionId: string): Uint8Array;
  hasSession(sessionId: string): boolean;
  evictSession(sessionId: string): boolean;
  clearSessions(): void;
  getSessionCount(): number;
  detectStaves(sessionId: string): GuidedStaffSystem[];
  detectBarlines(sessionId: string, systems: GuidedStaffSystem[]): GuidedBarline[];
  detectClefs(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[]
  ): GuidedClefItem[];
  detectKeySignatures(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    clefs?: GuidedClefItem[]
  ): RustOmrKeySignatureResult;
  detectTimeSignatures(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    options?: RustOmrTimeSignatureOptions
  ): RustOmrTimeSignatureResult;
  detectNoteheads(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    options?: RustOmrNoteheadsOptions
  ): RustOmrNoteheadsResult;
  detectStemsAndBeams(
    sessionId: string,
    systems: GuidedStaffSystem[],
    noteheads: GuidedNotehead[],
    options?: RustOmrStemsBeamsOptions
  ): RustOmrStemsBeamsResult;
  detectDots(
    sessionId: string,
    systems: GuidedStaffSystem[],
    noteheads: GuidedNotehead[],
    options?: RustOmrDotsOptions
  ): RustOmrDotsResult;
  detectRests(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    options?: RustOmrRestsOptions
  ): GuidedRest[];
  detectArcs(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    beams: GuidedBeam[],
    options?: RustOmrArcsOptions
  ): GuidedArc[];
  detectLocalAccidentals(
    sessionId: string,
    systems: GuidedStaffSystem[],
    barlines: GuidedBarline[],
    noteheads: GuidedNotehead[],
    options?: RustOmrLocalAccidentalsOptions
  ): GuidedNotehead[];
  detectLyricBands(
    sessionId: string,
    systems: GuidedStaffSystem[],
    options?: RustOmrLyricBandsOptions
  ): Record<string, LyricSearchBand>;
  runClassicalOfflineOmr(
    bytes: Uint8Array,
    mimeType: string,
    options?: RustOmrClassicalOptions
  ): RustOmrClassicalResult;
  recomputeNoteheads(
    noteheads: GuidedNotehead[],
    systems: GuidedStaffSystem[],
    clefs: GuidedClefItem[],
    keyFifths: number,
    keyBoxes?: GuidedKeySignatureBox[]
  ): GuidedNotehead[];
  runGuidedGeometryStep(
    sessionId: string,
    targetStep: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12,
    payload?: RustOmrGeometryStepPayload
  ): RustOmrGeometryStepResult;
}

export function createRustOmrAdapter(wasmExports: RustOmrWasmExports): RustOmrAdapter {
  if (
    !wasmExports ||
    typeof wasmExports.init_session_from_image !== 'function' ||
    typeof wasmExports.get_session_bin !== 'function' ||
    typeof wasmExports.get_session_info !== 'function' ||
    typeof wasmExports.detect_staves !== 'function' ||
    typeof wasmExports.detect_barlines !== 'function' ||
    typeof wasmExports.detect_clefs !== 'function' ||
    typeof wasmExports.detect_key_signatures !== 'function' ||
    typeof wasmExports.detect_time_signatures !== 'function'
  ) {
    throw new Error('Invalid omr-wasm exports object.');
  }

  const maxCachedSessions =
    typeof wasmExports.max_cached_sessions === 'function'
      ? wasmExports.max_cached_sessions()
      : MAX_RUST_CACHED_SESSIONS;

  return {
    backend: 'rust-wasm',
    maxCachedSessions,

    initSessionFromImage(bytes, mimeType, filename, options) {
      const includePngDataUrl = options?.includePngDataUrl ?? false;
      return wasmExports.init_session_from_image(
        bytes,
        mimeType,
        filename,
        includePngDataUrl
      );
    },

    getSessionInfo(sessionId) {
      return wasmExports.get_session_info(sessionId);
    },

    getSessionBin(sessionId) {
      return wasmExports.get_session_bin(sessionId);
    },

    hasSession(sessionId) {
      return wasmExports.has_session(sessionId);
    },

    evictSession(sessionId) {
      return wasmExports.evict_session(sessionId);
    },

    clearSessions() {
      wasmExports.clear_sessions();
    },

    getSessionCount() {
      return wasmExports.session_count();
    },

    detectStaves(sessionId) {
      return wasmExports.detect_staves(sessionId);
    },

    detectBarlines(sessionId, systems) {
      return wasmExports.detect_barlines(sessionId, systems);
    },

    detectClefs(sessionId, systems, barlines) {
      return wasmExports.detect_clefs(sessionId, systems, barlines);
    },

    detectKeySignatures(sessionId, systems, barlines, clefs = []) {
      return wasmExports.detect_key_signatures(sessionId, systems, barlines, clefs);
    },

    detectTimeSignatures(sessionId, systems, barlines, options) {
      return wasmExports.detect_time_signatures(
        sessionId,
        systems,
        barlines,
        options?.noteheads ?? [],
        options?.rests ?? [],
        options?.keyBoxes ?? [],
        options?.clefs ?? []
      );
    },

    detectNoteheads(sessionId, systems, barlines, options) {
      if (typeof wasmExports.detect_noteheads !== 'function') {
        throw new Error('omr-wasm export detect_noteheads is not available.');
      }
      return wasmExports.detect_noteheads(
        sessionId,
        systems,
        barlines,
        options?.clefs ?? [],
        options?.keyFifths ?? 0,
        options?.keyBoxes ?? [],
        options?.timeSignature,
        options?.timeSignatures,
        options?.existingLedgerLines,
        options?.existingBeamSpans
      );
    },

    detectStemsAndBeams(sessionId, systems, noteheads, options) {
      if (typeof wasmExports.detect_stems_and_beams !== 'function') {
        throw new Error('omr-wasm export detect_stems_and_beams is not available.');
      }
      return wasmExports.detect_stems_and_beams(
        sessionId,
        systems,
        noteheads,
        options?.barlines ?? [],
        options?.clefs ?? [],
        options?.keyBoxes ?? [],
        options?.timeSignature,
        options?.timeSignatures
      );
    },

    detectDots(sessionId, systems, noteheads, options) {
      if (typeof wasmExports.detect_dots !== 'function') {
        throw new Error('omr-wasm export detect_dots is not available.');
      }
      return wasmExports.detect_dots(
        sessionId,
        systems,
        noteheads,
        options?.barlines ?? [],
        options?.beams ?? [],
        options?.rests ?? []
      );
    },

    detectRests(sessionId, systems, barlines, noteheads, options) {
      if (typeof wasmExports.detect_rests !== 'function') {
        throw new Error('omr-wasm export detect_rests is not available.');
      }
      return wasmExports.detect_rests(
        sessionId,
        systems,
        barlines,
        noteheads,
        options?.clefs ?? [],
        options?.keyBoxes ?? [],
        options?.timeSignature,
        options?.timeSignatures
      );
    },

    detectArcs(sessionId, systems, barlines, noteheads, beams, options) {
      if (typeof wasmExports.detect_arcs !== 'function') {
        throw new Error('omr-wasm export detect_arcs is not available.');
      }
      return wasmExports.detect_arcs(
        sessionId,
        systems,
        barlines,
        noteheads,
        beams,
        options?.existingBeamSpans
      );
    },

    detectLocalAccidentals(sessionId, systems, barlines, noteheads, options) {
      if (typeof wasmExports.detect_local_accidentals !== 'function') {
        throw new Error('omr-wasm export detect_local_accidentals is not available.');
      }
      return wasmExports.detect_local_accidentals(
        sessionId,
        systems,
        barlines,
        noteheads,
        options?.clefs ?? [],
        options?.keyFifths ?? 0,
        options?.keyBoxes ?? [],
        options?.timeSignature,
        options?.timeSignatures
      );
    },

    detectLyricBands(sessionId, systems, options) {
      if (typeof wasmExports.detect_lyric_bands !== 'function') {
        throw new Error('omr-wasm export detect_lyric_bands is not available.');
      }
      return wasmExports.detect_lyric_bands(sessionId, systems, options ?? {});
    },

    runClassicalOfflineOmr(bytes, mimeType, options) {
      if (typeof wasmExports.run_classical_offline_omr !== 'function') {
        throw new Error('omr-wasm export run_classical_offline_omr is not available.');
      }
      return wasmExports.run_classical_offline_omr(bytes, mimeType, options ?? {});
    },

    recomputeNoteheads(noteheads, systems, clefs, keyFifths, keyBoxes = []) {
      if (typeof wasmExports.recompute_noteheads !== 'function') {
        throw new Error('omr-wasm export recompute_noteheads is not available.');
      }
      return wasmExports.recompute_noteheads(noteheads, systems, clefs, keyFifths, keyBoxes);
    },

    runGuidedGeometryStep(sessionId, targetStep, payload = {}) {
      if (typeof wasmExports.run_guided_geometry_step === 'function') {
        return wasmExports.run_guided_geometry_step(sessionId, targetStep, payload);
      }
      switch (targetStep) {
        case 1:
          return {
            sessionId,
            systems: wasmExports.detect_staves(sessionId),
          };
        case 2:
          return {
            sessionId,
            barlines: wasmExports.detect_barlines(sessionId, payload.systems ?? []),
          };
        case 3:
          return {
            sessionId,
            clefs: wasmExports.detect_clefs(
              sessionId,
              payload.systems ?? [],
              payload.barlines ?? []
            ),
          };
        case 4: {
          const res = wasmExports.detect_key_signatures(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.clefs ?? []
          );
          return {
            sessionId,
            keyFifths: res.keyFifths,
            keyBoxes: res.keyBoxes,
          };
        }
        case 5: {
          const res = wasmExports.detect_time_signatures(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.noteheads ?? [],
            payload.rests ?? [],
            payload.keyBoxes ?? [],
            payload.clefs ?? []
          );
          return {
            sessionId,
            timeSignature: res.timeSignature,
            timeSignatures: res.timeSignatures,
          };
        }
        case 6: {
          if (typeof wasmExports.detect_noteheads !== 'function') {
            throw new Error('omr-wasm export detect_noteheads is not available.');
          }
          const res = wasmExports.detect_noteheads(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.clefs ?? [],
            payload.keyFifths ?? 0,
            payload.keyBoxes ?? [],
            payload.timeSignature,
            payload.timeSignatures,
            payload.ledgerLines,
            payload.beamSpans
          );
          return {
            sessionId,
            noteheads: res.noteheads,
            ledgerLines: res.ledgerLines,
            beamSpans: res.beamSpans,
          };
        }
        case 7: {
          if (typeof wasmExports.detect_stems_and_beams !== 'function') {
            throw new Error('omr-wasm export detect_stems_and_beams is not available.');
          }
          const res = wasmExports.detect_stems_and_beams(
            sessionId,
            payload.systems ?? [],
            payload.noteheads ?? [],
            payload.barlines ?? [],
            payload.clefs ?? [],
            payload.keyBoxes ?? [],
            payload.timeSignature,
            payload.timeSignatures
          );
          return {
            sessionId,
            noteheads: res.noteheads,
            beams: res.beams,
            beamSpans: res.beamSpans,
          };
        }
        case 8: {
          if (typeof wasmExports.detect_dots !== 'function') {
            throw new Error('omr-wasm export detect_dots is not available.');
          }
          const res = wasmExports.detect_dots(
            sessionId,
            payload.systems ?? [],
            payload.noteheads ?? [],
            payload.barlines ?? [],
            payload.beams ?? [],
            []
          );
          return {
            sessionId,
            noteheads: res.noteheads,
          };
        }
        case 9: {
          if (
            typeof wasmExports.detect_rests !== 'function' ||
            typeof wasmExports.detect_dots !== 'function'
          ) {
            throw new Error('omr-wasm exports detect_rests/detect_dots are not available.');
          }
          const detectedRests = wasmExports.detect_rests(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.noteheads ?? [],
            payload.clefs ?? [],
            payload.keyBoxes ?? [],
            payload.timeSignature,
            payload.timeSignatures
          );
          const restDotRes = wasmExports.detect_dots(
            sessionId,
            payload.systems ?? [],
            payload.noteheads ?? [],
            payload.barlines ?? [],
            payload.beams ?? [],
            detectedRests
          );
          return {
            sessionId,
            rests: restDotRes.rests,
          };
        }
        case 10: {
          if (typeof wasmExports.detect_arcs !== 'function') {
            throw new Error('omr-wasm export detect_arcs is not available.');
          }
          const arcs = wasmExports.detect_arcs(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.noteheads ?? [],
            payload.beams ?? [],
            payload.beamSpans
          );
          return {
            sessionId,
            arcs,
          };
        }
        case 11: {
          if (typeof wasmExports.detect_local_accidentals !== 'function') {
            throw new Error('omr-wasm export detect_local_accidentals is not available.');
          }
          const noteheads = wasmExports.detect_local_accidentals(
            sessionId,
            payload.systems ?? [],
            payload.barlines ?? [],
            payload.noteheads ?? [],
            payload.clefs ?? [],
            payload.keyFifths ?? 0,
            payload.keyBoxes ?? [],
            payload.timeSignature,
            payload.timeSignatures
          );
          return {
            sessionId,
            noteheads,
          };
        }
        case 12:
          return {
            sessionId,
          };
      }
    },
  };
}

export async function loadRustOmrAdapter(
  wasmModuleUrl: string
): Promise<RustOmrAdapter> {
  const exports = (await import(/* @vite-ignore */ wasmModuleUrl)) as RustOmrWasmExports & {
    default?: () => Promise<unknown>;
  };
  if (typeof exports.default === 'function') {
    await exports.default();
  }
  return createRustOmrAdapter(exports);
}
