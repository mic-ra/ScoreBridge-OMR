import { matchOcrInstrumentNameDetails } from '../data/instruments.ts';
import type {
  ChordNotationMode,
  ChordSearchBand,
  GuidedHarmonyItem,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedStaffSystem,
  LyricOcrLanguage,
  LyricRowBand,
  LyricSearchBand,
} from '../types/omr.ts';
import {
  detectChordNotationMode,
  formatChordSymbol,
  normalizeChordOcrText,
  parseChordSymbol,
} from '../utils/chordSymbolParser.ts';
import {
  formatLyricDisplayText,
  formatLyricRawText,
  getGrandStaffLowerSystemIds,
  getLyricNoteSlotsForSystem,
  resolveRowSyllabics,
  splitLyricTextIntoSyllables,
} from '../utils/lyricSyllableParser.ts';

type TauriInvoke = <T = unknown>(command: string, args?: Record<string, unknown>) => Promise<T>;

interface SessionRasterResponse {
  sessionId: string;
  width: number;
  height: number;
  binBase64: string;
}

interface ExtractInstrumentCropsResponse {
  sessionId: string;
  crops: Array<{
    systemId: string;
    pngBase64: string;
    width: number;
    height: number;
  }>;
}

interface BrowserOcrWorker {
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  recognize: (image: string | HTMLCanvasElement) => Promise<{
    data: {
      text: string;
      confidence?: number;
    };
  }>;
  terminate: () => Promise<unknown>;
}

const workerCache = new Map<LyricOcrLanguage, Promise<BrowserOcrWorker | null>>();

function getTauriTessdataBaseUrl(): string {
  const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  return isWindows ? 'http://tessdata.localhost' : 'tessdata://localhost';
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getSystemAvgGap(sys: GuidedStaffSystem): number {
  const lh = Math.max(16, sys.leftBottomY - sys.leftTopY);
  const rh = Math.max(16, sys.rightBottomY - sys.rightTopY);
  return Math.max(6, (lh + rh) / 8);
}

async function getBrowserOcrWorker(lang: LyricOcrLanguage): Promise<BrowserOcrWorker | null> {
  const safeLang: LyricOcrLanguage = lang === 'deu' || lang === 'eng' ? lang : 'deu+eng';
  const existing = workerCache.get(safeLang);
  if (existing) return existing;

  const initPromise = (async (): Promise<BrowserOcrWorker | null> => {
    try {
      const tesseract = await import('tesseract.js');
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const useLocalOriginAssets = Boolean(origin && /^(?:https?:|tauri:)/i.test(origin));
      const worker = (await tesseract.createWorker(safeLang, tesseract.OEM.LSTM_ONLY, {
        ...(useLocalOriginAssets
          ? {
              workerPath: `${origin}/tesseract/worker.min.js`,
              corePath: `${origin}/tesseract`,
              workerBlobURL: false,
            }
          : {}),
        langPath: getTauriTessdataBaseUrl(),
        gzip: true,
        cacheMethod: 'none',
        logger: () => undefined,
      })) as unknown as BrowserOcrWorker;
      return worker;
    } catch (err) {
      console.warn(`[tauri-ocr] Failed to initialize offline OCR worker (${safeLang}):`, err);
      workerCache.delete(safeLang);
      return null;
    }
  })();

  workerCache.set(safeLang, initPromise);
  return initPromise;
}

function renderBinaryCropToCanvas(
  bin: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  scale = 2,
  pad = 10
): HTMLCanvasElement | null {
  const sx0 = Math.max(0, Math.floor(x0));
  const sy0 = Math.max(0, Math.floor(y0));
  const sx1 = Math.min(width - 1, Math.ceil(x1));
  const sy1 = Math.min(height - 1, Math.ceil(y1));
  if (sx1 <= sx0 || sy1 <= sy0) return null;

  const cw = sx1 - sx0 + 1;
  const ch = sy1 - sy0 + 1;
  const outW = cw * scale + pad * 2;
  const outH = ch * scale + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.fillStyle = '#000000';

  for (let y = 0; y < ch; y++) {
    const rowOff = (sy0 + y) * width;
    for (let x = 0; x < cw; x++) {
      if (bin[rowOff + sx0 + x] === 1) {
        ctx.fillRect(pad + x * scale, pad + y * scale, scale, scale);
      }
    }
  }
  return canvas;
}

function findHorizontalTextClusters(
  bin: Uint8Array,
  width: number,
  height: number,
  xStart: number,
  xEnd: number,
  yTop: number,
  yBottom: number,
  mergeGap: number
): Array<{ x0: number; y0: number; x1: number; y1: number; ink: number }> {
  const sx0 = Math.max(0, Math.floor(xStart));
  const sx1 = Math.min(width - 1, Math.ceil(xEnd));
  const sy0 = Math.max(0, Math.floor(yTop));
  const sy1 = Math.min(height - 1, Math.ceil(yBottom));
  if (sx1 <= sx0 || sy1 <= sy0) return [];

  const clusters: Array<{ x0: number; y0: number; x1: number; y1: number; ink: number }> = [];
  let inCluster = false;
  let gap = 0;
  let cur = { x0: 0, y0: sy1, x1: 0, y1: sy0, ink: 0 };

  for (let x = sx0; x <= sx1; x++) {
    let colInk = 0;
    let colMinY = sy1 + 1;
    let colMaxY = sy0 - 1;
    for (let y = sy0; y <= sy1; y++) {
      if (bin[y * width + x] === 1) {
        colInk++;
        if (y < colMinY) colMinY = y;
        if (y > colMaxY) colMaxY = y;
      }
    }
    if (colInk > 0) {
      if (!inCluster) {
        inCluster = true;
        cur = { x0: x, y0: colMinY, x1: x, y1: colMaxY, ink: colInk };
      } else {
        cur.x1 = x;
        cur.y0 = Math.min(cur.y0, colMinY);
        cur.y1 = Math.max(cur.y1, colMaxY);
        cur.ink += colInk;
      }
      gap = 0;
    } else if (inCluster) {
      gap++;
      if (gap > mergeGap) {
        if (cur.ink >= 10 && cur.x1 - cur.x0 >= 3 && cur.y1 - cur.y0 >= 4) {
          clusters.push(cur);
        }
        inCluster = false;
      }
    }
  }
  if (inCluster && cur.ink >= 10 && cur.x1 - cur.x0 >= 3 && cur.y1 - cur.y0 >= 4) {
    clusters.push(cur);
  }
  return clusters;
}

export async function detectInstrumentsInTauri(
  invoke: TauriInvoke,
  payload: {
    sessionId: string;
    fileBase64?: string | null;
    mimeType?: string | null;
    filename: string;
    systems: GuidedStaffSystem[];
    overwriteExisting: boolean;
  }
): Promise<{ sessionId: string; systems: GuidedStaffSystem[]; detectedCount: number }> {
  if (payload.systems.length === 0) {
    return { sessionId: payload.sessionId, systems: [], detectedCount: 0 };
  }

  const cropRes = await invoke<ExtractInstrumentCropsResponse>('omr_extract_instrument_crops', {
    payload: {
      sessionId: payload.sessionId || null,
      fileBase64: payload.fileBase64 ?? null,
      mimeType: payload.mimeType ?? null,
      filename: payload.filename,
      systems: payload.systems,
    },
  });

  if (cropRes.crops.length === 0) {
    return { sessionId: cropRes.sessionId, systems: payload.systems, detectedCount: 0 };
  }

  const worker = await getBrowserOcrWorker('deu+eng');
  if (!worker) {
    return { sessionId: cropRes.sessionId, systems: payload.systems, detectedCount: 0 };
  }

  await worker.setParameters({
    tessedit_pageseg_mode: '7',
    tessedit_char_whitelist:
      "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜabcdefghijklmnopqrstuvwxyzäöüß0123456789 .’-'-()/",
  });

  const updated = payload.systems.map((sys) => ({ ...sys }));
  const sysIndex = new Map<string, number>();
  updated.forEach((sys, idx) => sysIndex.set(sys.id, idx));

  let detectedCount = 0;
  for (const crop of cropRes.crops) {
    const idx = sysIndex.get(crop.systemId);
    if (idx === undefined) continue;
    const target = updated[idx];
    if (!payload.overwriteExisting && target.partName?.trim()) continue;

    const dataUrl = `data:image/png;base64,${crop.pngBase64}`;
    const ocr = await worker.recognize(dataUrl);
    const rawText = (ocr.data.text || '').trim();
    if (!rawText) continue;

    const match = matchOcrInstrumentNameDetails(rawText);
    if (match) {
      target.partName = match.name;
      if (match.abbreviation) target.partAbbreviation = match.abbreviation;
      if (match.option?.transpose) target.transpose = match.option.transpose;
      if (typeof match.option?.midiProgram === 'number') target.midiProgram = match.option.midiProgram;
      detectedCount++;
    }
  }

  return { sessionId: cropRes.sessionId, systems: updated, detectedCount };
}

export async function detectHarmoniesInTauri(
  invoke: TauriInvoke,
  payload: {
    sessionId: string;
    fileBase64?: string;
    mimeType?: string;
    filename: string;
    systems: GuidedStaffSystem[];
    clefs: unknown[];
    keyBoxes: unknown[];
    timeSignature?: unknown;
    timeSignatures?: unknown[];
    noteheads: unknown[];
    rests: unknown[];
    notationMode: ChordNotationMode;
    searchBands?: Record<string, ChordSearchBand>;
  }
): Promise<{
  sessionId: string;
  harmonies: GuidedHarmonyItem[];
  detectedNotation: 'de' | 'en';
  scannedClusters: number;
  resolvedSearchBands: Record<string, ChordSearchBand>;
}> {
  if (payload.systems.length === 0) {
    return {
      sessionId: payload.sessionId,
      harmonies: [],
      detectedNotation: payload.notationMode === 'de' ? 'de' : 'en',
      scannedClusters: 0,
      resolvedSearchBands: {},
    };
  }

  const raster = await invoke<SessionRasterResponse>('omr_get_session_raster', {
    payload: {
      sessionId: payload.sessionId || null,
      fileBase64: payload.fileBase64 ?? null,
      mimeType: payload.mimeType ?? null,
      filename: payload.filename,
    },
  });
  const bin = decodeBase64ToBytes(raster.binBase64);
  const lowerGrandIds = getGrandStaffLowerSystemIds(payload.systems);
  const resolvedSearchBands: Record<string, ChordSearchBand> = {};
  const worker = await getBrowserOcrWorker('eng');

  if (worker) {
    await worker.setParameters({
      tessedit_pageseg_mode: '7',
      tessedit_char_whitelist:
        'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜabcdefghijklmnopqrstuvwxyzäöüß0123456789#b/+-–()[]°ºøΔ♯♭.,',
    });
  }

  const rawCandidates: Array<{
    sysId: string;
    x: number;
    y: number;
    width: number;
    height: number;
    rawText: string;
    confidence: number;
  }> = [];
  let scannedClusters = 0;

  for (const sys of payload.systems) {
    if (lowerGrandIds.has(sys.id)) continue;
    const avgGap = getSystemAvgGap(sys);
    const manual = payload.searchBands?.[sys.id];
    const topY =
      manual?.topY ?? Math.max(4, Math.round(Math.min(sys.leftTopY, sys.rightTopY) - avgGap * 5.2));
    const bottomY =
      manual?.bottomY ??
      Math.max(topY + 12, Math.round(Math.min(sys.leftTopY, sys.rightTopY) - avgGap * 0.35));
    resolvedSearchBands[sys.id] = { topY, bottomY };

    if (!worker) continue;
    const clusters = findHorizontalTextClusters(
      bin,
      raster.width,
      raster.height,
      sys.leftX,
      sys.rightX,
      topY,
      bottomY,
      Math.max(4, Math.round(avgGap * 0.6))
    );

    for (const cluster of clusters.slice(0, 80)) {
      scannedClusters++;
      const canvas = renderBinaryCropToCanvas(
        bin,
        raster.width,
        raster.height,
        cluster.x0,
        cluster.y0,
        cluster.x1,
        cluster.y1,
        2,
        10
      );
      if (!canvas) continue;
      const ocr = await worker.recognize(canvas);
      const text = normalizeChordOcrText(ocr.data.text || '');
      if (!text) continue;
      rawCandidates.push({
        sysId: sys.id,
        x: Math.round((cluster.x0 + cluster.x1) / 2),
        y: Math.round((cluster.y0 + cluster.y1) / 2),
        width: Math.max(8, cluster.x1 - cluster.x0 + 1),
        height: Math.max(8, cluster.y1 - cluster.y0 + 1),
        rawText: text,
        confidence: typeof ocr.data.confidence === 'number' ? ocr.data.confidence / 100 : 0.75,
      });
    }
  }

  const detectedNotation: 'de' | 'en' =
    payload.notationMode === 'auto'
      ? detectChordNotationMode(rawCandidates.map((c) => c.rawText))
      : payload.notationMode;

  const harmonies: GuidedHarmonyItem[] = [];
  rawCandidates.forEach((cand, idx) => {
    const parsed = parseChordSymbol(cand.rawText, detectedNotation);
    if (!parsed) return;
    harmonies.push({
      id: `harm-${cand.sysId}-${idx + 1}`,
      systemId: cand.sysId,
      x: cand.x,
      y: cand.y,
      width: cand.width,
      height: cand.height,
      rawText: cand.rawText,
      displayText: formatChordSymbol(parsed, detectedNotation),
      parenthesized: parsed.parenthesized,
      rootStep: parsed.rootStep,
      rootAlter: parsed.rootAlter,
      kind: parsed.kind,
      kindText: parsed.kindText,
      bassStep: parsed.bassStep,
      bassAlter: parsed.bassAlter,
      confidence: Math.max(0.2, Math.min(1, cand.confidence)),
      source: 'ocr',
    });
  });

  return {
    sessionId: raster.sessionId,
    harmonies,
    detectedNotation,
    scannedClusters,
    resolvedSearchBands,
  };
}

export async function detectLyricsInTauri(
  invoke: TauriInvoke,
  payload: {
    sessionId: string;
    fileBase64?: string;
    mimeType?: string;
    filename: string;
    systems: GuidedStaffSystem[];
    clefs: unknown[];
    keyBoxes: unknown[];
    timeSignature?: unknown;
    timeSignatures?: unknown[];
    barlines: unknown[];
    beams: unknown[];
    arcs: unknown[];
    noteheads: GuidedNotehead[];
    rests: unknown[];
    harmonies: unknown[];
    chordSearchBands?: Record<string, ChordSearchBand>;
    searchBands?: Record<string, LyricSearchBand>;
    language: LyricOcrLanguage;
  }
): Promise<{
  sessionId: string;
  lyrics: GuidedLyricItem[];
  verseCount: number;
  scannedClusters: number;
  resolvedSearchBands: Record<string, LyricSearchBand>;
}> {
  if (payload.systems.length === 0) {
    return {
      sessionId: payload.sessionId,
      lyrics: [],
      verseCount: 0,
      scannedClusters: 0,
      resolvedSearchBands: {},
    };
  }

  // Use native Rust omr-core to compute exact lyric search bands and verse row subdivisions.
  const bandsRes = await invoke<{
    sessionId: string;
    resolvedSearchBands: Record<string, LyricSearchBand>;
  }>('omr_detect_lyric_bands', { payload });

  const raster = await invoke<SessionRasterResponse>('omr_get_session_raster', {
    payload: {
      sessionId: bandsRes.sessionId,
      fileBase64: payload.fileBase64 ?? null,
      mimeType: payload.mimeType ?? null,
      filename: payload.filename,
    },
  });
  const bin = decodeBase64ToBytes(raster.binBase64);
  const worker = await getBrowserOcrWorker(payload.language);
  if (worker) {
    await worker.setParameters({
      tessedit_pageseg_mode: '7',
    });
  }

  const lyrics: GuidedLyricItem[] = [];
  const seenVerses = new Set<number>();
  let scannedClusters = 0;

  for (const sys of payload.systems) {
    const band = bandsRes.resolvedSearchBands[sys.id];
    const rows: LyricRowBand[] = band?.rows ?? [];
    if (!worker || rows.length === 0) continue;

    const avgGap = getSystemAvgGap(sys);
    const slots = getLyricNoteSlotsForSystem(sys.id, payload.noteheads, avgGap);

    for (const row of rows) {
      scannedClusters++;
      const canvas = renderBinaryCropToCanvas(
        bin,
        raster.width,
        raster.height,
        sys.leftX,
        row.yTop,
        sys.rightX,
        row.yBottom,
        2,
        12
      );
      if (!canvas) continue;
      const ocr = await worker.recognize(canvas);
      const rawLine = (ocr.data.text || '').trim();
      if (!rawLine) continue;

      const parsedSyllables = splitLyricTextIntoSyllables(rawLine);
      if (parsedSyllables.length === 0) continue;

      const verses = row.verses && row.verses.length > 0 ? row.verses : [1];
      verses.forEach((v) => seenVerses.add(v));

      const rowY = (row.yTop + row.yBottom) / 2;
      const rowHeight = Math.max(10, row.yBottom - row.yTop);
      const baseConfidence =
        typeof ocr.data.confidence === 'number'
          ? Math.max(0.2, Math.min(1, ocr.data.confidence / 100))
          : 0.7;

      const draftItems: GuidedLyricItem[] = parsedSyllables.map((tok, idx) => {
        const slot = slots[idx];
        const x = slot
          ? slot.x
          : Math.round(
              sys.leftX + ((sys.rightX - sys.leftX) * (idx + 0.5)) / Math.max(1, parsedSyllables.length)
            );
        const syllabic = tok.hasTrailingDash ? 'begin' : 'single';
        return {
          id: `lyr-${row.id}-${idx + 1}`,
          systemId: sys.id,
          rowId: row.id,
          verse: verses[0],
          verses: [...verses],
          ...(row.repeats && row.repeats.length > 0 ? { repeats: [...row.repeats] } : {}),
          ...(row.label ? { rowLabel: row.label } : {}),
          x,
          y: rowY,
          width: Math.max(12, avgGap * 1.8),
          height: rowHeight,
          rawText: formatLyricRawText(tok.text, syllabic, tok.extend, tok.isExtendContinuation),
          displayText: formatLyricDisplayText(
            tok.text,
            syllabic,
            tok.extend,
            tok.isExtendContinuation
          ),
          syllabic,
          text: tok.text,
          extend: tok.extend || undefined,
          isExtendContinuation: tok.isExtendContinuation || undefined,
          anchorNoteId: slot?.anchorNoteId,
          confidence: baseConfidence,
          source: 'ocr',
        };
      });

      const resolvedItems = resolveRowSyllabics(draftItems);
      lyrics.push(...resolvedItems);
    }
  }

  return {
    sessionId: bandsRes.sessionId,
    lyrics,
    verseCount: seenVerses.size,
    scannedClusters,
    resolvedSearchBands: bandsRes.resolvedSearchBands,
  };
}
