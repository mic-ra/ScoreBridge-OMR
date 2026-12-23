import { PNG } from 'pngjs';
import { resolveLocalTessdataSetup } from './tessdataResolver.ts';
import type { GuidedStaffSystem } from '../types/omr.ts';
import { matchOcrInstrumentNameDetails, type OcrInstrumentMatch } from '../data/instruments.ts';

interface OcrWorkerLike {
  recognize: (image: Buffer) => Promise<{ data: { text: string; confidence?: number } }>;
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  terminate: () => Promise<unknown>;
}

let workerPromise: Promise<OcrWorkerLike | null> | null = null;

async function getOcrWorker(): Promise<OcrWorkerLike | null> {
  if (!workerPromise) {
    workerPromise = (async () => {
      try {
        const setup = resolveLocalTessdataSetup('deu+eng');
        if (!setup) {
          console.warn('[instrument-ocr] Keine lokalen deu/eng-Sprachdaten gefunden.');
          return null;
        }
        const tesseract = await import('tesseract.js');
        const worker = (await tesseract.createWorker(setup.tessLang, tesseract.OEM.LSTM_ONLY, {
          langPath: setup.langPath,
          gzip: true,
          cacheMethod: 'none',
          logger: () => undefined,
        })) as unknown as OcrWorkerLike;
        await worker.setParameters({
          tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_LINE),
          preserve_interword_spaces: '1',
          tessedit_char_whitelist:
            "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜabcdefghijklmnopqrstuvwxyzäöüß0123456789 .’-'-()/",
        });
        return worker;
      } catch (err) {
        console.warn('[instrument-ocr] Initialisierung fehlgeschlagen:', err);
        workerPromise = null;
        return null;
      }
    })();
  }
  return workerPromise;
}

function getColumnInkCount(
  bin: Uint8Array,
  width: number,
  x: number,
  y0: number,
  y1: number
): number {
  let ink = 0;
  for (let y = y0; y <= y1; y++) {
    if (bin[y * width + x] === 1) ink++;
  }
  return ink;
}

/**
 * Finds the horizontal boundary strictly to the left of any engraved spine,
 * bracket `[`, or curly brace `{` next to a staff or grand-staff group.
 */
function findTextRightBoundary(
  bin: Uint8Array,
  width: number,
  height: number,
  leftX: number,
  yTop: number,
  yBottom: number,
  avgGap: number
): number {
  const ys = Math.max(0, Math.floor(yTop));
  const ye = Math.min(height - 1, Math.ceil(yBottom));
  const spanH = Math.max(1, ye - ys + 1);

  const scanStart = Math.max(0, Math.floor(leftX) - 2);
  const maxBracketScan = Math.max(24, Math.round(avgGap * 4.2));
  const scanStop = Math.max(0, scanStart - maxBracketScan);

  // Move left past any vertical barline / bracket / brace strokes immediately adjacent to leftX.
  // A white gutter of >= 4 columns separates the bracket/brace from the right edge of instrument text.
  let seenBracketInk = false;
  let emptyRun = 0;
  let lastBracketX = scanStart;

  for (let x = scanStart; x >= scanStop; x--) {
    const ink = getColumnInkCount(bin, width, x, ys, ye);
    const colRatio = ink / spanH;

    // Bracket/brace ink is typically taller than a single letter serif edge
    const isStrongVertical = ink >= Math.max(8, spanH * 0.28);
    const isAnyInk = ink >= 2 && colRatio >= 0.015;

    if (isStrongVertical) {
      seenBracketInk = true;
      emptyRun = 0;
      lastBracketX = x;
      continue;
    }

    if (seenBracketInk) {
      if (!isAnyInk) {
        emptyRun++;
        if (emptyRun >= 4) {
          return Math.max(0, x - 1);
        }
      } else {
        // Brace curls/serifs can stay within ~16px of the spine
        if (lastBracketX - x <= Math.max(18, avgGap * 2.1)) {
          emptyRun = 0;
          lastBracketX = x;
        } else {
          return Math.max(0, lastBracketX - 4);
        }
      }
    } else if (!isAnyInk) {
      emptyRun++;
      // If no bracket exists and there's a wide empty margin, start text search at the gutter
      if (emptyRun >= Math.max(5, Math.round(avgGap * 0.6))) {
        return Math.max(0, x - 1);
      }
    }
  }

  return seenBracketInk ? Math.max(0, lastBracketX - 4) : Math.max(0, scanStart - 6);
}

/**
 * Extracts a crisp, white-padded, 2× upscaled PNG Buffer of the instrument label
 * region located strictly left of `textRightX` within `[yTop, yBottom]`.
 */
function cropTextBandToPng(
  bin: Uint8Array,
  width: number,
  height: number,
  textRightX: number,
  yTop: number,
  yBottom: number,
  avgGap: number
): { png: Buffer; boxW: number; boxH: number } | null {
  if (textRightX < 12) return null;

  const ys = Math.max(0, Math.floor(yTop));
  const ye = Math.min(height - 1, Math.ceil(yBottom));
  const xMinLimit = 2;
  const xMaxLimit = Math.min(width - 1, Math.floor(textRightX));

  let minX = xMaxLimit + 1;
  let maxX = -1;
  let minY = ye + 1;
  let maxY = -1;
  let inkTotal = 0;

  // Compute connected horizontal columns so distant page margin borders/specks are ignored
  const colInk = new Int32Array(Math.max(0, xMaxLimit - xMinLimit + 1));
  for (let x = xMinLimit; x <= xMaxLimit; x++) {
    let c = 0;
    for (let y = ys; y <= ye; y++) {
      if (bin[y * width + x] === 1) c++;
    }
    colInk[x - xMinLimit] = c;
  }

  // Scan right-to-left from textRightX to find the rightmost text word cluster,
  // stopping if we hit a very wide empty gap (> 3.2 * lineGap) before a page border.
  let inText = false;
  let gapRun = 0;
  const maxWordGap = Math.max(18, Math.round(avgGap * 3.4));
  let leftCutX = xMinLimit;

  for (let x = xMaxLimit; x >= xMinLimit; x--) {
    const c = colInk[x - xMinLimit];
    if (c > 0) {
      inText = true;
      gapRun = 0;
    } else if (inText) {
      gapRun++;
      if (gapRun > maxWordGap) {
        leftCutX = x + gapRun;
        break;
      }
    }
  }
  if (!inText) return null;

  for (let y = ys; y <= ye; y++) {
    const rowOff = y * width;
    for (let x = leftCutX; x <= xMaxLimit; x++) {
      if (bin[rowOff + x] === 1) {
        inkTotal++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const inkRatio = inkTotal / Math.max(1, boxW * boxH);

  // Filter out specks, single thin vertical rules, or solid black blocks
  if (boxW < 10 || boxH < 7 || inkRatio < 0.025 || inkRatio > 0.62) return null;

  // Render crisp 2× upscaled white-padded PNG for high LSTM accuracy
  const scale = boxH < 26 ? 2 : 1;
  const pad = 16;
  const outW = boxW * scale + pad * 2;
  const outH = boxH * scale + pad * 2;

  const png = new PNG({ width: outW, height: outH });
  // Fill pure white
  png.data.fill(255);

  for (let y = 0; y < boxH; y++) {
    const srcOff = (minY + y) * width + minX;
    for (let x = 0; x < boxW; x++) {
      if (bin[srcOff + x] !== 1) continue;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const dx = pad + x * scale + sx;
          const dy = pad + y * scale + sy;
          const di = (dy * outW + dx) * 4;
          png.data[di] = 0;
          png.data[di + 1] = 0;
          png.data[di + 2] = 0;
          png.data[di + 3] = 255;
        }
      }
    }
  }

  return { png: PNG.sync.write(png), boxW, boxH };
}

interface LabelRegionTask {
  systemIds: string[];
  leftX: number;
  yTop: number;
  yBottom: number;
  avgGap: number;
}

/**
 * Offline OCR for instrument names on the left margin of detected staff systems.
 * Uses local `@tesseract.js-data/deu` traineddata (zero network calls) and snaps
 * recognized strings against `COMMON_INSTRUMENTS`.
 */
export async function detectInstrumentNamesForSystems(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  options: { overwriteExisting?: boolean } = {}
): Promise<GuidedStaffSystem[]> {
  if (systems.length === 0) return systems;
  const { overwriteExisting = false } = options;

  // Group grand-staff pairs so centered names (e.g. "Piano") are recognized once
  // and applied to every staff in that grand-staff group.
  const tasks: LabelRegionTask[] = [];
  const handledGrandStaffIds = new Set<string>();

  for (const sys of systems) {
    const avgGap = Math.max(6, (sys.leftBottomY - sys.leftTopY) / 4 || 12);
    if (sys.staffGroupType === 'grand-staff' && sys.grandStaffGroupId) {
      if (handledGrandStaffIds.has(sys.grandStaffGroupId)) continue;
      handledGrandStaffIds.add(sys.grandStaffGroupId);
      const group = systems.filter((s) => s.grandStaffGroupId === sys.grandStaffGroupId);
      const needsAny = overwriteExisting || group.some((s) => !s.partName?.trim());
      if (!needsAny) continue;
      tasks.push({
        systemIds: group.map((s) => s.id),
        leftX: Math.min(...group.map((s) => s.leftX)),
        yTop: Math.min(...group.map((s) => s.leftTopY)) - avgGap * 0.6,
        yBottom: Math.max(...group.map((s) => s.leftBottomY)) + avgGap * 0.6,
        avgGap,
      });
    } else {
      if (!overwriteExisting && sys.partName?.trim()) continue;
      tasks.push({
        systemIds: [sys.id],
        leftX: sys.leftX,
        yTop: sys.leftTopY - avgGap * 1.1,
        yBottom: sys.leftBottomY + avgGap * 1.1,
        avgGap,
      });
    }
  }

  if (tasks.length === 0) return systems;

  const crops: Array<{ task: LabelRegionTask; png: Buffer; isMultiLine: boolean }> = [];
  for (const task of tasks) {
    const textRightX = findTextRightBoundary(
      bin,
      width,
      height,
      task.leftX,
      task.yTop,
      task.yBottom,
      task.avgGap
    );
    const cropped = cropTextBandToPng(
      bin,
      width,
      height,
      textRightX,
      task.yTop,
      task.yBottom,
      task.avgGap
    );
    if (!cropped) continue;
    crops.push({
      task,
      png: cropped.png,
      isMultiLine: cropped.boxH > task.avgGap * 3.1,
    });
  }

  if (crops.length === 0) return systems;

  const worker = await getOcrWorker();
  if (!worker) return systems;

  const tesseract = await import('tesseract.js');
  const detectedBySystemId = new Map<string, OcrInstrumentMatch>();

  for (const crop of crops) {
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: String(
          crop.isMultiLine ? tesseract.PSM.SINGLE_BLOCK : tesseract.PSM.SINGLE_LINE
        ),
      });
      const res = await worker.recognize(crop.png);
      const matched = matchOcrInstrumentNameDetails(res.data.text ?? '');
      if (matched) {
        for (const id of crop.task.systemIds) {
          detectedBySystemId.set(id, matched);
        }
      }
    } catch (err) {
      console.warn('[instrument-ocr] Fehler bei Bereichserkennung:', err);
    }
  }

  if (detectedBySystemId.size === 0) return systems;

  return systems.map((sys) => {
    const found = detectedBySystemId.get(sys.id);
    if (!found) return sys;
    const nextName =
      overwriteExisting || !sys.partName?.trim() ? found.name : sys.partName;
    const nextAbbr =
      overwriteExisting || !sys.partAbbreviation?.trim()
        ? found.abbreviation ?? sys.partAbbreviation
        : sys.partAbbreviation;
    const nextTranspose =
      overwriteExisting || !sys.transpose
        ? found.option?.transpose ?? sys.transpose
        : sys.transpose;
    const nextMidi =
      overwriteExisting || !sys.midiProgram
        ? found.option?.midiProgram ?? sys.midiProgram
        : sys.midiProgram;
    return {
      ...sys,
      partName: nextName,
      partAbbreviation: nextAbbr,
      transpose: nextTranspose,
      midiProgram: nextMidi,
    };
  });
}
