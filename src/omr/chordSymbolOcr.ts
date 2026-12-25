import { PNG } from 'pngjs';
import { getSharedOcrWorker } from './sharedOcrWorker.ts';
import type {
  ChordNotationMode,
  ChordSearchBand,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedNotehead,
  GuidedRest,
  GuidedStaffSystem,
  GuidedTimeSignature,
  LyricOcrLanguage,
} from '../types/omr.ts';
import {
  detectChordNotationMode,
  formatChordSymbol,
  normalizeChordOcrText,
  parseChordSymbol,
} from '../utils/chordSymbolParser.ts';
import { getGrandStaffLowerSystemIds } from '../utils/lyricSyllableParser.ts';

// Include full German letters + digits + punctuation/parentheses so numbers like "-1"
// and German words (lyrics/tempo) are NOT coerced into single-letter chords like "A".
const CHORD_CHAR_WHITELIST =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜabcdefghijklmnopqrstuvwxyzäöüß0123456789#b/+-–()[]°ºøΔ♯♭.,';
const MAX_CHORD_OCR_CLUSTERS = 140;

function getSystemTopAtX(sys: GuidedStaffSystem, x: number): number {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  return sys.leftTopY + (sys.rightTopY - sys.leftTopY) * t;
}

export function getSystemAvgGap(sys: GuidedStaffSystem): number {
  const lh = Math.max(16, sys.leftBottomY - sys.leftTopY);
  const rh = Math.max(16, sys.rightBottomY - sys.rightTopY);
  return Math.max(6, (lh + rh) / 8);
}

function findHeaderEndX(
  sys: GuidedStaffSystem,
  clefs: GuidedClefItem[],
  keyBoxes: GuidedKeySignatureBox[],
  timeSignatures: GuidedTimeSignature[] | undefined,
  globalTimeSig: GuidedTimeSignature | undefined
): number {
  const avgGap = getSystemAvgGap(sys);
  let headerEnd = sys.leftX + avgGap * 2.2;
  const clef = clefs.find((c) => c.systemId === sys.id);
  if (clef) {
    headerEnd = Math.max(headerEnd, clef.x + (clef.width ?? avgGap * 2.5));
  }
  const kb = keyBoxes.find((k) => k.systemId === sys.id);
  if (kb && kb.endX > kb.x) {
    headerEnd = Math.max(headerEnd, kb.endX);
  }
  const ts =
    timeSignatures?.find((t) => t.systemId === sys.id && !t.cleared) ??
    (globalTimeSig &&
    !globalTimeSig.cleared &&
    (!globalTimeSig.systemId || globalTimeSig.systemId === sys.id)
      ? globalTimeSig
      : undefined);
  if (ts && ts.x >= sys.leftX && ts.x < sys.rightX) {
    headerEnd = Math.max(headerEnd, ts.x + avgGap * 1.8);
  }
  return Math.min(sys.rightX - 10, Math.ceil(headerEnd));
}

/**
 * Find the natural horizontal whitespace gutter separating a previous staff
 * (including any lyrics printed beneath it) from the chord band of the current staff.
 */
function computeAutoSearchBand(
  bin: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  prevSys: GuidedStaffSystem | null
): ChordSearchBand {
  const avgGap = getSystemAvgGap(sys);
  const topY = Math.min(sys.leftTopY, sys.rightTopY);
  const bandBottom = Math.max(12, Math.round(topY - avgGap * 0.3));
  const maxReach = Math.round(avgGap * 6.8);
  let bandTop = Math.max(4, bandBottom - maxReach);

  if (prevSys) {
    const prevBottom = Math.max(prevSys.leftBottomY, prevSys.rightBottomY);
    const interGap = bandBottom - prevBottom;
    // Allow staying clear of the previous staff itself
    const hardMinTop = Math.max(4, Math.round(prevBottom + avgGap * 0.6));
    if (interGap > avgGap * 3.0) {
      const scanStart = Math.max(hardMinTop, Math.round(prevBottom + avgGap * 1.0));
      const scanEnd = Math.max(scanStart + 4, bandBottom - Math.round(avgGap * 1.2));
      const x0 = Math.max(0, Math.floor(sys.leftX));
      const x1 = Math.min(width - 1, Math.ceil(sys.rightX));
      const spanW = Math.max(1, x1 - x0 + 1);

      // Find the largest near-empty horizontal gutter in the middle region between staves
      let bestStart = -1;
      let bestEnd = -1;
      let curStart = -1;
      for (let y = scanStart; y <= Math.min(height - 1, scanEnd); y++) {
        let ink = 0;
        for (let x = x0; x <= x1; x += 2) {
          if (bin[y * width + x] === 1) ink++;
        }
        const ratio = (ink * 2) / spanW;
        if (ratio < 0.008) {
          if (curStart === -1) curStart = y;
        } else if (curStart !== -1) {
          if (y - curStart > bestEnd - bestStart) {
            bestStart = curStart;
            bestEnd = y;
          }
          curStart = -1;
        }
      }
      if (curStart !== -1 && scanEnd - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = scanEnd;
      }

      if (bestEnd - bestStart >= Math.max(6, avgGap * 0.55)) {
        // Start just below the middle of the widest white gutter so previous lyrics stay excluded
        bandTop = Math.max(bandTop, Math.round((bestStart + bestEnd) * 0.5));
      } else {
        bandTop = Math.max(bandTop, hardMinTop);
      }
    } else {
      bandTop = Math.max(bandTop, hardMinTop);
    }
  }

  bandTop = Math.max(2, Math.min(bandBottom - 8, Math.round(bandTop)));
  return { topY: bandTop, bottomY: bandBottom };
}

interface TextCompBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  inkCount: number;
}

interface TextRowCluster {
  yMid: number;
  y0: number;
  y1: number;
  medianHeight: number;
  tokens: TextCompBox[];
  parenBoxes: TextCompBox[];
}

/**
 * Check if a connected component is a thin tall stem extending continuously down into the staff.
 */
function buildStemMask(
  bin: Uint8Array,
  width: number,
  height: number,
  bx0: number,
  bx1: number,
  by0: number,
  staffTopLineY: number,
  avgGap: number
): Uint8Array {
  const wSpan = bx1 - bx0 + 1;
  const mask = new Uint8Array(wSpan);
  const probeBottom = Math.min(height - 1, Math.round(staffTopLineY + avgGap * 0.2));
  const probeTop = Math.max(by0, Math.round(staffTopLineY - avgGap * 2.3));

  for (let x = bx0; x <= bx1; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = probeBottom; y >= probeTop; y--) {
      if (bin[y * width + x] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        if (run >= avgGap * 0.85) break;
        run = 0;
      }
    }
    if (maxRun >= Math.max(8, avgGap * 1.15)) {
      mask[x - bx0] = 1;
    }
  }
  return mask;
}

/**
 * True 2D connected-component extraction inside `[bandTop..bandBottom]`,
 * ignoring vertical stems that touch the top staff line.
 */
function extractComponents2D(
  bin: Uint8Array,
  width: number,
  height: number,
  bx0: number,
  bx1: number,
  by0: number,
  by1: number,
  avgGap: number,
  staffTopLineY: number
): TextCompBox[] {
  const cw = bx1 - bx0 + 1;
  const ch = by1 - by0 + 1;
  if (cw <= 4 || ch <= 4) return [];

  const stemColMask = buildStemMask(bin, width, height, bx0, bx1, by0, staffTopLineY, avgGap);
  const visited = new Uint8Array(cw * ch);
  const comps: TextCompBox[] = [];
  const queueX = new Int32Array(cw * ch);
  const queueY = new Int32Array(cw * ch);

  const isStemRegion = (absX: number, absY: number) =>
    stemColMask[absX - bx0] === 1 && absY >= staffTopLineY - avgGap * 2.2;

  for (let ly = 0; ly < ch; ly++) {
    const absY = by0 + ly;
    for (let lx = 0; lx < cw; lx++) {
      const idx = ly * cw + lx;
      if (visited[idx]) continue;
      const absX = bx0 + lx;
      if (bin[absY * width + absX] !== 1 || isStemRegion(absX, absY)) continue;

      let head = 0;
      let tail = 0;
      visited[idx] = 1;
      queueX[tail] = lx;
      queueY[tail] = ly;
      tail++;

      let minX = absX;
      let maxX = absX;
      let minY = absY;
      let maxY = absY;
      let inkCount = 0;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        const ax = bx0 + cx;
        const ay = by0 + cy;
        inkCount++;
        if (ax < minX) minX = ax;
        if (ax > maxX) maxX = ax;
        if (ay < minY) minY = ay;
        if (ay > maxY) maxY = ay;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= ch) continue;
          const nay = by0 + ny;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= cw) continue;
            const nIdx = ny * cw + nx;
            if (visited[nIdx]) continue;
            const nax = bx0 + nx;
            if (bin[nay * width + nax] === 1 && !isStemRegion(nax, nay)) {
              visited[nIdx] = 1;
              queueX[tail] = nx;
              queueY[tail] = ny;
              tail++;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // Ignore tiny dust pixels and huge dark graphics/beams
      if (inkCount < 3 || bh > avgGap * 3.2 || bw > avgGap * 8.0) continue;
      if (minY <= by0 && maxY >= by1 && bh > avgGap * 2.5) continue;

      comps.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, inkCount });
    }
  }

  return comps;
}

/**
 * Group 2D components into separate horizontal text rows (so `C7` directly above `4`
 * stays in two distinct rows!) and merge horizontally adjacent glyphs within each row.
 */
function groupIntoTextRows(comps: TextCompBox[], avgGap: number): TextRowCluster[] {
  if (comps.length === 0) return [];

  // Filter out pure tiny flat dashes only when merging? Keep them inside the row so `-1` stays
  // intact as `-1` and gets rejected cleanly as a fingering instead of becoming a stray glyph!
  const sortedByY = [...comps].sort(
    (a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2
  );

  interface RawRow {
    comps: TextCompBox[];
    y0: number;
    y1: number;
    yMid: number;
  }

  const rawRows: RawRow[] = [];
  for (const c of sortedByY) {
    const cMid = (c.y0 + c.y1) / 2;
    const cH = c.y1 - c.y0 + 1;
    let bestRow: RawRow | null = null;
    let bestOverlapScore = -1;

    for (const row of rawRows) {
      const overlap = Math.min(row.y1, c.y1) - Math.max(row.y0, c.y0);
      const minH = Math.max(1, Math.min(row.y1 - row.y0 + 1, cH));
      const midDist = Math.abs(row.yMid - cMid);
      const sameRow =
        overlap >= minH * 0.25 || midDist <= Math.max(5, avgGap * 0.65);
      if (sameRow) {
        const score = overlap - midDist * 0.5;
        if (score > bestOverlapScore) {
          bestOverlapScore = score;
          bestRow = row;
        }
      }
    }

    if (bestRow) {
      bestRow.comps.push(c);
      bestRow.y0 = Math.min(bestRow.y0, c.y0);
      bestRow.y1 = Math.max(bestRow.y1, c.y1);
      bestRow.yMid =
        bestRow.comps.reduce((acc, item) => acc + (item.y0 + item.y1) / 2, 0) /
        bestRow.comps.length;
    } else {
      rawRows.push({ comps: [c], y0: c.y0, y1: c.y1, yMid: cMid });
    }
  }

  // Merge horizontally adjacent components within each row into word/chord tokens
  const tokenMergeGap = Math.max(5, Math.round(avgGap * 0.85));
  const rows: TextRowCluster[] = [];

  for (const rr of rawRows) {
    const sortedX = [...rr.comps].sort((a, b) => a.x0 - b.x0);
    const tokens: TextCompBox[] = [];
    const parenBoxes: TextCompBox[] = [];
    let cur: TextCompBox | null = null;

    for (const c of sortedX) {
      const w = c.x1 - c.x0 + 1;
      const h = c.y1 - c.y0 + 1;
      // Separate standalone thin tall outer parentheses `(`, `)`, `[`, `]` if they sit slightly
      // detached from the chord symbol so `( Gm )` cleanly OCRs `Gm` while preserving paren detection.
      const isThinParen = w <= Math.max(6, avgGap * 0.48) && h >= Math.max(9, avgGap * 1.15);
      if (isThinParen && c.inkCount / Math.max(1, w * h) < 0.48) {
        // Only separate if NOT strictly touching a neighbor inside a normal word
        const touchesPrev = cur !== null && c.x0 - cur.x1 <= 3;
        if (!touchesPrev) {
          parenBoxes.push(c);
          continue;
        }
      }

      if (!cur) {
        cur = { ...c };
        continue;
      }

      if (c.x0 - cur.x1 <= tokenMergeGap) {
        cur.x0 = Math.min(cur.x0, c.x0);
        cur.y0 = Math.min(cur.y0, c.y0);
        cur.x1 = Math.max(cur.x1, c.x1);
        cur.y1 = Math.max(cur.y1, c.y1);
        cur.inkCount += c.inkCount;
      } else {
        tokens.push(cur);
        cur = { ...c };
      }
    }
    if (cur) tokens.push(cur);

    const validTokens = tokens.filter((t) => {
      const tw = t.x1 - t.x0 + 1;
      const th = t.y1 - t.y0 + 1;
      if (t.inkCount < 10) return false;
      if (tw < Math.max(5, avgGap * 0.35) || tw > avgGap * 10.5) return false;
      if (th < Math.max(6, avgGap * 0.55) || th > avgGap * 3.0) return false;
      const density = t.inkCount / Math.max(1, tw * th);
      if (density < 0.05 || density > 0.72) return false;
      return true;
    });

    if (validTokens.length === 0) continue;

    const heights = validTokens.map((t) => t.y1 - t.y0 + 1).sort((a, b) => a - b);
    const medianHeight = heights[Math.floor(heights.length / 2)];
    rows.push({
      yMid: rr.yMid,
      y0: Math.min(...validTokens.map((t) => t.y0)),
      y1: Math.max(...validTokens.map((t) => t.y1)),
      medianHeight,
      tokens: validTokens,
      parenBoxes,
    });
  }

  return rows;
}

/**
 * Render a tight padded black-on-white PNG crop (scaled up 2x for better Tesseract accuracy).
 */
function cropClusterToPngBuffer(
  bin: Uint8Array,
  width: number,
  height: number,
  box: TextCompBox,
  pad = 10,
  scale = 2
): Buffer {
  const cw = box.x1 - box.x0 + 1;
  const ch = box.y1 - box.y0 + 1;
  const outW = (cw + pad * 2) * scale;
  const outH = (ch + pad * 2) * scale;
  const png = new PNG({ width: outW, height: outH });
  png.data.fill(255);

  for (let y = 0; y < ch; y++) {
    const sy = box.y0 + y;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < cw; x++) {
      const sx = box.x0 + x;
      if (sx < 0 || sx >= width) continue;
      if (bin[sy * width + sx] === 1) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const ox = (x + pad) * scale + dx;
            const oy = (y + pad) * scale + dy;
            const idx = (oy * outW + ox) * 4;
            png.data[idx] = 0;
            png.data[idx + 1] = 0;
            png.data[idx + 2] = 0;
            png.data[idx + 3] = 255;
          }
        }
      }
    }
  }

  return PNG.sync.write(png);
}

function findAnchorNoteId(
  sysId: string,
  cx: number,
  avgGap: number,
  noteheads: GuidedNotehead[],
  rests: GuidedRest[]
): string | undefined {
  let bestId: string | undefined;
  let bestDist = avgGap * 5.5;
  for (const nh of noteheads) {
    if (nh.systemId !== sysId) continue;
    const d = Math.abs(nh.x - cx);
    if (d < bestDist) {
      bestDist = d;
      bestId = nh.id;
    }
  }
  if (!bestId) {
    for (const r of rests) {
      if (r.systemId !== sysId) continue;
      const d = Math.abs(r.x - cx);
      if (d < bestDist) {
        bestDist = d;
        bestId = r.id;
      }
    }
  }
  return bestId;
}

/**
 * Filter out fingerings (`4`, `-1`, `1-2`, `(3)`), measure numbers, dashes, and dynamics.
 */
function isFingeringOrNoiseToken(rawCleaned: string): boolean {
  if (!rawCleaned) return true;
  if (/^[-–—+.,;:()[\]]+$/.test(rawCleaned)) return true;
  if (/^[-–—+]?\d+(?:[-–—/]\d+)*$/.test(rawCleaned)) return true;
  if (/^(?:pp+|p|mp|mf|ff+|f|sfz?|rit|cresc|fine|dc|ds|al)$/i.test(rawCleaned) && rawCleaned !== 'F') {
    return true;
  }
  return false;
}

export interface DetectHarmoniesOptions {
  notationMode?: ChordNotationMode;
  clefs?: GuidedClefItem[];
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  noteheads?: GuidedNotehead[];
  rests?: GuidedRest[];
  searchBands?: Record<string, ChordSearchBand>;
  language?: LyricOcrLanguage;
  deadlineMs?: number;
}

interface ScoredRowCandidate {
  sys: GuidedStaffSystem;
  row: TextRowCluster;
  avgGap: number;
  entries: Array<{
    box: TextCompBox;
    rawText: string;
    confidence: number;
    parenthesized?: boolean;
  }>;
  score: number;
  chordHitCount: number;
  fingeringCount: number;
}

export async function detectChordSymbolsForSystems(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  options: DetectHarmoniesOptions = {}
): Promise<{
  harmonies: GuidedHarmonyItem[];
  detectedNotation: 'de' | 'en';
  scannedClusters: number;
  resolvedSearchBands: Record<string, ChordSearchBand>;
}> {
  if (systems.length === 0) {
    return {
      harmonies: [],
      detectedNotation: 'en',
      scannedClusters: 0,
      resolvedSearchBands: {},
    };
  }

  const ordered = [...systems].sort(
    (a, b) => (a.leftTopY + a.rightTopY) / 2 - (b.leftTopY + b.rightTopY) / 2
  );

  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const resolvedSearchBands: Record<string, ChordSearchBand> = Object.create(null);
  const lowerGrandStaffIds = getGrandStaffLowerSystemIds(ordered);
  const rowsBySystem: Array<{ sys: GuidedStaffSystem; avgGap: number; rows: TextRowCluster[] }> = [];
  let totalCandidateTokens = 0;

  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    const sys = ordered[sIdx];
    if (!sys?.id || UNSAFE_KEYS.has(sys.id)) continue;
    const manual =
      options.searchBands && Object.prototype.hasOwnProperty.call(options.searchBands, sys.id)
        ? options.searchBands[sys.id]
        : undefined;
    const isDefaultDisabledGrandLower =
      sys.chordsEnabled === undefined && lowerGrandStaffIds.has(sys.id) && !manual;
    if (sys.chordsEnabled === false || isDefaultDisabledGrandLower) continue;

    const prevSys = sIdx > 0 ? ordered[sIdx - 1] : null;
    const band =
      manual &&
      Number.isFinite(manual.topY) &&
      Number.isFinite(manual.bottomY) &&
      manual.bottomY > manual.topY + 6
        ? {
            topY: Math.max(0, Math.min(height - 8, Math.round(manual.topY))),
            bottomY: Math.max(8, Math.min(height - 1, Math.round(manual.bottomY))),
          }
        : computeAutoSearchBand(bin, width, height, sys, prevSys);
    resolvedSearchBands[sys.id] = band;

    if (band.bottomY <= band.topY + 6) continue;
    const avgGap = getSystemAvgGap(sys);
    const xStart = findHeaderEndX(
      sys,
      options.clefs ?? [],
      options.keyBoxes ?? [],
      options.timeSignatures,
      options.timeSignature
    );
    const xEnd = sys.rightX - 4;
    if (xEnd <= xStart + 10) continue;

    const comps = extractComponents2D(
      bin,
      width,
      height,
      Math.max(0, Math.floor(xStart)),
      Math.min(width - 1, Math.ceil(xEnd)),
      Math.max(0, Math.floor(band.topY)),
      Math.min(height - 1, Math.ceil(band.bottomY)),
      avgGap,
      getSystemTopAtX(sys, (xStart + xEnd) / 2)
    );
    const rows = groupIntoTextRows(comps, avgGap);
    if (rows.length === 0) continue;
    rowsBySystem.push({ sys, avgGap, rows });
    for (const r of rows) totalCandidateTokens += r.tokens.length;
  }

  const deadlineMs = options.deadlineMs;
  if (totalCandidateTokens === 0 || (deadlineMs !== undefined && Date.now() >= deadlineMs)) {
    return {
      harmonies: [],
      detectedNotation: 'en',
      scannedClusters: 0,
      resolvedSearchBands,
    };
  }

  const worker = await getSharedOcrWorker(options.language ?? 'deu+eng', {
    logTag: 'chord-ocr',
  });
  if (!worker) {
    return {
      harmonies: [],
      detectedNotation: 'en',
      scannedClusters: 0,
      resolvedSearchBands,
    };
  }

  const tesseract = await import('tesseract.js');
  await worker.configure({
    tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
    preserve_interword_spaces: '0',
    tessedit_char_whitelist: CHORD_CHAR_WHITELIST,
  });

  const selectedEntries: Array<{
    sys: GuidedStaffSystem;
    box: TextCompBox;
    rawText: string;
    confidence: number;
    avgGap: number;
    parenthesized?: boolean;
  }> = [];
  let scannedClusters = 0;
  let budgetHit = false;

  for (const { sys, avgGap, rows } of rowsBySystem) {
    if (budgetHit) break;
    const hasManualBand = Boolean(options.searchBands?.[sys.id]);
    const scoredRows: ScoredRowCandidate[] = [];

    for (const row of rows) {
      if (budgetHit) break;
      const rowEntries: ScoredRowCandidate['entries'] = [];
      let chordHitCount = 0;
      let multiCharChordCount = 0;
      let fingeringCount = 0;
      let nonChordWordCount = 0;
      let confSum = 0;

      for (let tIdx = 0; tIdx < row.tokens.length; tIdx++) {
        if (
          scannedClusters >= MAX_CHORD_OCR_CLUSTERS ||
          (deadlineMs !== undefined && Date.now() >= deadlineMs)
        ) {
          budgetHit = true;
          break;
        }
        const box = row.tokens[tIdx];
        scannedClusters++;
        try {
          const pngBuf = cropClusterToPngBuffer(bin, width, height, box, 10, 2);
          const remainingMs =
            deadlineMs !== undefined ? Math.max(1500, Math.min(6000, deadlineMs - Date.now())) : 6000;
          const result = await worker.recognize(pngBuf, undefined, undefined, remainingMs);
          const rawOut = result.data.text ?? '';
          const text = normalizeChordOcrText(rawOut);
          const conf = Number(result.data.confidence ?? 0);
          if (!text) continue;

          if (isFingeringOrNoiseToken(text)) {
            fingeringCount++;
            continue;
          }

          if (conf < 38) continue;

          const parsed = parseChordSymbol(rawOut, options.notationMode ?? 'auto');
          if (parsed) {
            // Guard against tiny fingering marks (`-1`, `4`) occasionally misread as single letters
            const boxH = box.y1 - box.y0 + 1;
            const boxW = box.x1 - box.x0 + 1;
            const isTinySingleLetter =
              text.length === 1 && (boxH < avgGap * 1.15 || boxW < avgGap * 0.55);
            if (isTinySingleLetter && conf < 72) {
              fingeringCount++;
              continue;
            }

            // Detect detached enclosing outer parentheses `( Gm )` on the same text row
            const maxParenDist = Math.max(18, avgGap * 2.4);
            const prevTokenRight = tIdx > 0 ? row.tokens[tIdx - 1].x1 : -Infinity;
            const nextTokenLeft =
              tIdx < row.tokens.length - 1 ? row.tokens[tIdx + 1].x0 : Infinity;

            let leftParen: TextCompBox | null = null;
            let rightParen: TextCompBox | null = null;
            for (const p of row.parenBoxes) {
              const pH = p.y1 - p.y0 + 1;
              const vOverlap = Math.min(box.y1, p.y1) - Math.max(box.y0, p.y0);
              if (vOverlap < Math.min(boxH, pH) * 0.35) continue;
              const gapLeft = box.x0 - p.x1;
              if (gapLeft >= -2 && gapLeft <= maxParenDist && p.x0 > prevTokenRight - 2) {
                if (!leftParen || gapLeft < box.x0 - leftParen.x1) {
                  leftParen = p;
                }
              }
              const gapRight = p.x0 - box.x1;
              if (gapRight >= -2 && gapRight <= maxParenDist && p.x1 < nextTokenLeft + 2) {
                if (!rightParen || gapRight < rightParen.x0 - box.x1) {
                  rightParen = p;
                }
              }
            }

            const isParenthesized = Boolean(
              parsed.parenthesized || (leftParen && rightParen)
            );
            const effectiveBox: TextCompBox =
              leftParen && rightParen
                ? {
                    x0: leftParen.x0,
                    y0: Math.min(box.y0, leftParen.y0, rightParen.y0),
                    x1: rightParen.x1,
                    y1: Math.max(box.y1, leftParen.y1, rightParen.y1),
                    inkCount: box.inkCount + leftParen.inkCount + rightParen.inkCount,
                  }
                : box;

            chordHitCount++;
            if (text.length >= 2) multiCharChordCount++;
            confSum += conf;
            rowEntries.push({
              box: effectiveBox,
              rawText: isParenthesized && !parsed.rawText.startsWith('(')
                ? `(${parsed.rawText})`
                : parsed.rawText,
              confidence: conf,
              parenthesized: isParenthesized || undefined,
            });
          } else {
            nonChordWordCount++;
          }
        } catch {
          // Ignore single cluster OCR failure
        }
      }

      if (rowEntries.length === 0) continue;

      const avgConf = confSum / rowEntries.length;
      const heightBonus = Math.min(2.0, row.medianHeight / Math.max(8, avgGap));
      const score =
        chordHitCount * 4.0 +
        multiCharChordCount * 2.5 +
        (avgConf / 100) * 2.0 +
        heightBonus * 1.5 -
        fingeringCount * 2.5 -
        nonChordWordCount * 2.0;

      scoredRows.push({
        sys,
        row,
        avgGap,
        entries: rowEntries,
        score,
        chordHitCount,
        fingeringCount,
      });
    }

    if (scoredRows.length === 0) continue;

    if (hasManualBand) {
      // User explicitly narrowed the band: keep every valid chord row that isn't fingering-dominated
      for (const sr of scoredRows) {
        if (sr.chordHitCount > sr.fingeringCount || sr.score >= 3.0) {
          for (const e of sr.entries) {
            selectedEntries.push({ sys: sr.sys, avgGap: sr.avgGap, ...e });
          }
        }
      }
    } else {
      // Flexible auto mode: select the winning chord row per staff (e.g. `( Gm ) C7` beats `4 -1`)
      scoredRows.sort((a, b) => b.score - a.score);
      const best = scoredRows[0];
      if (best.score > 1.2) {
        for (const e of best.entries) {
          selectedEntries.push({ sys: best.sys, avgGap: best.avgGap, ...e });
        }
      }
    }
  }

  const effectiveMode: 'de' | 'en' =
    options.notationMode === 'de' || options.notationMode === 'en'
      ? options.notationMode
      : detectChordNotationMode(selectedEntries.map((c) => c.rawText));

  const harmonies: GuidedHarmonyItem[] = [];
  const noteheads = options.noteheads ?? [];
  const rests = options.rests ?? [];

  for (let i = 0; i < selectedEntries.length; i++) {
    const cand = selectedEntries[i];
    const parsed = parseChordSymbol(cand.rawText, effectiveMode);
    if (!parsed) continue;

    const cx = Math.round((cand.box.x0 + cand.box.x1) / 2);
    const anchorNoteId = findAnchorNoteId(cand.sys.id, cx, cand.avgGap, noteheads, rests);
    const isParen = Boolean(cand.parenthesized || parsed.parenthesized);
    harmonies.push({
      id: `harm-${cand.sys.id}-${i}-${cand.box.x0}`,
      systemId: cand.sys.id,
      x: cand.box.x0,
      y: cand.box.y0,
      width: cand.box.x1 - cand.box.x0,
      height: cand.box.y1 - cand.box.y0,
      rawText: isParen && !parsed.rawText.startsWith('(') ? `(${parsed.rawText})` : parsed.rawText,
      displayText: formatChordSymbol(
        { ...parsed, parenthesized: isParen },
        effectiveMode,
        'unicode'
      ),
      parenthesized: isParen || undefined,
      rootStep: parsed.rootStep,
      rootAlter: parsed.rootAlter,
      kind: parsed.kind,
      kindText: parsed.kindText,
      bassStep: parsed.bassStep,
      bassAlter: parsed.bassAlter,
      anchorNoteId,
      confidence: Math.round(cand.confidence),
      source: 'ocr',
    });
  }

  return {
    harmonies,
    detectedNotation: effectiveMode,
    scannedClusters,
    resolvedSearchBands,
  };
}
