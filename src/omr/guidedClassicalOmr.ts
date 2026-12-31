import crypto from 'node:crypto';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import type {
  ArcKind,
  ArcPlacement,
  BarlineKind,
  ClefType,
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
  NoteType,
  StemDirection,
  VoiceAssignment,
  VoiceNumber,
} from '../types/omr.ts';
import {
  deriveNoteType,
  getNoteheadStemX,
  getNoteheadVoices,
  getSystemGeometryAtX,
  getSystemVoiceCount,
  recomputeGuidedNoteheads,
  staffPosToPitch,
  staffPosToY,
  voicesToLegacyVoice,
  yToStaffPos,
} from '../utils/guidedScoreBuilder.ts';
import { noteTypeToBeats } from '../utils/musicXmlBuilder.ts';

interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

interface CachedSession {
  sessionId: string;
  filename: string;
  width: number;
  height: number;
  bin: Uint8Array;
  normalizedPngDataUrl: string;
  preprocessingInfo: string;
}

interface ComponentBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
}

const SESSION_CACHE = new Map<string, CachedSession>();
const MAX_CACHED_SESSIONS = 8;

function saveSession(entry: CachedSession): void {
  if (SESSION_CACHE.size >= MAX_CACHED_SESSIONS) {
    const oldestKey = SESSION_CACHE.keys().next().value;
    if (oldestKey) SESSION_CACHE.delete(oldestKey);
  }
  SESSION_CACHE.set(entry.sessionId, entry);
}

const MAX_IMAGE_BUFFER_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGE_DIMENSION = 12000;
const MAX_IMAGE_PIXELS = 40_000_000; // 40 MP

function assertSafePngDimensions(buffer: Buffer): void {
  if (buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Ungültige PNG-Datei (IHDR-Header fehlt).');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (
    width === 0 ||
    height === 0 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new Error('PNG-Bildauflösung überschreitet das Sicherheitslimit (max. 40 MP / 12000 px).');
  }
}

function decodeImageBuffer(buffer: Buffer, mimeType: string): DecodedImage {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_IMAGE_BUFFER_BYTES) {
    throw new Error('Bilddatei ist leer oder überschreitet das Limit von 25 MB.');
  }

  const isPng =
    mimeType === 'image/png' ||
    (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);

  if (isPng) {
    assertSafePngDimensions(buffer);
    const decoded = PNG.sync.read(buffer);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: new Uint8Array(decoded.data),
    };
  }

  const isJpeg =
    mimeType === 'image/jpeg' ||
    mimeType === 'image/jpg' ||
    (buffer[0] === 0xff && buffer[1] === 0xd8);

  if (isJpeg) {
    const jpegOpts = {
      useTArray: true,
      formatAsRGBA: true,
      maxResolutionInMP: 40,
      maxMemoryUsageInMB: 256,
    } as Parameters<typeof jpeg.decode>[1];
    const decoded = jpeg.decode(buffer, jpegOpts);
    if (
      decoded.width <= 0 ||
      decoded.height <= 0 ||
      decoded.width > MAX_IMAGE_DIMENSION ||
      decoded.height > MAX_IMAGE_DIMENSION ||
      decoded.width * decoded.height > MAX_IMAGE_PIXELS
    ) {
      throw new Error('JPEG-Bildauflösung überschreitet das Sicherheitslimit (max. 40 MP / 12000 px).');
    }
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.data,
    };
  }

  throw new Error(
    `Format ${mimeType} wird im Offline-Modus nur nach PNG/JPEG-Rasterung unterstützt.`
  );
}

function normalizeResolution(img: DecodedImage): DecodedImage {
  const maxWidth = 1600;
  if (img.width <= maxWidth) return img;
  const scale = maxWidth / img.width;
  const nw = maxWidth;
  const nh = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale));
      const si = (sy * img.width + sx) * 4;
      const di = (y * nw + x) * 4;
      out[di] = img.rgba[si];
      out[di + 1] = img.rgba[si + 1];
      out[di + 2] = img.rgba[si + 2];
      out[di + 3] = img.rgba[si + 3];
    }
  }
  return { width: nw, height: nh, rgba: out };
}

function toGrayscaleAndAdaptiveBin(img: DecodedImage): {
  bin: Uint8Array;
  otsuThreshold: number;
  usedAdaptive: boolean;
} {
  const { width, height, rgba } = img;
  const total = width * height;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3] / 255;
    const r = rgba[idx] * a + 255 * (1 - a);
    const g = rgba[idx + 1] * a + 255 * (1 - a);
    const b = rgba[idx + 2] * a + 255 * (1 - a);
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    gray[i] = lum;
    hist[lum]++;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumBg = 0;
  let weightBg = 0;
  let maxVar = -1;
  let otsu = 160;
  for (let t = 0; t < 256; t++) {
    weightBg += hist[t];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;
    sumBg += t * hist[t];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const betweenVar = weightBg * weightFg * (meanBg - meanFg) * (meanBg - meanFg);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      otsu = t;
    }
  }
  const otsuThreshold = Math.max(90, Math.min(215, otsu));

  const w1 = width + 1;
  const integ = new Float64Array(w1 * (height + 1));
  const integSq = new Float64Array(w1 * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const gOff = (y - 1) * width;
    const iOff = y * w1;
    const pOff = (y - 1) * w1;
    for (let x = 1; x <= width; x++) {
      const v = gray[gOff + x - 1];
      rowSum += v;
      rowSq += v * v;
      integ[iOff + x] = integ[pOff + x] + rowSum;
      integSq[iOff + x] = integSq[pOff + x] + rowSq;
    }
  }

  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const boxMean = (x0: number, y0: number, x1: number, y1: number) => {
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    const s =
      integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
    return s / area;
  };
  const qMeans = [
    boxMean(0, 0, halfW, halfH),
    boxMean(halfW, 0, width, halfH),
    boxMean(0, halfH, halfW, height),
    boxMean(halfW, halfH, width, height),
  ];
  const lightingSpread = Math.max(...qMeans) - Math.min(...qMeans);
  const usedAdaptive = lightingSpread > 14;

  const bin = new Uint8Array(total);
  if (!usedAdaptive) {
    for (let i = 0; i < total; i++) {
      bin[i] = gray[i] < otsuThreshold ? 1 : 0;
    }
    return { bin, otsuThreshold, usedAdaptive };
  }

  const rad = Math.max(18, Math.round(Math.min(width, height) * 0.025));
  const k = 0.22;
  const R = 128;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum =
        integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
      const sumSq =
        integSq[y1 * w1 + x1] -
        integSq[y0 * w1 + x1] -
        integSq[y1 * w1 + x0] +
        integSq[y0 * w1 + x0];
      const mean = sum / area;
      const variance = Math.max(0, sumSq / area - mean * mean);
      const std = Math.sqrt(variance);
      if (std < 6 && gray[y * width + x] > otsuThreshold - 20) {
        bin[y * width + x] = 0;
      } else {
        const localThresh = mean * (1 + k * (std / R - 1));
        bin[y * width + x] = gray[y * width + x] < localThresh ? 1 : 0;
      }
    }
  }

  return { bin, otsuThreshold, usedAdaptive };
}

function estimateAndCorrectSkewWithRgba(
  bin: Uint8Array,
  rgba: Uint8Array,
  width: number,
  height: number
): { bin: Uint8Array; rgba: Uint8Array; angleDeg: number } {
  const step = width > 900 ? 2 : 1;
  const cx = width / 2;
  const cy = height / 2;

  let bestAngle = 0;
  let bestEnergy = -1;

  for (let deg = -4.0; deg <= 4.001; deg += 0.25) {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const proj = new Int32Array(height);

    for (let y = 0; y < height; y += step) {
      const off = y * width;
      const dy = y - cy;
      for (let x = 0; x < width; x += step) {
        if (bin[off + x] === 1) {
          const ry = Math.round((x - cx) * sinA + dy * cosA + cy);
          if (ry >= 0 && ry < height) proj[ry]++;
        }
      }
    }

    let energy = 0;
    for (let y = 0; y < height; y++) {
      energy += proj[y] * proj[y];
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      bestAngle = deg;
    }
  }

  if (Math.abs(bestAngle) < 0.3) {
    return { bin, rgba, angleDeg: 0 };
  }

  const rotatedBin = new Uint8Array(width * height);
  const rotatedRgba = new Uint8Array(width * height * 4);
  rotatedRgba.fill(255);

  const rad = (-bestAngle * Math.PI) / 180;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);

  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const dstOff = y * width;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const sx = Math.round(dx * cosA - dy * sinA + cx);
      const sy = Math.round(dx * sinA + dy * cosA + cy);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        const srcIdx = sy * width + sx;
        rotatedBin[dstOff + x] = bin[srcIdx];
        const s4 = srcIdx * 4;
        const d4 = (dstOff + x) * 4;
        rotatedRgba[d4] = rgba[s4];
        rotatedRgba[d4 + 1] = rgba[s4 + 1];
        rotatedRgba[d4 + 2] = rgba[s4 + 2];
        rotatedRgba[d4 + 3] = rgba[s4 + 3];
      }
    }
  }

  return { bin: rotatedBin, rgba: rotatedRgba, angleDeg: -bestAngle };
}

function encodeRgbaToPngDataUrl(rgba: Uint8Array, width: number, height: number): string {
  const png = new PNG({ width, height });
  png.data.set(rgba);
  const buf = PNG.sync.write(png);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function detectInitialStaffSystems(
  bin: Uint8Array,
  width: number,
  height: number
): GuidedStaffSystem[] {
  const rowCounts = new Int32Array(height);
  for (let y = 0; y < height; y++) {
    let count = 0;
    const offset = y * width;
    for (let x = 0; x < width; x++) count += bin[offset + x];
    rowCounts[y] = count;
  }

  const maxRowCount = Math.max(...rowCounts, 1);
  const lineMinPixels = Math.max(width * 0.24, maxRowCount * 0.42);

  const linePeaks: { center: number; thickness: number }[] = [];
  let y = 0;
  while (y < height) {
    if (rowCounts[y] >= lineMinPixels) {
      const start = y;
      let weightedSum = 0;
      let weightTotal = 0;
      while (y < height && rowCounts[y] >= lineMinPixels * 0.65) {
        weightedSum += y * rowCounts[y];
        weightTotal += rowCounts[y];
        y++;
      }
      const thickness = y - start;
      if (thickness <= 9) {
        linePeaks.push({
          center: Math.round(weightedSum / Math.max(1, weightTotal)),
          thickness,
        });
      }
    } else {
      y++;
    }
  }

  const systems: GuidedStaffSystem[] = [];
  let i = 0;
  while (i + 4 < linePeaks.length) {
    const c = linePeaks.slice(i, i + 5).map((p) => p.center);
    const diffs = [c[1] - c[0], c[2] - c[1], c[3] - c[2], c[4] - c[3]];
    const avgGap = diffs.reduce((a, b) => a + b, 0) / 4;
    const validGap = avgGap >= 5 && avgGap <= 45;
    const uniform = diffs.every((d) => Math.abs(d - avgGap) <= Math.max(2.5, avgGap * 0.25));

    if (validGap && uniform) {
      const avgThick =
        linePeaks.slice(i, i + 5).reduce((a, b) => a + b.thickness, 0) / 5;

      const tolY = avgGap >= 7 ? 2 : 1;
      const lineHits = new Uint8Array(width);
      for (let x = 0; x < width; x++) {
        let hits = 0;
        for (const ly of c) {
          for (let dy = -tolY; dy <= tolY; dy++) {
            const yy = ly + dy;
            if (yy >= 0 && yy < height && bin[yy * width + x] === 1) {
              hits++;
              break;
            }
          }
        }
        lineHits[x] = hits;
      }

      let rawLeftX = width - 1;
      let rightX = 0;
      for (let x = 0; x < width; x++) {
        if (lineHits[x] >= 3) {
          if (x < rawLeftX) rawLeftX = x;
          if (x > rightX) rightX = x;
        }
      }

      // Anchor leftX where the continuous 5-line staff actually begins so detached
      // left brackets `[`, curly piano braces `{`, and instrument names are excluded.
      const sustainWin = Math.max(16, Math.min(48, Math.round(avgGap * 2.2)));
      let leftX = rawLeftX;
      if (rightX - rawLeftX > sustainWin * 2) {
        let coreStart = -1;
        for (let x = rawLeftX; x <= rightX - sustainWin; x++) {
          if (lineHits[x] < 4) continue;
          let strongCols = 0;
          let gapRun = 0;
          let maxGapRun = 0;
          for (let k = 0; k < sustainWin; k++) {
            const h = lineHits[x + k];
            if (h >= 4) strongCols++;
            if (h <= 2) {
              gapRun++;
              if (gapRun > maxGapRun) maxGapRun = gapRun;
            } else {
              gapRun = 0;
            }
          }
          if (strongCols >= Math.ceil(sustainWin * 0.85) && maxGapRun <= 1) {
            coreStart = x;
            break;
          }
        }
        if (coreStart >= 0) {
          let lx = coreStart;
          const maxBack = Math.max(4, Math.round(avgThick * 2 + 4));
          while (lx > rawLeftX && coreStart - lx < maxBack && lineHits[lx - 1] >= 3) {
            lx--;
          }
          leftX = lx;
        }
      }

      if (rightX - leftX > width * 0.2) {
        systems.push({
          id: `sys-${systems.length + 1}`,
          leftX,
          rightX,
          leftTopY: c[0],
          leftBottomY: c[4],
          rightTopY: c[0],
          rightBottomY: c[4],
          lineThickness: Math.max(1, avgThick),
        });
      }
      i += 5;
    } else {
      i += 1;
    }
  }

  return detectSystemAccolades(bin, width, height, systems);
}

function detectSystemAccolades(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[]
): GuidedStaffSystem[] {
  if (systems.length === 0) return systems;
  const sorted = [...systems].sort((a, b) => a.leftTopY - b.leftTopY);

  const hasColumnInk = (xCenter: number, y: number, halfTol = 1): boolean => {
    if (y < 0 || y >= height) return false;
    const rowOff = y * width;
    for (let dx = -halfTol; dx <= halfTol; dx++) {
      const xx = xCenter + dx;
      if (xx >= 0 && xx < width && bin[rowOff + xx] === 1) return true;
    }
    return false;
  };

  const hasVerticalSpanCoverage = (
    xMin: number,
    xMax: number,
    yStart: number,
    yEnd: number,
    minCoverage: number
  ): number => {
    const ys = Math.max(0, Math.round(yStart));
    const ye = Math.min(height - 1, Math.round(yEnd));
    const total = ye - ys + 1;
    if (total < 6) return 0;

    let bestRatio = 0;
    const xs = Math.max(0, Math.floor(xMin));
    const xe = Math.min(width - 1, Math.ceil(xMax));
    for (let x = xs; x <= xe; x++) {
      let hits = 0;
      for (let y = ys; y <= ye; y++) {
        if (hasColumnInk(x, y, 1)) hits++;
      }
      const ratio = hits / total;
      if (ratio > bestRatio) bestRatio = ratio;
      if (bestRatio >= minCoverage) return bestRatio;
    }
    return bestRatio;
  };

  const detectGrandStaffBraceBetween = (
    prev: GuidedStaffSystem,
    curr: GuidedStaffSystem,
    avgGap: number
  ): boolean => {
    const xBase = Math.min(prev.leftX, curr.leftX);
    const searchRight = Math.max(0, Math.floor(xBase - Math.max(2, avgGap * 0.2)));
    const searchLeft = Math.max(0, Math.floor(xBase - Math.max(24, avgGap * 2.8)));
    if (searchRight - searchLeft < 6) return false;

    const topY = Math.max(0, Math.round(prev.leftTopY));
    const botY = Math.min(height - 1, Math.round(curr.leftBottomY));
    const span = botY - topY;
    if (span < 30) return false;

    const leftmostInkInBand = (y0: number, y1: number): number | null => {
      const ys = Math.max(topY, Math.round(y0));
      const ye = Math.min(botY, Math.round(y1));
      let minX: number | null = null;
      for (let y = ys; y <= ye; y++) {
        const rowOff = y * width;
        for (let x = searchLeft; x <= searchRight; x++) {
          if (bin[rowOff + x] === 1) {
            if (minX === null || x < minX) minX = x;
            break;
          }
        }
      }
      return minX;
    };

    const midY = (prev.leftBottomY + curr.leftTopY) / 2;
    const bandHalf = Math.max(4, avgGap * 0.6);
    const topQ = leftmostInkInBand(topY + span * 0.12, topY + span * 0.32);
    const botQ = leftmostInkInBand(botY - span * 0.32, botY - span * 0.12);
    const midX = leftmostInkInBand(midY - bandHalf, midY + bandHalf);

    if (topQ === null || botQ === null || midX === null) return false;

    // A curly brace `{` protrudes furthest left right near the vertical center between both staves
    const topBulge = topQ - midX;
    const botBulge = botQ - midX;
    const minBulge = Math.max(3, avgGap * 0.35);
    return topBulge >= minBulge && botBulge >= minBulge && Math.abs(topQ - botQ) <= Math.max(6, avgGap * 0.85);
  };

  const hasStraightOuterBracketBetween = (
    prev: GuidedStaffSystem,
    curr: GuidedStaffSystem,
    avgGap: number
  ): boolean => {
    const xMinBase = Math.min(prev.leftX, curr.leftX);
    const searchRight = Math.max(0, Math.floor(xMinBase - Math.max(3, avgGap * 0.25)));
    const searchLeft = Math.max(0, Math.floor(xMinBase - Math.max(28, avgGap * 3.0)));
    if (searchRight <= searchLeft) return false;

    const pTop = Math.max(0, Math.round(prev.leftTopY + 2));
    const pBot = Math.min(height - 1, Math.round(prev.leftBottomY - 2));
    const gTop = Math.max(0, Math.round(prev.leftBottomY + 2));
    const gBot = Math.min(height - 1, Math.round(curr.leftTopY - 2));
    const cTop = Math.max(0, Math.round(curr.leftTopY + 2));
    const cBot = Math.min(height - 1, Math.round(curr.leftBottomY - 2));
    if (pBot - pTop < 6 || cBot - cTop < 6) return false;

    const colCoverage = (x: number, ys: number, ye: number): number => {
      const len = ye - ys + 1;
      if (len <= 0) return 1;
      let hits = 0;
      for (let y = ys; y <= ye; y++) {
        if (hasColumnInk(x, y, 0)) hits++;
      }
      return hits / len;
    };

    // Require one straight vertical column strictly left of the thin system spine
    // to continuously span prev staff, inter-staff gap, and curr staff.
    // Also verify it is separated from the thin system barline by whitespace
    // (or is a distinct thick bracket bar), preventing curved `{` braces or
    // instrument-name text from triggering false brackets.
    for (let x = searchLeft; x <= searchRight; x++) {
      if (colCoverage(x, gTop, gBot) < 0.85) continue;
      if (colCoverage(x, pTop, pBot) < 0.85) continue;
      if (colCoverage(x, cTop, cBot) < 0.85) continue;

      // Ensure there is a whitespace gap column (or lower ink density) between
      // this outer bracket bar and the inner thin system spine at xMinBase.
      let separatedFromSpine = false;
      const spineCheckEnd = Math.min(width - 1, Math.floor(xMinBase) - 1);
      for (let gx = x + 1; gx <= spineCheckEnd; gx++) {
        if (colCoverage(gx, gTop, gBot) < 0.35) {
          separatedFromSpine = true;
          break;
        }
      }
      if (!separatedFromSpine) continue;

      return true;
    }

    return false;
  };

  // Detect adjacent links: connected[k] means sorted[k] and sorted[k+1] belong to the same accolade
  const connected: boolean[] = [];
  const pairIsBrace: boolean[] = [];
  const pairIsBracket: boolean[] = [];

  for (let k = 0; k < sorted.length - 1; k++) {
    const prev = sorted[k];
    const curr = sorted[k + 1];
    const prevGap = Math.max(5, (prev.leftBottomY - prev.leftTopY) / 4);
    const currGap = Math.max(5, (curr.leftBottomY - curr.leftTopY) / 4);
    const avgGap = (prevGap + currGap) / 2;
    const verticalSpace = curr.leftTopY - prev.leftBottomY;
    const leftDiff = Math.abs(prev.leftX - curr.leftX);

    if (verticalSpace < 4 || verticalSpace > Math.max(420, avgGap * 28) || leftDiff > Math.max(48, avgGap * 4.5)) {
      connected.push(false);
      pairIsBrace.push(false);
      pairIsBracket.push(false);
      continue;
    }

    const xMinBase = Math.min(prev.leftX, curr.leftX);
    const xMaxBase = Math.max(prev.leftX, curr.leftX);
    // Thin engraved system barline connecting all staves in an accolade along the left edge
    const spineRatio = hasVerticalSpanCoverage(
      xMinBase - Math.max(14, avgGap * 1.4),
      xMaxBase + Math.max(8, avgGap * 0.65),
      prev.leftBottomY + 2,
      curr.leftTopY - 2,
      0.82
    );
    const isBrace = detectGrandStaffBraceBetween(prev, curr, avgGap);
    const isBracket = !isBrace && hasStraightOuterBracketBetween(prev, curr, avgGap);
    const isLinked = spineRatio >= 0.78 || isBracket || isBrace;

    connected.push(isLinked);
    pairIsBrace.push(isBrace);
    pairIsBracket.push(isBracket);
  }

  let accoladeIndex = 1;
  let trackIndex = 1;
  let grandStaffSeq = 1;
  const result: GuidedStaffSystem[] = [];

  for (let k = 0; k < sorted.length; k++) {
    const sys = sorted[k];
    const linkedPrev = k > 0 && connected[k - 1];

    if (k > 0 && !linkedPrev) {
      accoladeIndex += 1;
      trackIndex = 1;
    } else if (linkedPrev) {
      trackIndex += 1;
    }

    const bracePrev = k > 0 && pairIsBrace[k - 1];
    const braceNext = k < sorted.length - 1 && pairIsBrace[k];
    const bracketPrev = k > 0 && pairIsBracket[k - 1];
    const bracketNext = k < sorted.length - 1 && pairIsBracket[k];

    let grandStaffGroupId: string | undefined;
    if (bracePrev && result[k - 1]?.grandStaffGroupId) {
      grandStaffGroupId = result[k - 1].grandStaffGroupId;
    } else if (braceNext) {
      grandStaffGroupId = `gs-${accoladeIndex}-${grandStaffSeq++}`;
    }

    result.push({
      ...sys,
      accoladeIndex,
      trackIndex,
      staffGroupType: grandStaffGroupId
        ? 'grand-staff'
        : bracketPrev || bracketNext
          ? 'bracket'
          : 'single',
      grandStaffGroupId,
    });
  }

  return result;
}

function removeStaffLinesForGuidedSystems(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[]
): Uint8Array {
  const cleaned = new Uint8Array(bin);

  for (const sys of systems) {
    const maxRun = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.15));
    const x0 = Math.max(0, Math.round(sys.leftX));
    const x1 = Math.min(width - 1, Math.round(sys.rightX));

    for (let x = x0; x <= x1; x++) {
      const { lines } = getSystemGeometryAtX(sys, x);
      for (const lyFloat of lines) {
        let localY = Math.round(lyFloat);
        if (localY < 0 || localY >= height) continue;

        if (cleaned[localY * width + x] === 0) {
          if (localY > 0 && cleaned[(localY - 1) * width + x] === 1) localY--;
          else if (localY + 1 < height && cleaned[(localY + 1) * width + x] === 1) localY++;
          else continue;
        }

        let top = localY;
        while (top > 0 && cleaned[(top - 1) * width + x] === 1 && localY - top < maxRun + 2) {
          top--;
        }
        let bottom = localY;
        while (
          bottom < height - 1 &&
          cleaned[(bottom + 1) * width + x] === 1 &&
          bottom - localY < maxRun + 2
        ) {
          bottom++;
        }

        if (bottom - top + 1 <= maxRun) {
          for (let yy = top; yy <= bottom; yy++) {
            cleaned[yy * width + x] = 0;
          }
        }
      }
    }
  }

  return cleaned;
}

function countRegionInk(
  img: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { ink: number; total: number } {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.min(height - 1, Math.ceil(y1));
  let ink = 0;
  let total = 0;
  for (let y = ys; y <= ye; y++) {
    const off = y * width;
    for (let x = xs; x <= xe; x++) {
      ink += img[off + x];
      total++;
    }
  }
  return { ink, total };
}

function findHeaderClusters(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  maxSearchX: number
): ComponentBox[] {
  const startGeom = getSystemGeometryAtX(sys, sys.leftX);
  const y0 = Math.max(0, Math.floor(startGeom.topY - startGeom.lineGap * 1.6));
  const y1 = Math.min(height - 1, Math.ceil(startGeom.bottomY + startGeom.lineGap * 1.6));
  const xStart = Math.max(0, Math.min(width - 1, Math.round(sys.leftX) + 3));
  const xEnd = Math.min(maxSearchX, Math.round(sys.leftX + startGeom.lineGap * 16));

  const clusters: ComponentBox[] = [];
  let x = xStart;
  while (x < xEnd) {
    let colInk = 0;
    let minY = y1;
    let maxY = y0;
    for (let y = y0; y <= y1; y++) {
      if (noStaff[y * width + x] === 1) {
        colInk++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    if (colInk >= 2) {
      const cMinX = x;
      let cMaxX = x;
      let cMinY = minY;
      let cMaxY = maxY;
      let area = colInk;
      let gap = 0;
      x++;

      while (x < xEnd && gap <= 2) {
        let ink = 0;
        let lMinY = y1;
        let lMaxY = y0;
        for (let y = y0; y <= y1; y++) {
          if (noStaff[y * width + x] === 1) {
            ink++;
            if (y < lMinY) lMinY = y;
            if (y > lMaxY) lMaxY = y;
          }
        }
        if (ink >= 1) {
          cMaxX = x;
          if (lMinY < cMinY) cMinY = lMinY;
          if (lMaxY > cMaxY) cMaxY = lMaxY;
          area += ink;
          gap = 0;
        } else {
          gap++;
        }
        x++;
      }

      if (area >= 12 && cMaxX - cMinX >= 2) {
        clusters.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, area });
      }
    } else {
      x++;
    }
  }
  return clusters;
}

interface RepeatDotScore {
  valid: boolean;
  relaxedValid: boolean;
  score: number;
}

function measureBandInkAndCentroidX(
  noStaff: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { ink: number; total: number; ratio: number; centroidX: number } {
  const ix0 = Math.max(0, Math.floor(x0));
  const ix1 = Math.min(width - 1, Math.ceil(x1));
  const iy0 = Math.max(0, Math.floor(y0));
  const iy1 = Math.min(height - 1, Math.ceil(y1));
  let ink = 0;
  let total = 0;
  let sumX = 0;
  for (let y = iy0; y <= iy1; y++) {
    const off = y * width;
    for (let x = ix0; x <= ix1; x++) {
      total++;
      if (noStaff[off + x] === 1) {
        ink++;
        sumX += x;
      }
    }
  }
  return {
    ink,
    total,
    ratio: total > 0 ? ink / total : 0,
    centroidX: ink > 0 ? sumX / ink : (ix0 + ix1) / 2,
  };
}

function scoreRepeatDots(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  edgeX: number,
  side: 'left' | 'right'
): RepeatDotScore {
  const geom = getSystemGeometryAtX(sys, edgeX);
  const g = geom.lineGap;
  const innerPad = Math.max(1.5, g * 0.16);
  const outerSpan = g * 1.15;
  const x0 = side === 'right' ? edgeX + innerPad : edgeX - outerSpan;
  const x1 = side === 'right' ? edgeX + outerSpan : edgeX - innerPad;

  // Repeat dots sit strictly in space 2 (lines 1..2) and space 3 (lines 2..3),
  // while space 1 (lines 0..1) and space 4 (lines 3..4) remain mostly clear.
  const dot1 = measureBandInkAndCentroidX(
    noStaff,
    width,
    height,
    x0,
    geom.lines[1] + g * 0.18,
    x1,
    geom.lines[2] - g * 0.18
  );
  const dot2 = measureBandInkAndCentroidX(
    noStaff,
    width,
    height,
    x0,
    geom.lines[2] + g * 0.18,
    x1,
    geom.lines[3] - g * 0.18
  );
  const outerTop = countRegionInk(
    noStaff,
    width,
    height,
    x0,
    geom.lines[0] + g * 0.18,
    x1,
    geom.lines[1] - g * 0.18
  );
  const outerBot = countRegionInk(
    noStaff,
    width,
    height,
    x0,
    geom.lines[3] + g * 0.18,
    x1,
    geom.lines[4] - g * 0.18
  );

  const topR = outerTop.total > 0 ? outerTop.ink / outerTop.total : 0;
  const botR = outerBot.total > 0 ? outerBot.ink / outerBot.total : 0;
  const xDiff = dot1.ink > 0 && dot2.ink > 0 ? Math.abs(dot1.centroidX - dot2.centroidX) : g;

  // Guard against multi-measure full-bar rests (vertical end-cap serif connected across
  // middle staff line 2 to a thick horizontal H-bar extending further into the measure).
  const bridgePad = Math.max(2, Math.round(g * 0.28));
  const midY0 = Math.max(0, Math.round(geom.lines[2] - bridgePad));
  const midY1 = Math.min(height - 1, Math.round(geom.lines[2] + bridgePad));
  const roiX0 = Math.max(0, Math.floor(x0));
  const roiX1 = Math.min(width - 1, Math.ceil(x1));
  let hasVerticalBridge = false;
  for (let x = roiX0; x <= roiX1; x++) {
    let bridgeInk = 0;
    let bridgeTotal = 0;
    for (let y = midY0; y <= midY1; y++) {
      bridgeTotal++;
      if (noStaff[y * width + x] === 1) bridgeInk++;
    }
    if (bridgeTotal > 0 && bridgeInk / bridgeTotal >= 0.85) {
      hasVerticalBridge = true;
      break;
    }
  }

  // Also check if a solid thick horizontal bar runs along line 2 right through the outer
  // edge of the dot ROI and continues into the measure (even if the vertical serif is thin).
  const contX0 = Math.max(0, Math.floor(side === 'right' ? edgeX + g * 0.85 : edgeX - g * 2.1));
  const contX1 = Math.min(width - 1, Math.ceil(side === 'right' ? edgeX + g * 2.1 : edgeX - g * 0.85));
  const barY0 = Math.max(0, Math.round(geom.lines[2] - g * 0.34));
  const barY1 = Math.min(height - 1, Math.round(geom.lines[2] + g * 0.34));
  let contCols = 0;
  let contBarCols = 0;
  for (let x = contX0; x <= contX1; x++) {
    contCols++;
    let hit = false;
    for (let y = barY0; y <= barY1; y++) {
      if (noStaff[y * width + x] === 1) {
        hit = true;
        break;
      }
    }
    if (hit) contBarCols++;
  }
  const hasHorizontalRestBar =
    contCols >= 4 && contBarCols / contCols >= 0.8 && topR < 0.2 && botR < 0.2;

  const isMultiMeasureRest = hasVerticalBridge || hasHorizontalRestBar;
  const valid =
    !isMultiMeasureRest &&
    dot1.ratio >= 0.12 &&
    dot1.ink >= 4 &&
    dot2.ratio >= 0.12 &&
    dot2.ink >= 4 &&
    topR < 0.28 &&
    botR < 0.28 &&
    xDiff <= g * 0.45;
  const relaxedValid =
    !isMultiMeasureRest &&
    dot1.ratio >= 0.08 &&
    dot1.ink >= 3 &&
    dot2.ratio >= 0.08 &&
    dot2.ink >= 3 &&
    topR < 0.35 &&
    botR < 0.35 &&
    xDiff <= g * 0.55;
  const score =
    Math.min(dot1.ratio, dot2.ratio) * 1.4 +
    (dot1.ratio + dot2.ratio) * 0.5 -
    (topR + botR) * 1.2 -
    Math.min(0.5, xDiff / Math.max(1, g));

  return { valid, relaxedValid, score };
}

interface BarRunCandidate {
  sx: number;
  ex: number;
  centerX: number;
  width: number;
}

function hasFullStaffSpanOnNoStaff(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  run: BarRunCandidate
): boolean {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const x0 = Math.max(0, run.sx - 1);
  const x1 = Math.min(width - 1, run.ex + 1);

  const rowHasInk = (y: number): boolean => {
    const off = y * width;
    for (let x = x0; x <= x1; x++) {
      if (noStaff[off + x] === 1) return true;
    }
    return false;
  };

  let minSpaceRatio = 1;
  let sumSpaceRatio = 0;
  const pad = Math.max(1, Math.round(g * 0.14));

  for (let i = 0; i < 4; i++) {
    const yA = Math.max(0, Math.round(geom.lines[i] + pad));
    const yB = Math.min(height - 1, Math.round(geom.lines[i + 1] - pad));
    let rows = 0;
    let inkRows = 0;
    for (let y = yA; y <= yB; y++) {
      rows++;
      if (rowHasInk(y)) inkRows++;
    }
    const ratio = rows > 0 ? inkRows / rows : 0;
    if (ratio < minSpaceRatio) minSpaceRatio = ratio;
    sumSpaceRatio += ratio;
  }

  const anchorSpan = Math.max(3, Math.round(g * 0.55));
  const topA = Math.max(0, Math.round(geom.lines[0] + 1));
  const topB = Math.min(height - 1, Math.round(geom.lines[0] + anchorSpan));
  let topRows = 0;
  let topInk = 0;
  for (let y = topA; y <= topB; y++) {
    topRows++;
    if (rowHasInk(y)) topInk++;
  }
  const topAnchorRatio = topRows > 0 ? topInk / topRows : 0;

  const botA = Math.max(0, Math.round(geom.lines[4] - anchorSpan));
  const botB = Math.min(height - 1, Math.round(geom.lines[4] - 1));
  let botRows = 0;
  let botInk = 0;
  for (let y = botA; y <= botB; y++) {
    botRows++;
    if (rowHasInk(y)) botInk++;
  }
  const botAnchorRatio = botRows > 0 ? botInk / botRows : 0;

  return (
    minSpaceRatio >= 0.56 &&
    sumSpaceRatio / 4 >= 0.78 &&
    topAnchorRatio >= 0.42 &&
    botAnchorRatio >= 0.42
  );
}

function hasAttachedNoteheadToBarRun(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  run: BarRunCandidate,
  allRuns: BarRunCandidate[]
): boolean {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const rx = Math.max(3.0, g * 0.5);
  const ry = Math.max(2.4, g * 0.38);
  const yScan0 = Math.max(Math.ceil(ry) + 2, Math.floor(geom.topY - g * 1.6));
  const yScan1 = Math.min(height - Math.ceil(ry) - 2, Math.ceil(geom.bottomY + g * 1.6));
  const yStep = g >= 18 ? 2 : 1;

  for (const side of ['left', 'right'] as const) {
    // Repeat dots are smaller than noteheads, and repeat signs never carry a stem-fused notehead
    const bridgeX0 = side === 'left' ? Math.max(0, run.sx - 2) : Math.min(width - 1, run.ex + 1);
    const bridgeX1 = side === 'left' ? Math.max(0, run.sx - 1) : Math.min(width - 1, run.ex + 2);
    const cxMin =
      side === 'left' ? Math.round(run.sx - rx * 1.55) : Math.round(run.ex + rx * 0.6);
    const cxMax =
      side === 'left' ? Math.round(run.sx - rx * 0.6) : Math.round(run.ex + rx * 1.55);

    const xLo = Math.max(Math.ceil(rx) + 2, cxMin);
    const xHi = Math.min(width - Math.ceil(rx) - 2, cxMax);

    for (let cx = xLo; cx <= xHi; cx++) {
      const hitsOtherBar = allRuns.some(
        (other) => other !== run && cx >= other.sx - 2 && cx <= other.ex + 2
      );
      if (hitsOtherBar) continue;

      for (let cy = yScan0; cy <= yScan1; cy += yStep) {
        const bridge = countRegionInk(
          noStaff,
          width,
          height,
          bridgeX0,
          cy - ry * 0.65,
          bridgeX1,
          cy + ry * 0.65
        );
        const bridgeRatio = bridge.total > 0 ? bridge.ink / bridge.total : 0;
        if (bridgeRatio < 0.42) continue;

        let innerInk = 0;
        let innerTotal = 0;
        let ringInk = 0;
        let ringTotal = 0;
        const xMin = Math.floor(cx - rx);
        const xMax = Math.ceil(cx + rx);
        const yMin = Math.floor(cy - ry);
        const yMax = Math.ceil(cy + ry);

        for (let y = yMin; y <= yMax; y++) {
          const dy = (y - cy) / ry;
          const off = y * width;
          for (let x = xMin; x <= xMax; x++) {
            const dx = (x - cx) / rx;
            const distSq = dx * dx + dy * dy;
            if (distSq <= 1.05) {
              const val = noStaff[off + x];
              if (distSq <= 0.24) {
                innerInk += val;
                innerTotal++;
              } else {
                ringInk += val;
                ringTotal++;
              }
            }
          }
        }

        if (innerTotal === 0 || ringTotal === 0) continue;
        const innerRatio = innerInk / innerTotal;
        const ringRatio = ringInk / ringTotal;
        const fullRatio = (innerInk + ringInk) / (innerTotal + ringTotal);

        // Must be vertically bounded on at least one side so an adjacent vertical barline cannot match
        const above = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.42,
          cy - ry * 2.2,
          cx + rx * 0.42,
          cy - ry * 1.2
        );
        const below = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.42,
          cy + ry * 1.2,
          cx + rx * 0.42,
          cy + ry * 2.2
        );
        const aboveR = above.total > 0 ? above.ink / above.total : 0;
        const belowR = below.total > 0 ? below.ink / below.total : 0;
        if (aboveR >= 0.58 && belowR >= 0.58) continue;

        if (innerRatio >= 0.6 && fullRatio >= 0.52) {
          return true;
        }

        if (innerRatio <= 0.36 && ringRatio >= 0.34) {
          const topArc = countRegionInk(
            noStaff,
            width,
            height,
            cx - rx * 0.6,
            cy - ry * 1.1,
            cx + rx * 0.6,
            cy - ry * 0.25
          );
          const botArc = countRegionInk(
            noStaff,
            width,
            height,
            cx - rx * 0.6,
            cy + ry * 0.25,
            cx + rx * 0.6,
            cy + ry * 1.1
          );
          const topR = topArc.total > 0 ? topArc.ink / topArc.total : 0;
          const botR = botArc.total > 0 ? botArc.ink / botArc.total : 0;
          if (topR >= 0.16 && botR >= 0.16) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

function hasAttachedBeamToBarRun(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  run: BarRunCandidate,
  allRuns: BarRunCandidate[]
): boolean {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const minBeamH = Math.max(3, Math.round(g * 0.28));
  const maxBeamH = Math.max(minBeamH + 2, Math.round(g * 1.05));
  const traceCols = Math.max(7, Math.round(g * 0.95));

  const zones: [number, number][] = [
    [
      Math.max(0, Math.floor(geom.topY - g * 2.4)),
      Math.min(height - 1, Math.ceil(geom.topY + g * 1.0)),
    ],
    [
      Math.max(0, Math.floor(geom.bottomY - g * 1.0)),
      Math.min(height - 1, Math.ceil(geom.bottomY + g * 2.4)),
    ],
  ];

  for (const side of ['left', 'right'] as const) {
    const dir = side === 'left' ? -1 : 1;
    const startX = side === 'left' ? run.sx - 1 : run.ex + 1;
    if (startX < 0 || startX >= width) continue;

    const otherNearby = allRuns.some(
      (other) =>
        other !== run &&
        (side === 'left'
          ? other.ex >= run.sx - traceCols - 2 && other.ex < run.sx
          : other.sx <= run.ex + traceCols + 2 && other.sx > run.ex)
    );
    if (otherNearby) continue;

    for (const [zTop, zBot] of zones) {
      let y = zTop;
      while (y <= zBot) {
        if (noStaff[y * width + startX] === 1) {
          const rTop = y;
          while (y <= zBot && noStaff[y * width + startX] === 1) y++;
          const rBot = y - 1;
          const h = rBot - rTop + 1;
          if (h >= minBeamH && h <= maxBeamH) {
            let curYMid = (rTop + rBot) / 2;
            let matchedCols = 1;
            const maxStepDy = Math.max(2, Math.round(g * 0.25));

            for (let step = 1; step < traceCols; step++) {
              const cx = startX + dir * step;
              if (cx < 0 || cx >= width) break;
              const s0 = Math.max(0, Math.floor(curYMid - maxBeamH * 0.65 - maxStepDy));
              const s1 = Math.min(height - 1, Math.ceil(curYMid + maxBeamH * 0.65 + maxStepDy));
              let foundMid: number | null = null;
              let bestDist = Infinity;
              let sy = s0;
              while (sy <= s1) {
                if (noStaff[sy * width + cx] === 1) {
                  const srTop = sy;
                  while (sy <= s1 && noStaff[sy * width + cx] === 1) sy++;
                  const srBot = sy - 1;
                  const sh = srBot - srTop + 1;
                  const sMid = (srTop + srBot) / 2;
                  const d = Math.abs(sMid - curYMid);
                  if (sh >= minBeamH - 1 && sh <= maxBeamH && d < bestDist) {
                    bestDist = d;
                    foundMid = sMid;
                  }
                } else {
                  sy++;
                }
              }
              if (foundMid !== null) {
                curYMid = foundMid;
                matchedCols++;
              } else {
                break;
              }
            }

            if (matchedCols >= traceCols) {
              return true;
            }
          }
        } else {
          y++;
        }
      }
    }
  }

  return false;
}

export function detectGuidedStep2Barlines(
  session: CachedSession,
  systems: GuidedStaffSystem[]
): GuidedBarline[] {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const allBars: GuidedBarline[] = [];

  for (const sys of systems) {
    const xStart = Math.max(0, Math.round(sys.leftX));
    const xEnd = Math.min(width - 1, Math.round(sys.rightX));
    const candidateRuns: BarRunCandidate[] = [];

    const colHits: number[] = [];
    for (let x = xStart; x <= xEnd; x++) {
      const geom = getSystemGeometryAtX(sys, x);
      const yTop = Math.max(0, Math.round(geom.topY));
      const yBot = Math.min(height - 1, Math.round(geom.bottomY));
      const staffHeight = Math.max(1, yBot - yTop);

      let ink = 0;
      let longestRun = 0;
      let currentRun = 0;
      let gap = 0;
      for (let y = yTop; y <= yBot; y++) {
        const hasInk =
          bin[y * width + x] === 1 ||
          (x > 0 && bin[y * width + x - 1] === 1) ||
          (x + 1 < width && bin[y * width + x + 1] === 1);
        if (hasInk) {
          ink++;
          currentRun++;
          gap = 0;
          if (currentRun > longestRun) longestRun = currentRun;
        } else {
          gap++;
          if (gap <= 1) currentRun++;
          else currentRun = 0;
        }
      }
      if (ink / staffHeight >= 0.85 && longestRun >= staffHeight * 0.84) {
        colHits.push(x);
      }
    }

    let idx = 0;
    while (idx < colHits.length) {
      const sx = colHits[idx];
      let ex = sx;
      while (idx + 1 < colHits.length && colHits[idx + 1] <= ex + 1) {
        idx++;
        ex = colHits[idx];
      }
      const w = ex - sx + 1;
      const localGap = getSystemGeometryAtX(sys, sx).lineGap;
      if (w <= Math.max(12, localGap * 1.15)) {
        candidateRuns.push({ sx, ex, centerX: Math.round((sx + ex) / 2), width: w });
      }
      idx++;
    }

    // Variante 2: Filter out note stems while keeping true barlines (all 4 staff spaces, no attached notehead/beam)
    const rawRuns = candidateRuns.filter(
      (run) =>
        hasFullStaffSpanOnNoStaff(noStaff, width, height, sys, run) &&
        !hasAttachedNoteheadToBarRun(noStaff, width, height, sys, run, candidateRuns) &&
        !hasAttachedBeamToBarRun(noStaff, width, height, sys, run, candidateRuns)
    );

    // Group adjacent bars (double / final / repeat)
    let rIdx = 0;
    while (rIdx < rawRuns.length) {
      const first = rawRuns[rIdx];
      const localGap = getSystemGeometryAtX(sys, first.centerX).lineGap;
      const next = rawRuns[rIdx + 1];

      // Skip opening left-edge / clef-area false barline unless it has repeat-start dots
      const nearStart = first.centerX - sys.leftX < localGap * 2.5;

      if (next && next.centerX - first.centerX <= Math.max(12, localGap * 1.45)) {
        const midX = Math.round((first.centerX + next.centerX) / 2);
        const rightDots = scoreRepeatDots(noStaff, width, height, sys, next.ex + 1, 'right');
        const leftDots = scoreRepeatDots(noStaff, width, height, sys, first.sx - 1, 'left');
        const thickLeft = first.width >= next.width * 1.35;
        const thickRight = next.width >= first.width * 1.35;
        let kind: BarlineKind = 'double';
        if (leftDots.valid && rightDots.valid) {
          const startScore = rightDots.score + (thickLeft ? 0.55 : thickRight ? -0.55 : 0);
          const endScore = leftDots.score + (thickRight ? 0.55 : thickLeft ? -0.55 : 0);
          kind = startScore >= endScore ? 'repeat-start' : 'repeat-end';
        } else if (leftDots.valid) {
          kind = thickLeft && rightDots.relaxedValid ? 'repeat-start' : 'repeat-end';
        } else if (rightDots.valid) {
          kind = thickRight && leftDots.relaxedValid ? 'repeat-end' : 'repeat-start';
        } else if (next.width >= first.width * 1.65 || midX > sys.rightX - localGap * 2.5) {
          kind = 'final';
        }
        allBars.push({
          id: `bar-${sys.id}-${allBars.length + 1}`,
          systemId: sys.id,
          x: midX,
          kind,
        });
        rIdx += 2;
      } else {
        const rightDots = scoreRepeatDots(noStaff, width, height, sys, first.ex + 1, 'right');
        const leftDots = scoreRepeatDots(noStaff, width, height, sys, first.sx - 1, 'left');
        let kind: BarlineKind = 'single';
        if (leftDots.valid && rightDots.valid) {
          kind = rightDots.score >= leftDots.score ? 'repeat-start' : 'repeat-end';
        } else if (leftDots.valid) {
          kind = 'repeat-end';
        } else if (rightDots.valid) {
          kind = 'repeat-start';
        } else if (first.centerX > sys.rightX - localGap * 1.5 && first.width >= 4) {
          kind = 'final';
        }

        if (!nearStart || kind === 'repeat-start') {
          allBars.push({
            id: `bar-${sys.id}-${allBars.length + 1}`,
            systemId: sys.id,
            x: first.centerX,
            kind,
          });
        }
        rIdx++;
      }
    }
  }

  return allBars;
}

function hasVerticalStem(
  noStaff: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  lineGap: number
): {
  hasStem: boolean;
  direction: StemDirection;
  stemLength: number;
  tipY: number;
  stemX: number;
  downStemLength?: number;
  downTipY?: number;
  downStemX?: number;
} {
  const cyInt = Math.round(cy);
  if (width <= 0 || height <= 0 || cyInt < 0 || cyInt >= height) {
    return { hasStem: false, direction: 'none', stemLength: 0, tipY: cy, stemX: cx };
  }

  const minStemLen = Math.round(lineGap * 1.75);
  const maxStemScan = Math.round(lineGap * 5.2);
  const startTolerance = Math.max(5, Math.round(lineGap * 0.55));
  const maxGap = Math.min(3, Math.max(2, Math.round(lineGap * 0.18)));
  const maxDrift = Math.max(2, Math.round(lineGap * 0.2));

  const traceStemSide = (
    bandStart: number,
    bandEnd: number,
    dirSign: -1 | 1
  ): { len: number; inkCount: number; tipX: number; stemX: number } => {
    const xMinBound = Math.max(0, bandStart - 1);
    const xMaxBound = Math.min(width - 1, bandEnd + 1);
    let bestLen = 0;
    let bestInk = 0;
    let bestTipX = bandStart;
    let bestBaseX = bandStart;

    for (let x0 = Math.max(0, bandStart); x0 <= bandEnd && x0 < width; x0++) {
      let curX = x0;
      let started = false;
      let firstInkDy = 0;
      let lastInkDy = 0;
      let inkCount = 0;
      let gapRun = 0;
      let tipX = x0;

      for (let dy = 2; dy <= maxStemScan; dy++) {
        const y = cyInt + dirSign * dy;
        if (y < 0 || y >= height) break;

        let hit = false;
        let nextX = curX;
        if (curX >= 0 && curX < width && noStaff[y * width + curX] === 1) {
          hit = true;
        } else if (started) {
          const yNext = y + dirSign;
          const hasNextY = yNext >= 0 && yNext < height;
          let bestCandScore = -1;
          for (const step of [-1, 1]) {
            const candX = curX + step;
            if (candX < xMinBound || candX > xMaxBound) continue;
            if (Math.abs(candX - x0) > maxDrift) continue;
            if (noStaff[y * width + candX] !== 1) continue;
            const continuesNext = hasNextY && noStaff[yNext * width + candX] === 1 ? 2 : 0;
            const closeToBase = Math.abs(candX - x0) <= Math.abs(curX - x0) ? 1 : 0;
            const score = continuesNext + closeToBase;
            if (score > bestCandScore) {
              bestCandScore = score;
              nextX = candX;
              hit = true;
            }
          }
        }

        if (hit) {
          curX = nextX;
          if (!started) {
            started = true;
            firstInkDy = dy;
            inkCount = 1;
          } else {
            inkCount++;
          }
          lastInkDy = dy;
          tipX = curX;
          gapRun = 0;
        } else if (!started) {
          if (dy >= startTolerance) break;
        } else {
          gapRun++;
          if (inkCount <= 3) {
            if (dy < startTolerance) {
              started = false;
              firstInkDy = 0;
              lastInkDy = 0;
              inkCount = 0;
              gapRun = 0;
              curX = x0;
            } else {
              break;
            }
          } else if (gapRun > maxGap) {
            break;
          }
        }
      }

      if (started && lastInkDy >= minStemLen && inkCount >= minStemLen) {
        const activeSpan = Math.max(1, lastInkDy - firstInkDy + 1);
        if (inkCount / activeSpan >= 0.65) {
          if (inkCount > bestInk || (inkCount === bestInk && lastInkDy > bestLen)) {
            bestInk = inkCount;
            bestLen = lastInkDy;
            bestTipX = tipX;
            bestBaseX = x0;
          }
        }
      }
    }

    return {
      len: bestLen,
      inkCount: bestInk,
      tipX: bestLen > 0 ? bestTipX : bandStart,
      stemX: bestLen > 0 ? bestBaseX : bandStart,
    };
  };

  const rightXStart = Math.round(cx + lineGap * 0.25);
  const rightXEnd = Math.round(cx + lineGap * 0.8);
  const upTrace = traceStemSide(rightXStart, rightXEnd, -1);

  const leftXStart = Math.round(cx - lineGap * 0.8);
  const leftXEnd = Math.round(cx - lineGap * 0.25);
  const downTrace = traceStemSide(leftXStart, leftXEnd, 1);

  const hasUp = upTrace.len >= minStemLen;
  const hasDown = downTrace.len >= minStemLen;

  if (hasUp && hasDown) {
    return {
      hasStem: true,
      direction: 'both',
      stemLength: upTrace.len,
      tipY: Math.max(0, cyInt - upTrace.len),
      stemX: upTrace.tipX,
      downStemLength: downTrace.len,
      downTipY: Math.min(height - 1, cyInt + downTrace.len),
      downStemX: downTrace.tipX,
    };
  }
  if (hasUp) {
    return {
      hasStem: true,
      direction: 'up',
      stemLength: upTrace.len,
      tipY: Math.max(0, cyInt - upTrace.len),
      stemX: upTrace.tipX,
    };
  }
  if (hasDown) {
    return {
      hasStem: true,
      direction: 'down',
      stemLength: downTrace.len,
      tipY: Math.min(height - 1, cyInt + downTrace.len),
      stemX: downTrace.tipX,
    };
  }
  return { hasStem: false, direction: 'none', stemLength: 0, tipY: cy, stemX: cx };
}

function estimateHeaderEndXForNoteSearch(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  firstBarX: number
): number {
  const clusters = findHeaderClusters(noStaff, width, height, sys, firstBarX);
  const startGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  if (clusters.length === 0) return sys.leftX + 4;
  if (clusters[0].minX > sys.leftX + startGap * 4.2) return sys.leftX + 4;

  let endX = clusters[0].maxX + 2;
  for (let i = 1; i < Math.min(clusters.length, 8); i++) {
    const c = clusters[i];
    const w = c.maxX - c.minX;
    const h = c.maxY - c.minY;
    const geom = getSystemGeometryAtX(sys, c.minX);
    const midBand = countRegionInk(noStaff, width, height, c.minX, geom.lines[2] - 2, c.maxX, geom.lines[2] + 2);
    const topBand = countRegionInk(noStaff, width, height, c.minX, geom.lines[0], c.maxX, geom.lines[2] - 2);
    const botBand = countRegionInk(noStaff, width, height, c.minX, geom.lines[2] + 2, c.maxX, geom.lines[4]);
    const midR = midBand.total > 0 ? midBand.ink / midBand.total : 1;
    const topR = topBand.total > 0 ? topBand.ink / topBand.total : 0;
    const botR = botBand.total > 0 ? botBand.ink / botBand.total : 0;

    const isTimeSig =
      h >= geom.lineGap * 2.8 &&
      h <= geom.lineGap * 4.6 &&
      w >= geom.lineGap * 0.65 &&
      w <= geom.lineGap * 2.6 &&
      topR > 0.14 &&
      botR > 0.14 &&
      midR < Math.min(topR, botR) * 0.65;

    const isAccidental =
      w >= geom.lineGap * 0.35 &&
      w <= geom.lineGap * 1.4 &&
      h >= geom.lineGap * 1.0 &&
      h <= geom.lineGap * 2.7 &&
      c.minX < sys.leftX + startGap * 9;

    if (isTimeSig) {
      endX = Math.max(endX, c.maxX + Math.round(geom.lineGap * 0.45));
      break;
    } else if (isAccidental) {
      endX = Math.max(endX, c.maxX + Math.round(geom.lineGap * 0.35));
    } else {
      break;
    }
  }
  return Math.min(firstBarX, endX);
}

interface HeaderBoxRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function getSystemConfirmedHeaderRects(
  sys: GuidedStaffSystem,
  systems: GuidedStaffSystem[],
  firstBarX: number,
  clefs: GuidedClefItem[] = [],
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): HeaderBoxRect[] {
  const geom = getSystemGeometryAtX(sys, sys.leftX);
  const g = geom.lineGap;
  const rects: HeaderBoxRect[] = [];

  const clef = clefs.find((c) => c.systemId === sys.id);
  if (clef && clef.x < firstBarX) {
    const halfW = clef.width ? Math.max(g * 0.9, clef.width / 2 + 3) : g * 1.25;
    rects.push({
      x0: clef.x - halfW,
      x1: clef.x + halfW,
      y0: Math.min(clef.yTop, geom.topY - g * 0.8) - 3,
      y1: Math.max(clef.yBottom, geom.bottomY + g * 0.8) + 3,
    });
  }

  const keyBox = keyBoxes.find((kb) => kb.systemId === sys.id);
  if (keyBox && (keyBox.fifths ?? 0) !== 0 && keyBox.x < firstBarX) {
    rects.push({
      x0: keyBox.x - 3,
      x1: Math.min(firstBarX - 2, keyBox.endX + g * 0.35),
      y0: Math.min(keyBox.yTop, geom.topY - g * 0.6) - 2,
      y1: Math.max(keyBox.yBottom, geom.bottomY + g * 0.6) + 2,
    });
  }

  const sysTs = timeSignatures?.find((ts) => ts.systemId === sys.id);
  if (sysTs) {
    if (
      !sysTs.cleared &&
      sysTs.detectedBy !== 'rhythm-fallback' &&
      sysTs.detectedBy !== 'inherited' &&
      sysTs.x < firstBarX
    ) {
      rects.push({
        x0: sysTs.x - g * 1.25,
        x1: Math.min(firstBarX - 2, sysTs.x + g * 1.25),
        y0: Math.min(sysTs.yTop, geom.topY) - g * 0.6,
        y1: Math.max(sysTs.yBottom, geom.bottomY) + g * 0.6,
      });
    }
  } else {
    const firstAccolade = systems[0]?.accoladeIndex ?? 1;
    const isFirstAccolade = (sys.accoladeIndex ?? 1) === firstAccolade;
    if (
      isFirstAccolade &&
      timeSignature &&
      !timeSignature.cleared &&
      timeSignature.detectedBy !== 'rhythm-fallback' &&
      timeSignature.detectedBy !== 'inherited' &&
      timeSignature.x < firstBarX
    ) {
      rects.push({
        x0: timeSignature.x - g * 1.25,
        x1: Math.min(firstBarX - 2, timeSignature.x + g * 1.25),
        y0: Math.min(timeSignature.yTop, geom.topY) - g * 0.6,
        y1: Math.max(timeSignature.yBottom, geom.bottomY) + g * 0.6,
      });
    }
  }

  return rects;
}

function maskConfirmedHeaderRegions(
  noStaff: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  clefs: GuidedClefItem[] = [],
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): Uint8Array {
  const hasAnyTimeMask =
    (timeSignature &&
      !timeSignature.cleared &&
      timeSignature.detectedBy !== 'rhythm-fallback' &&
      timeSignature.detectedBy !== 'inherited') ||
    (timeSignatures ?? []).some(
      (ts) =>
        !ts.cleared &&
        ts.detectedBy !== 'rhythm-fallback' &&
        ts.detectedBy !== 'inherited'
    );
  if (clefs.length === 0 && keyBoxes.length === 0 && !hasAnyTimeMask) {
    return noStaff;
  }
  const masked = new Uint8Array(noStaff);
  for (const sys of systems) {
    const startGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
    const firstBarX =
      barlines
        .filter((b) => b.systemId === sys.id && b.x > sys.leftX + startGap * 4)
        .sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
    const rects = getSystemConfirmedHeaderRects(
      sys,
      systems,
      firstBarX,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor(r.x0));
      const x1 = Math.min(width - 1, Math.ceil(r.x1));
      const y0 = Math.max(0, Math.floor(r.y0));
      const y1 = Math.min(height - 1, Math.ceil(r.y1));
      for (let y = y0; y <= y1; y++) {
        const off = y * width;
        for (let x = x0; x <= x1; x++) {
          masked[off + x] = 0;
        }
      }
    }
  }
  return masked;
}

function resolveGuidedContentStartX(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  systems: GuidedStaffSystem[],
  firstBarX: number,
  clefs: GuidedClefItem[] = [],
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): number {
  let contentStartX = estimateHeaderEndXForNoteSearch(noStaff, width, height, sys, firstBarX);
  const rects = getSystemConfirmedHeaderRects(
    sys,
    systems,
    firstBarX,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  for (const r of rects) {
    contentStartX = Math.max(contentStartX, Math.round(r.x1 + 2));
  }
  return Math.min(firstBarX, contentStartX);
}

interface RawDetectedBeamSpan {
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  meanThickness: number;
  yAtX: (x: number) => number;
}

function extractGuidedSystemBeams(
  noStaff: Uint8Array,
  beamMask: Uint8Array | null,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  xStart: number,
  xEnd: number
): RawDetectedBeamSpan[] {
  const midGeom = getSystemGeometryAtX(sys, (xStart + xEnd) / 2);
  const lineGap = midGeom.lineGap;
  const minH = Math.max(3, Math.round(lineGap * 0.26));
  const maxH = Math.max(minH + 2, Math.round(lineGap * 0.92));
  const maxBridgeGap = Math.max(4, Math.round(lineGap * 0.42));
  const minSpan = Math.max(10, Math.round(lineGap * 1.48));
  const minPts = Math.max(8, Math.round(lineGap * 0.92));

  interface BeamPoint {
    x: number;
    yTop: number;
    yBot: number;
  }
  interface BeamChain {
    startX: number;
    lastX: number;
    lastY: number;
    avgH: number;
    slope: number;
    pts: BeamPoint[];
  }

  let active: BeamChain[] = [];
  const finished: BeamChain[] = [];

  const scanStart = Math.max(0, Math.floor(xStart));
  const scanEnd = Math.min(width - 1, Math.ceil(xEnd));

  for (let x = scanStart; x <= scanEnd; x++) {
    const geom = getSystemGeometryAtX(sys, x);
    const yScan0 = Math.max(0, Math.floor(geom.topY - geom.lineGap * 3.8));
    const yScan1 = Math.min(height - 1, Math.ceil(geom.bottomY + geom.lineGap * 3.8));

    const runs: { yTop: number; yBot: number; h: number; yMid: number }[] = [];
    let y = yScan0;
    while (y <= yScan1) {
      if (noStaff[y * width + x] === 1) {
        const rTop = y;
        while (y <= yScan1 && noStaff[y * width + x] === 1) y++;
        const rBot = y - 1;
        const h = rBot - rTop + 1;
        if (h >= minH && h <= maxH) {
          runs.push({ yTop: rTop, yBot: rBot, h, yMid: (rTop + rBot) / 2 });
        }
      } else {
        y++;
      }
    }

    const stillActive: BeamChain[] = [];
    for (const ch of active) {
      if (x - ch.lastX > maxBridgeGap) {
        finished.push(ch);
      } else {
        stillActive.push(ch);
      }
    }
    active = stillActive;

    const matchedChains = new Set<BeamChain>();
    for (const run of runs) {
      let bestChain: BeamChain | null = null;
      let bestDist = Infinity;
      for (const ch of active) {
        if (matchedChains.has(ch) || x <= ch.lastX) continue;
        const dx = x - ch.lastX;
        const expectedY = ch.lastY + ch.slope * dx;
        const dy = Math.abs(run.yMid - expectedY);
        const maxDy = Math.max(2.2, lineGap * 0.26);
        const maxDh = Math.max(3, lineGap * 0.36);
        if (dy <= maxDy && Math.abs(run.h - ch.avgH) <= maxDh && dy < bestDist) {
          bestDist = dy;
          bestChain = ch;
        }
      }

      if (bestChain) {
        matchedChains.add(bestChain);
        const dx = x - bestChain.lastX;
        const instSlope = Math.max(-0.45, Math.min(0.45, (run.yMid - bestChain.lastY) / dx));
        bestChain.slope = Math.max(
          -0.45,
          Math.min(
            0.45,
            bestChain.pts.length <= 2
              ? instSlope * 0.65
              : bestChain.slope * 0.72 + instSlope * 0.28
          )
        );
        bestChain.avgH = bestChain.avgH * 0.75 + run.h * 0.25;
        bestChain.lastX = x;
        bestChain.lastY = run.yMid;
        bestChain.pts.push({ x, yTop: run.yTop, yBot: run.yBot });
      } else {
        active.push({
          startX: x,
          lastX: x,
          lastY: run.yMid,
          avgH: run.h,
          slope: 0,
          pts: [{ x, yTop: run.yTop, yBot: run.yBot }],
        });
      }
    }
  }

  for (const ch of active) finished.push(ch);

  const pad = Math.max(1, Math.round(lineGap * 0.16));
  const out: RawDetectedBeamSpan[] = [];

  for (const ch of finished) {
    const span = ch.lastX - ch.startX + 1;
    if (span < minSpan || ch.pts.length < minPts) continue;
    if (ch.pts.length / span < 0.52) continue;
    const meanH = ch.pts.reduce((acc, p) => acc + (p.yBot - p.yTop + 1), 0) / ch.pts.length;
    if (meanH < Math.max(2.7, lineGap * 0.26) || meanH > lineGap * 0.88) continue;

    // Verify ink continuity along interpolated spine (bridges narrow stem crossings cleanly)
    let spineHits = 0;
    let pIdx = 0;
    for (let x = ch.startX; x <= ch.lastX; x++) {
      while (pIdx + 1 < ch.pts.length && ch.pts[pIdx + 1].x < x) pIdx++;
      const p0 = ch.pts[pIdx];
      const p1 = ch.pts[Math.min(ch.pts.length - 1, pIdx + 1)];
      const t = p1.x > p0.x ? (x - p0.x) / (p1.x - p0.x) : 0;
      const yTop = p0.yTop + (p1.yTop - p0.yTop) * t;
      const yBot = p0.yBot + (p1.yBot - p0.yBot) * t;
      const ry0 = Math.max(0, Math.floor(yTop - 1));
      const ry1 = Math.min(height - 1, Math.ceil(yBot + 1));
      let hit = false;
      for (let y = ry0; y <= ry1; y++) {
        if (noStaff[y * width + x] === 1) {
          hit = true;
          break;
        }
      }
      if (hit) spineHits++;
    }

    if (spineHits / span < 0.80) continue;

    // Linear regression fit along beam spine for crisp endpoint alignment
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumXY = 0;
    const nPts = ch.pts.length;
    for (const pt of ch.pts) {
      const ym = (pt.yTop + pt.yBot) / 2;
      sumX += pt.x;
      sumY += ym;
      sumXX += pt.x * pt.x;
      sumXY += pt.x * ym;
    }
    const denom = nPts * sumXX - sumX * sumX;
    const rawSlope = Math.abs(denom) > 1e-4 ? (nPts * sumXY - sumX * sumY) / denom : 0;
    const slope = Math.max(-0.42, Math.min(0.42, rawSlope));
    const intercept = sumY / nPts - slope * (sumX / nPts);
    const yAtX = (x: number) => intercept + slope * x;

    // Linearity & curvature check: reject curved slurs/ties while keeping straight beams
    let sumErr = 0;
    let maxErr = 0;
    for (const pt of ch.pts) {
      const ym = (pt.yTop + pt.yBot) / 2;
      const err = Math.abs(ym - yAtX(pt.x));
      sumErr += err;
      if (err > maxErr) maxErr = err;
    }
    const meanErr = sumErr / nPts;
    if (meanErr > Math.max(1.05, lineGap * 0.085) || maxErr > Math.max(2.2, lineGap * 0.18)) {
      continue;
    }

    if (nPts >= 6) {
      const third = Math.max(2, Math.floor(nPts / 3));
      const midEnd = Math.max(third + 1, nPts - third);
      const avgSegment = (from: number, to: number) => {
        let sx = 0;
        let sy = 0;
        const cnt = Math.max(1, to - from);
        for (let k = from; k < to; k++) {
          sx += ch.pts[k].x;
          sy += (ch.pts[k].yTop + ch.pts[k].yBot) / 2;
        }
        return { x: sx / cnt, y: sy / cnt };
      };
      const pLeft = avgSegment(0, third);
      const pMid = avgSegment(third, midEnd);
      const pRight = avgSegment(midEnd, nPts);
      const span13 = Math.max(1, pRight.x - pLeft.x);
      const straightMidY = pLeft.y + ((pRight.y - pLeft.y) * (pMid.x - pLeft.x)) / span13;
      const sag = Math.abs(pMid.y - straightMidY);
      const slopeLeft = (pMid.y - pLeft.y) / Math.max(1, pMid.x - pLeft.x);
      const slopeRight = (pRight.y - pMid.y) / Math.max(1, pRight.x - pMid.x);
      if (sag > Math.max(1.6, lineGap * 0.13) || Math.abs(slopeLeft - slopeRight) > 0.18) {
        continue;
      }
    }

    out.push({
      startX: ch.startX,
      endX: ch.lastX,
      startY: yAtX(ch.startX),
      endY: yAtX(ch.lastX),
      meanThickness: meanH,
      yAtX,
    });

    if (beamMask) {
      pIdx = 0;
      const fillStart = Math.max(0, ch.startX - 1);
      const fillEnd = Math.min(width - 1, ch.lastX + 1);
      for (let x = fillStart; x <= fillEnd; x++) {
        while (pIdx + 1 < ch.pts.length && ch.pts[pIdx + 1].x < x) pIdx++;
        const p0 = ch.pts[pIdx];
        const p1 = ch.pts[Math.min(ch.pts.length - 1, pIdx + 1)];
        const clampedX = Math.max(p0.x, Math.min(p1.x, x));
        const t = p1.x > p0.x ? (clampedX - p0.x) / (p1.x - p0.x) : 0;
        const yTop = p0.yTop + (p1.yTop - p0.yTop) * t;
        const yBot = p0.yBot + (p1.yBot - p0.yBot) * t;
        const my0 = Math.max(0, Math.floor(yTop - pad));
        const my1 = Math.min(height - 1, Math.ceil(yBot + pad));
        for (let y = my0; y <= my1; y++) {
          beamMask[y * width + x] = 1;
        }
      }
    }
  }

  return out;
}

function markGuidedSystemBeams(
  noStaff: Uint8Array,
  beamMask: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  xStart: number,
  xEnd: number
): RawDetectedBeamSpan[] {
  return extractGuidedSystemBeams(noStaff, beamMask, width, height, sys, xStart, xEnd);
}

function toRawBeamSpan(span: GuidedBeamSpan): RawDetectedBeamSpan {
  const dx = Math.max(1, span.endX - span.startX);
  return {
    startX: span.startX,
    endX: span.endX,
    startY: span.startY,
    endY: span.endY,
    meanThickness: span.meanThickness,
    yAtX: (x: number) => span.startY + ((span.endY - span.startY) * (x - span.startX)) / dx,
  };
}

function rasterizeBeamSpansToMask(
  beamMask: Uint8Array,
  width: number,
  height: number,
  beamSpans: GuidedBeamSpan[]
): void {
  for (const span of beamSpans) {
    const dx = Math.max(1, span.endX - span.startX);
    const halfH = Math.max(2, span.meanThickness * 0.5 + 1.5);
    const x0 = Math.max(0, Math.floor(span.startX - 1));
    const x1 = Math.min(width - 1, Math.ceil(span.endX + 1));
    for (let x = x0; x <= x1; x++) {
      const cy = span.startY + ((span.endY - span.startY) * (x - span.startX)) / dx;
      const y0 = Math.max(0, Math.floor(cy - halfH));
      const y1 = Math.min(height - 1, Math.ceil(cy + halfH));
      for (let y = y0; y <= y1; y++) {
        beamMask[y * width + x] = 1;
      }
    }
  }
}

const LEDGER_SCAN_STAFF_POSITIONS = [-6, -4, -2, 10, 12, 14];

function detectGuidedLedgerLines(
  noStaff: Uint8Array,
  beamMask: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  clefs: GuidedClefItem[],
  keyBoxes: GuidedKeySignatureBox[],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): GuidedLedgerLine[] {
  const result: GuidedLedgerLine[] = [];

  for (const sys of systems) {
    const sysRefX = (sys.leftX + sys.rightX) / 2;
    const sysRefGeom = getSystemGeometryAtX(sys, sysRefX);
    const lineThick = Math.max(1, sys.lineThickness || 2);
    const maxLedgerThick = Math.max(2, Math.ceil(lineThick * 1.9));

    let upperLimitY = 2;
    let lowerLimitY = height - 3;
    for (const other of systems) {
      if (other.id === sys.id) continue;
      const otherGeom = getSystemGeometryAtX(other, sysRefX);
      if (otherGeom.lines[4] < sysRefGeom.lines[0]) {
        const mid = Math.floor((otherGeom.lines[4] + sysRefGeom.lines[0]) / 2);
        if (mid > upperLimitY) upperLimitY = mid;
      } else if (otherGeom.lines[0] > sysRefGeom.lines[4]) {
        const mid = Math.ceil((sysRefGeom.lines[4] + otherGeom.lines[0]) / 2);
        if (mid < lowerLimitY) lowerLimitY = mid;
      }
    }

    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const firstInteriorBar =
      sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)
        ?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      noStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );

    const boundaries = sysBars
      .map((b) => b.x)
      .filter((bx) => bx > contentStartX + 12);
    if (boundaries.length === 0 || boundaries[boundaries.length - 1] < sys.rightX - 18) {
      boundaries.push(sys.rightX);
    }

    let prevX = contentStartX;
    for (const endX of boundaries) {
      const midGeom = getSystemGeometryAtX(sys, (prevX + endX) / 2);
      const g = midGeom.lineGap;
      if (endX - prevX < g * 1.4) {
        prevX = endX;
        continue;
      }

      const scanX0 = Math.max(2, Math.floor(prevX + g * 0.3));
      const scanX1 = Math.min(width - 3, Math.ceil(endX - g * 0.3));
      const spanW = scanX1 - scanX0 + 1;
      if (spanW < Math.round(g * 0.9)) {
        prevX = endX;
        continue;
      }

      const clearOff = Math.max(3, Math.round(g * 0.45));
      const colKind = new Uint8Array(spanW); // 0 = empty, 1 = body/thick crossing, 2 = thin ledger pixel

      for (const staffPos of LEDGER_SCAN_STAFF_POSITIONS) {
        colKind.fill(0);

        for (let lx = 0; lx < spanW; lx++) {
          const x = scanX0 + lx;
          const ly = Math.round(staffPosToY(sys, x, staffPos));
          if (ly < upperLimitY || ly > lowerLimitY || ly < 2 || ly >= height - 2) continue;
          if (beamMask[ly * width + x] === 1) continue;

          let yHit = -1;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = ly + dy;
            if (yy >= 0 && yy < height && noStaff[yy * width + x] === 1 && beamMask[yy * width + x] === 0) {
              yHit = yy;
              break;
            }
          }
          if (yHit < 0) continue;

          let top = yHit;
          while (top > 0 && noStaff[(top - 1) * width + x] === 1 && yHit - top < maxLedgerThick + 2) {
            top--;
          }
          let bot = yHit;
          while (bot < height - 1 && noStaff[(bot + 1) * width + x] === 1 && bot - yHit < maxLedgerThick + 2) {
            bot++;
          }
          const runH = bot - top + 1;
          if (runH <= maxLedgerThick) {
            colKind[lx] = 2;
          } else {
            colKind[lx] = 1;
          }
        }

        // Group horizontal runs bridging tiny 1px-2px breaks
        let lx = 0;
        while (lx < spanW) {
          if (colKind[lx] === 0) {
            lx++;
            continue;
          }
          const startLx = lx;
          let lastNonZeroLx = lx;
          let gap = 0;
          let thinCols = 0;
          let firstBodyLx = -1;
          let lastBodyLx = -1;

          while (lx < spanW && gap <= 2) {
            const k = colKind[lx];
            if (k > 0) {
              lastNonZeroLx = lx;
              gap = 0;
              if (k === 2) {
                thinCols++;
              } else {
                if (firstBodyLx < 0) firstBodyLx = lx;
                lastBodyLx = lx;
              }
            } else {
              gap++;
            }
            lx++;
          }

          const segW = lastNonZeroLx - startLx + 1;
          const segX0 = scanX0 + startLx;
          const segX1 = scanX0 + lastNonZeroLx;

          // Evaluate whitespace only on outer wings so thin ledger pixels inside a hollow notehead
          // are not penalized by the notehead's top/bottom rims sitting at ly ± clearOff.
          let leftThinCount = 0;
          let rightThinCount = 0;
          let wingThinCols = 0;
          let clearWingCols = 0;
          for (let i = startLx; i <= lastNonZeroLx; i++) {
            if (colKind[i] !== 2) continue;
            const isOuterLeft = firstBodyLx >= 0 && i < firstBodyLx;
            const isOuterRight = lastBodyLx >= 0 && i > lastBodyLx;
            if (firstBodyLx >= 0 && !isOuterLeft && !isOuterRight) {
              continue;
            }
            if (isOuterLeft) leftThinCount++;
            else if (isOuterRight) rightThinCount++;
            wingThinCols++;

            const x = scanX0 + i;
            const ly = Math.round(staffPosToY(sys, x, staffPos));
            const aboveEmpty = ly - clearOff >= 0 ? noStaff[(ly - clearOff) * width + x] === 0 : true;
            const belowEmpty = ly + clearOff < height ? noStaff[(ly + clearOff) * width + x] === 0 : true;
            if (aboveEmpty && belowEmpty) clearWingCols++;
          }

          const minThinReq = Math.max(4, Math.round(g * 0.35));
          const hasBothWings = leftThinCount >= 2 && rightThinCount >= 2;
          const isContinuousThinLine =
            firstBodyLx < 0 && thinCols >= Math.round(g * 0.9) && thinCols / Math.max(1, segW) >= 0.55;
          const wingClearRatio = wingThinCols > 0 ? clearWingCols / wingThinCols : 0;

          const passesGeometry =
            segW >= g * 0.95 &&
            segW <= g * 3.8 &&
            thinCols >= minThinReq &&
            thinCols / Math.max(1, segW) >= 0.25 &&
            wingClearRatio >= 0.65 &&
            (hasBothWings || isContinuousThinLine);

          if (!passesGeometry) continue;

          // Reject slur apexes whose stroke continues vertically/diagonally on the same side beyond both ends
          const extDx = Math.max(4, Math.round(g * 0.45));
          const band = Math.max(5, Math.round(g * 0.55));
          const lyLeft = Math.round(staffPosToY(sys, segX0, staffPos));
          const lyRight = Math.round(staffPosToY(sys, segX1, staffPos));
          let leftUp = 0;
          let leftDown = 0;
          let rightUp = 0;
          let rightDown = 0;
          for (let dx = 1; dx <= extDx; dx++) {
            const xl = segX0 - dx;
            if (xl >= 0) {
              for (let dy = 2; dy <= band; dy++) {
                if (lyLeft - dy >= 0 && noStaff[(lyLeft - dy) * width + xl] === 1) leftUp++;
                if (lyLeft + dy < height && noStaff[(lyLeft + dy) * width + xl] === 1) leftDown++;
              }
            }
            const xr = segX1 + dx;
            if (xr < width) {
              for (let dy = 2; dy <= band; dy++) {
                if (lyRight - dy >= 0 && noStaff[(lyRight - dy) * width + xr] === 1) rightUp++;
                if (lyRight + dy < height && noStaff[(lyRight + dy) * width + xr] === 1) rightDown++;
              }
            }
          }
          if ((leftDown >= 2 && rightDown >= 2) || (leftUp >= 2 && rightUp >= 2)) {
            continue;
          }

          const segMidX = (segX0 + segX1) / 2;
          const segY = Math.round(staffPosToY(sys, segMidX, staffPos));
          result.push({
            id: `ll-${sys.id}-${result.length + 1}`,
            systemId: sys.id,
            x0: segX0,
            x1: segX1,
            y: segY,
            staffPos,
          });
        }
      }

      prevX = endX;
    }
  }

  return result;
}

function maskThinLedgerLinesInPlace(
  target: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  ledgerLines: GuidedLedgerLine[]
): void {
  const sysMap = new Map(systems.map((s) => [s.id, s]));

  for (const ll of ledgerLines) {
    const sys = sysMap.get(ll.systemId);
    if (!sys) continue;
    const maxLedgerThick = Math.max(2, Math.ceil((sys.lineThickness || 2) * 1.9));
    const x0 = Math.max(0, ll.x0 - 1);
    const x1 = Math.min(width - 1, ll.x1 + 1);

    for (let x = x0; x <= x1; x++) {
      const ly = Math.round(staffPosToY(sys, x, ll.staffPos));
      if (ly < 1 || ly >= height - 1) continue;

      let yHit = -1;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = ly + dy;
        if (yy >= 0 && yy < height && target[yy * width + x] === 1) {
          yHit = yy;
          break;
        }
      }
      if (yHit < 0) continue;

      let top = yHit;
      while (top > 0 && target[(top - 1) * width + x] === 1 && yHit - top < maxLedgerThick + 2) {
        top--;
      }
      let bot = yHit;
      while (bot < height - 1 && target[(bot + 1) * width + x] === 1 && bot - yHit < maxLedgerThick + 2) {
        bot++;
      }
      // Erase only thin horizontal ledger strokes (preserves filled notehead interiors and hollow notehead rims)
      if (bot - top + 1 <= maxLedgerThick) {
        for (let yy = top; yy <= bot; yy++) {
          target[yy * width + x] = 0;
        }
      }
    }
  }
}

export function detectGuidedStep3Noteheads(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  clefs: GuidedClefItem[] = [],
  keyFifths = 0,
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): GuidedNotehead[] {
  return detectGuidedStep3NoteheadsWithLedgerLines(
    session,
    systems,
    barlines,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures
  ).noteheads;
}

export function detectGuidedStep3NoteheadsWithLedgerLines(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  clefs: GuidedClefItem[] = [],
  keyFifths = 0,
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[],
  existingLedgerLines?: GuidedLedgerLine[],
  existingBeamSpans?: GuidedBeamSpan[]
): { noteheads: GuidedNotehead[]; ledgerLines: GuidedLedgerLine[]; beamSpans: GuidedBeamSpan[] } {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const beamMask = new Uint8Array(width * height);
  const allNoteheads: GuidedNotehead[] = [];
  let beamSpans: GuidedBeamSpan[];

  if (existingBeamSpans !== undefined) {
    beamSpans = existingBeamSpans;
    rasterizeBeamSpansToMask(beamMask, width, height, beamSpans);
  } else {
    beamSpans = [];
    for (const sys of systems) {
      const sysBars = barlines
        .filter((b) => b.systemId === sys.id)
        .sort((a, b) => a.x - b.x);
      const firstInteriorBar =
        sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)
          ?.x ?? sys.rightX;
      const contentStartX = resolveGuidedContentStartX(
        rawNoStaff,
        width,
        height,
        sys,
        systems,
        firstInteriorBar,
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures
      );

      // Detect and mask out horizontal/sloped beams before scanning for noteheads
      const rawSpans = markGuidedSystemBeams(noStaff, beamMask, width, height, sys, contentStartX, sys.rightX);
      for (const sp of rawSpans) {
        beamSpans.push({
          id: `bs-${sys.id}-${beamSpans.length + 1}`,
          systemId: sys.id,
          startX: sp.startX,
          endX: sp.endX,
          startY: sp.startY,
          endY: sp.endY,
          meanThickness: sp.meanThickness,
        });
      }
    }
  }

  const noBeamNoStaff = new Uint8Array(noStaff);
  for (let i = 0; i < beamMask.length; i++) {
    if (beamMask[i] === 1) noBeamNoStaff[i] = 0;
  }

  // Internal pre-pass: detect ledger lines on outer staffPos tracks (or reuse curated list) and erase only thin strokes in working copy
  const ledgerLines =
    existingLedgerLines !== undefined
      ? existingLedgerLines
      : detectGuidedLedgerLines(
          noBeamNoStaff,
          beamMask,
          width,
          height,
          systems,
          barlines,
          clefs,
          keyBoxes,
          timeSignature,
          timeSignatures
        );
  maskThinLedgerLinesInPlace(noBeamNoStaff, width, height, systems, ledgerLines);

  // Build a barline-masked copy for both notehead matching and stem verification so
  // thick repeat/final/double barlines never trigger stacked noteheads or impersonate stems
  // next to repeat dots.
  const barlineFreeNoStaff = new Uint8Array(noStaff);
  interface BarlineExclusionZone {
    minX: number;
    maxX: number;
  }
  const barZonesBySysId = new Map<string, BarlineExclusionZone[]>();

  for (const sys of systems) {
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const zones: BarlineExclusionZone[] = [];

    for (const bar of sysBars) {
      const geom = getSystemGeometryAtX(sys, bar.x);
      const g = Math.max(6, geom.lineGap);
      const isRepeat = bar.kind === 'repeat-start' || bar.kind === 'repeat-end';
      const searchL =
        bar.kind === 'single'
          ? Math.max(5, Math.ceil(g * 0.55))
          : bar.kind === 'final'
            ? Math.max(8, Math.ceil(g * 0.85))
            : isRepeat
              ? Math.max(11, Math.ceil(g * 1.25))
              : Math.max(8, Math.ceil(g * 0.9));
      const searchR =
        bar.kind === 'single'
          ? Math.max(5, Math.ceil(g * 0.55))
          : bar.kind === 'final'
            ? Math.max(10, Math.ceil(g * 1.15))
            : isRepeat
              ? Math.max(11, Math.ceil(g * 1.25))
              : Math.max(8, Math.ceil(g * 0.9));

      const xLo = Math.max(0, Math.round(bar.x) - searchL);
      const xHi = Math.min(width - 1, Math.round(bar.x) + searchR);
      const yTop = Math.max(0, Math.floor(geom.topY - g * 0.45));
      const yBot = Math.min(height - 1, Math.ceil(geom.bottomY + g * 0.45));
      const pad = Math.max(1, Math.round(g * 0.14));

      const barCols: number[] = [];
      for (let x = xLo; x <= xHi; x++) {
        let minSpaceRatio = 1;
        let sumSpaceRatio = 0;
        for (let si = 0; si < 4; si++) {
          const ya = Math.max(0, Math.round(geom.lines[si] + pad));
          const yb = Math.min(height - 1, Math.round(geom.lines[si + 1] - pad));
          let rows = 0;
          let inkRows = 0;
          for (let y = ya; y <= yb; y++) {
            rows++;
            if (noStaff[y * width + x] === 1) inkRows++;
          }
          const r = rows > 0 ? inkRows / rows : 0;
          if (r < minSpaceRatio) minSpaceRatio = r;
          sumSpaceRatio += r;
        }
        if (minSpaceRatio >= 0.5 && sumSpaceRatio / 4 >= 0.72) {
          barCols.push(x);
        }
      }

      // Erase detected vertical barline stroke columns from both working buffers
      let detMinX = Infinity;
      let detMaxX = -Infinity;
      for (const x of barCols) {
        if (x < detMinX) detMinX = x;
        if (x > detMaxX) detMaxX = x;
        for (let y = yTop; y <= yBot; y++) {
          const idx = y * width + x;
          noBeamNoStaff[idx] = 0;
          barlineFreeNoStaff[idx] = 0;
        }
      }

      const baseL =
        bar.kind === 'single'
          ? 3
          : bar.kind === 'repeat-start'
            ? g * 0.6
            : g * 0.45;
      const baseR =
        bar.kind === 'single'
          ? 3
          : bar.kind === 'final' || bar.kind === 'repeat-end'
            ? g * 0.6
            : g * 0.45;
      zones.push({
        minX: Number.isFinite(detMinX) ? Math.min(bar.x - baseL, detMinX - 1.5) : bar.x - baseL,
        maxX: Number.isFinite(detMaxX) ? Math.max(bar.x + baseR, detMaxX + 1.5) : bar.x + baseR,
      });
    }

    barZonesBySysId.set(sys.id, zones);
  }

  const ledgerLinesBySysId = new Map<string, GuidedLedgerLine[]>();
  for (const ll of ledgerLines) {
    const list = ledgerLinesBySysId.get(ll.systemId) ?? [];
    list.push(ll);
    ledgerLinesBySysId.set(ll.systemId, list);
  }

  for (const sys of systems) {
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysLedgers = ledgerLinesBySysId.get(sys.id) ?? [];
    const hasNearbyLedger = (cx: number, cy: number, g: number) =>
      sysLedgers.some(
        (ll) => cx >= ll.x0 - g * 0.45 && cx <= ll.x1 + g * 0.45 && Math.abs(ll.y - cy) <= g * 1.15
      );
    const firstInteriorBar =
      sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)
        ?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );

    const sysBarZones = barZonesBySysId.get(sys.id) ?? [];
    const barBoundaries = sysBars.filter((b) => b.x > contentStartX + 12);
    const boundaries: Array<{ x: number; bar?: GuidedBarline }> = barBoundaries.map((b) => ({
      x: b.x,
      bar: b,
    }));
    if (boundaries.length === 0 || boundaries[boundaries.length - 1].x < sys.rightX - 18) {
      boundaries.push({ x: sys.rightX });
    }

    let prevX = contentStartX;
    let prevBar: GuidedBarline | undefined;
    for (const boundary of boundaries) {
      const endX = boundary.x;
      const endBar = boundary.bar;
      const midGeom = getSystemGeometryAtX(sys, (prevX + endX) / 2);
      const lineGap = midGeom.lineGap;
      if (endX - prevX < lineGap * 1.4) {
        prevX = endX;
        prevBar = endBar;
        continue;
      }

      const leftClear = !prevBar
        ? 3
        : prevBar.kind === 'single'
          ? 3
          : prevBar.kind === 'final' || prevBar.kind === 'repeat-end'
            ? Math.max(7, Math.ceil(lineGap * 0.65))
            : prevBar.kind === 'repeat-start'
              ? Math.max(7, Math.ceil(lineGap * 0.6))
              : Math.max(5, Math.ceil(lineGap * 0.48));
      const rightClear = !endBar
        ? 4
        : endBar.kind === 'single'
          ? 4
          : endBar.kind === 'repeat-start'
            ? Math.max(7, Math.ceil(lineGap * 0.65))
            : endBar.kind === 'repeat-end'
              ? Math.max(7, Math.ceil(lineGap * 0.6))
              : Math.max(5, Math.ceil(lineGap * 0.48));

      const rx = Math.max(3.2, lineGap * 0.52);
      const ry = Math.max(2.5, lineGap * 0.39);
      const xStart = Math.max(Math.ceil(rx) + 2, Math.floor(prevX + leftClear));
      const xEnd = Math.min(width - Math.ceil(rx) - 2, Math.ceil(endX - rightClear));
      const step = lineGap >= 18 ? 2 : 1;

      interface RawCand {
        cx: number;
        cy: number;
        fill: 'filled' | 'hollow';
        score: number;
      }
      const raw: RawCand[] = [];

      const barLedgers = sysLedgers.filter((ll) => ll.x1 >= xStart - lineGap && ll.x0 <= xEnd + lineGap);
      const barExtraTop = barLedgers.reduce(
        (acc, ll) => (ll.staffPos > 8 ? Math.min(acc, ll.y - ry - 2) : acc),
        Infinity
      );
      const barExtraBot = barLedgers.reduce(
        (acc, ll) => (ll.staffPos < 0 ? Math.max(acc, ll.y + ry + 2) : acc),
        -Infinity
      );

      for (let cx = xStart; cx <= xEnd; cx += step) {
        const geom = getSystemGeometryAtX(sys, cx);
        let yTop = Math.max(Math.ceil(ry) + 2, Math.floor(geom.topY - geom.lineGap * 2.4));
        let yBot = Math.min(height - Math.ceil(ry) - 2, Math.ceil(geom.bottomY + geom.lineGap * 2.4));
        if (Number.isFinite(barExtraTop)) {
          yTop = Math.max(Math.ceil(ry) + 2, Math.min(yTop, Math.floor(barExtraTop)));
        }
        if (Number.isFinite(barExtraBot)) {
          yBot = Math.min(height - Math.ceil(ry) - 2, Math.max(yBot, Math.ceil(barExtraBot)));
        }

        for (let cy = yTop; cy <= yBot; cy += step) {
          if (beamMask[cy * width + cx] === 1) continue;

          let innerInk = 0;
          let innerTotal = 0;
          let ringInk = 0;
          let ringTotal = 0;

          const xMin = Math.floor(cx - rx);
          const xMax = Math.ceil(cx + rx);
          const yMin = Math.floor(cy - ry);
          const yMax = Math.ceil(cy + ry);

          for (let y = yMin; y <= yMax; y++) {
            const dy = (y - cy) / ry;
            const off = y * width;
            for (let x = xMin; x <= xMax; x++) {
              const dx = (x - cx) / rx;
              const distSq = dx * dx + dy * dy;
              if (distSq <= 1.05) {
                const val = noBeamNoStaff[off + x];
                if (distSq <= 0.24) {
                  innerInk += val;
                  innerTotal++;
                } else {
                  ringInk += val;
                  ringTotal++;
                }
              }
            }
          }

          if (innerTotal === 0 || ringTotal === 0) continue;
          const innerRatio = innerInk / innerTotal;
          const ringRatio = ringInk / ringTotal;
          const fullRatio = (innerInk + ringInk) / (innerTotal + ringTotal);

          const horizMid = countRegionInk(noBeamNoStaff, width, height, cx - rx * 0.85, cy - 1, cx + rx * 0.85, cy + 1);
          const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;

          if (innerRatio >= 0.68 && fullRatio >= 0.6 && horizFill >= 0.48) {
            const above = countRegionInk(bin, width, height, cx - rx * 0.4, cy - ry * 1.9, cx + rx * 0.4, cy - ry * 1.15);
            const below = countRegionInk(bin, width, height, cx - rx * 0.4, cy + ry * 1.15, cx + rx * 0.4, cy + ry * 1.9);
            const aboveRatio = above.total > 0 ? above.ink / above.total : 1;
            const belowRatio = below.total > 0 ? below.ink / below.total : 1;
            if (aboveRatio < 0.78 || belowRatio < 0.78) {
              const ledgerBonus = hasNearbyLedger(cx, cy, geom.lineGap) ? 6 : 0;
              raw.push({ cx, cy, fill: 'filled', score: fullRatio * 100 + innerRatio * 40 + ledgerBonus });
            }
          } else if (innerRatio <= 0.36 && ringRatio >= 0.36 && fullRatio >= 0.28) {
            const topOrig = countRegionInk(bin, width, height, cx - rx * 0.5, cy - ry * 1.15, cx + rx * 0.5, cy - ry * 0.4);
            const botOrig = countRegionInk(bin, width, height, cx - rx * 0.5, cy + ry * 0.4, cx + rx * 0.5, cy + ry * 1.15);
            const topClean = countRegionInk(noBeamNoStaff, width, height, cx - rx * 0.65, cy - ry * 1.05, cx + rx * 0.65, cy - ry * 0.3);
            const botClean = countRegionInk(noBeamNoStaff, width, height, cx - rx * 0.65, cy + ry * 0.3, cx + rx * 0.65, cy + ry * 1.05);
            const leftArc = countRegionInk(noBeamNoStaff, width, height, cx - rx * 1.1, cy - ry * 0.5, cx - rx * 0.4, cy + ry * 0.5);
            const rightArc = countRegionInk(noBeamNoStaff, width, height, cx + rx * 0.4, cy - ry * 0.5, cx + rx * 1.1, cy + ry * 0.5);
            const leftOut = countRegionInk(noBeamNoStaff, width, height, cx - rx * 1.65, cy - ry * 0.4, cx - rx * 1.15, cy + ry * 0.4);
            const rightOut = countRegionInk(noBeamNoStaff, width, height, cx + rx * 1.15, cy - ry * 0.4, cx + rx * 1.65, cy + ry * 0.4);

            const topR = topOrig.total > 0 ? topOrig.ink / topOrig.total : 0;
            const botR = botOrig.total > 0 ? botOrig.ink / botOrig.total : 0;
            const topCleanR = topClean.total > 0 ? topClean.ink / topClean.total : 0;
            const botCleanR = botClean.total > 0 ? botClean.ink / botClean.total : 0;
            const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
            const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;
            const lOutR = leftOut.total > 0 ? leftOut.ink / leftOut.total : 0;
            const rOutR = rightOut.total > 0 ? rightOut.ink / rightOut.total : 0;

            if (
              topR >= 0.32 &&
              botR >= 0.32 &&
              (topCleanR >= 0.16 || botCleanR >= 0.16) &&
              topCleanR >= 0.08 &&
              botCleanR >= 0.08 &&
              leftR >= 0.28 &&
              rightR >= 0.28 &&
              lOutR < 0.65 &&
              rOutR < 0.65
            ) {
              const ledgerBonus = hasNearbyLedger(cx, cy, geom.lineGap) ? 6 : 0;
              raw.push({ cx, cy, fill: 'hollow', score: ringRatio * 100 + (1 - innerRatio) * 30 + ledgerBonus });
            }
          }
        }
      }

      // Suppress inter-note phantoms sitting between stacked hollow noteheads (e.g., thirds):
      // 1) Any 'filled' candidate strictly between two hollow bands ~0.80..1.45 * lineGap apart in the same column
      //    is caused by the two thick kissing rims filling the center ellipse (not a real filled notehead).
      // 2) In a vertical column of alternating real/phantom hollow bands [b0, b1, b2, ...] spaced ~0.5 * lineGap apart,
      //    odd-length chains (>= 3) represent (k+1) real notes at even indices and k phantoms at odd indices.
      const suppressedCandIndices = new Set<number>();
      const hollowIndices = raw
        .map((c, idx) => (c.fill === 'hollow' ? idx : -1))
        .filter((idx) => idx >= 0);

      // Cluster hollow candidates into unique (x-column, y-band) representatives sorted by score
      const hollowByScore = [...hollowIndices].sort((a, b) => raw[b].score - raw[a].score);
      interface HollowBand {
        cx: number;
        cy: number;
        score: number;
      }
      const bands: HollowBand[] = [];
      for (const idx of hollowByScore) {
        const c = raw[idx];
        const dup = bands.some(
          (b) => Math.abs(b.cx - c.cx) < lineGap * 0.55 && Math.abs(b.cy - c.cy) < lineGap * 0.24
        );
        if (!dup) bands.push({ cx: c.cx, cy: c.cy, score: c.score });
      }

      // 1) Suppress filled candidates trapped between two stacked hollow noteheads in the same column
      for (let idx = 0; idx < raw.length; idx++) {
        const c = raw[idx];
        if (c.fill !== 'filled') continue;
        const colBands = bands
          .filter((b) => Math.abs(b.cx - c.cx) <= lineGap * 0.58)
          .sort((a, b) => a.cy - b.cy);
        if (colBands.length < 2) continue;
        let trapped = false;
        for (let bi = 0; bi < colBands.length - 1; bi++) {
          const upper = colBands[bi];
          if (upper.cy >= c.cy) break;
          for (let bj = bi + 1; bj < colBands.length; bj++) {
            const lower = colBands[bj];
            if (lower.cy <= c.cy) continue;
            const span = lower.cy - upper.cy;
            if (span >= lineGap * 0.76 && span <= lineGap * 1.48) {
              trapped = true;
              break;
            }
            if (span > lineGap * 1.48) break;
          }
          if (trapped) break;
        }
        if (trapped) suppressedCandIndices.add(idx);
      }

      // 2) Suppress odd-index hollow phantom bands in odd-length chains (>= 3)
      const usedBand = new Uint8Array(bands.length);
      for (let bi = 0; bi < bands.length; bi++) {
        if (usedBand[bi]) continue;
        const seed = bands[bi];
        const colBands = bands
          .map((b, idx) => ({ b, idx }))
          .filter(({ b, idx }) => !usedBand[idx] && Math.abs(b.cx - seed.cx) <= lineGap * 0.55)
          .sort((a, b) => a.b.cy - b.b.cy);

        let ci = 0;
        while (ci < colBands.length) {
          const chain = [colBands[ci]];
          let cj = ci + 1;
          while (cj < colBands.length) {
            const dy = colBands[cj].b.cy - chain[chain.length - 1].b.cy;
            if (dy >= lineGap * 0.35 && dy <= lineGap * 0.68) {
              chain.push(colBands[cj]);
              cj++;
            } else if (dy < lineGap * 0.35) {
              cj++;
            } else {
              break;
            }
          }
          if (chain.length >= 3 && chain.length % 2 === 1) {
            for (const item of chain) usedBand[item.idx] = 1;
            const phantomBands = chain.filter((_, k) => k % 2 === 1).map((item) => item.b);
            for (const idx of hollowIndices) {
              const c = raw[idx];
              if (
                phantomBands.some(
                  (pb) =>
                    Math.abs(c.cx - pb.cx) <= lineGap * 0.55 &&
                    Math.abs(c.cy - pb.cy) <= lineGap * 0.24
                )
              ) {
                suppressedCandIndices.add(idx);
              }
            }
          }
          ci = cj > ci ? cj : ci + 1;
        }
      }

      const filteredRaw =
        suppressedCandIndices.size > 0
          ? raw.filter((_, idx) => !suppressedCandIndices.has(idx))
          : raw;

      filteredRaw.sort((a, b) => b.score - a.score);
      const kept: RawCand[] = [];
      for (const cand of filteredRaw) {
        const overlaps = kept.some(
          (k) => Math.abs(k.cx - cand.cx) < lineGap * 0.92 && Math.abs(k.cy - cand.cy) < lineGap * 0.78
        );
        if (!overlaps) kept.push(cand);
      }
      kept.sort((a, b) => a.cx - b.cx);

      // Filter beam-trap hollow phantoms & lyric/text blobs below/above staff
      for (const cand of kept) {
        const geom = getSystemGeometryAtX(sys, cand.cx);
        const nearLedger = hasNearbyLedger(cand.cx, cand.cy, geom.lineGap);
        if (cand.fill === 'hollow') {
          const sharesColumnWithFilled = kept.some(
            (other) =>
              other.fill === 'filled' &&
              Math.abs(other.cx - cand.cx) < geom.lineGap * 1.15 &&
              Math.abs(other.cy - cand.cy) >= geom.lineGap * 0.8
          );
          if (sharesColumnWithFilled && !nearLedger) continue;
        }

        if (sysBarZones.some((z) => cand.cx >= z.minX && cand.cx <= z.maxX)) continue;
        const stem = hasVerticalStem(barlineFreeNoStaff, width, height, cand.cx, cand.cy, geom.lineGap);
        if (cand.fill === 'filled' && stem.direction === 'none') continue;
        if (
          cand.fill === 'hollow' &&
          stem.direction === 'none' &&
          !nearLedger &&
          (kept.length > 2 ||
            cand.cy < geom.topY - geom.lineGap * 1.2 ||
            cand.cy > geom.bottomY + geom.lineGap * 1.2)
        ) {
          continue;
        }
        if (
          cand.cy > geom.bottomY + geom.lineGap * 1.15 &&
          !nearLedger &&
          !(stem.direction === 'up' && stem.tipY <= geom.bottomY + 3)
        ) {
          continue;
        }
        if (
          cand.cy < geom.topY - geom.lineGap * 1.15 &&
          !nearLedger &&
          !(stem.direction === 'down' && stem.tipY >= geom.topY - 3)
        ) {
          continue;
        }

        const staffPos = yToStaffPos(sys, cand.cx, cand.cy);
        const snappedY = staffPosToY(sys, cand.cx, staffPos);
        const preliminaryPitch = staffPosToPitch(staffPos, 'treble', 0, 'none');

        allNoteheads.push({
          id: `nh-${sys.id}-${allNoteheads.length + 1}`,
          systemId: sys.id,
          x: cand.cx,
          y: snappedY,
          fill: 'filled',
          staffPos,
          preliminaryPitch,
          stemDirection: 'up',
          stemLength: Math.round(geom.lineGap * 3),
          beamLevel: 0,
          dots: 0,
          noteType: 'quarter',
          durationBeats: 1,
          localAccidental: 'none',
        });
      }

      prevX = endX;
      prevBar = endBar;
    }
  }

  const noteheads = recomputeGuidedNoteheads(allNoteheads, systems, clefs, keyFifths, keyBoxes);
  const finalLedgerLines =
    existingLedgerLines !== undefined
      ? ledgerLines
      : ledgerLines.filter((ll) => {
          const sys = systems.find((s) => s.id === ll.systemId);
          if (!sys) return false;
          const g = getSystemGeometryAtX(sys, (ll.x0 + ll.x1) / 2).lineGap;
          return noteheads.some(
            (nh) =>
              nh.systemId === ll.systemId &&
              nh.x >= ll.x0 - g * 0.55 &&
              nh.x <= ll.x1 + g * 0.55 &&
              (ll.staffPos < 0 ? nh.staffPos <= ll.staffPos : nh.staffPos >= ll.staffPos)
          );
        });

  return {
    noteheads,
    ledgerLines: finalLedgerLines,
    beamSpans,
  };
}

function detectBeamLevelForTip(
  noStaff: Uint8Array,
  width: number,
  height: number,
  tipY: number,
  stemX: number,
  dir: 'up' | 'down',
  lineGap: number,
  noteY?: number
): 0 | 1 | 2 {
  if (width <= 0 || height <= 0) return 0;
  const tipYInt = Math.round(tipY);
  const stemXInt = Math.round(stemX);
  const headClearance = Math.max(4, Math.round(lineGap * 0.55));
  const noteYInt = noteY !== undefined ? Math.round(noteY) : undefined;

  // Locate actual left/right edges of the stem shaft so thick (2-3px) stems do not leak into flag ink counts.
  let shaftY0 =
    dir === 'up'
      ? tipYInt + Math.max(3, Math.round(lineGap * 0.35))
      : tipYInt - Math.max(6, Math.round(lineGap * 1.15));
  let shaftY1 =
    dir === 'up'
      ? tipYInt + Math.max(6, Math.round(lineGap * 1.15))
      : tipYInt - Math.max(3, Math.round(lineGap * 0.35));
  if (noteYInt !== undefined) {
    if (dir === 'up') shaftY1 = Math.min(shaftY1, noteYInt - 3);
    else shaftY0 = Math.max(shaftY0, noteYInt + 3);
  }
  shaftY0 = Math.max(0, shaftY0);
  shaftY1 = Math.min(height - 1, shaftY1);

  const isShaftCol = (cx: number): boolean => {
    if (cx < 0 || cx >= width || shaftY1 - shaftY0 + 1 < 4) return false;
    let ink = 0;
    const total = shaftY1 - shaftY0 + 1;
    for (let y = shaftY0; y <= shaftY1; y++) {
      if (noStaff[y * width + cx] === 1) ink++;
    }
    return ink / total >= 0.8;
  };

  let stemRightEdge = stemXInt;
  for (let dx = 1; dx <= 2; dx++) {
    if (isShaftCol(stemXInt + dx)) stemRightEdge = stemXInt + dx;
    else break;
  }
  let stemLeftEdge = stemXInt;
  for (let dx = 1; dx <= 2; dx++) {
    if (isShaftCol(stemXInt - dx)) stemLeftEdge = stemXInt - dx;
    else break;
  }

  const outerPad = Math.max(2, Math.round(lineGap * 0.22));
  const rawY0 = dir === 'up' ? tipYInt - outerPad : tipYInt - Math.round(lineGap * 1.65);
  const rawY1 = dir === 'up' ? tipYInt + Math.round(lineGap * 1.65) : tipYInt + outerPad;
  const y0 = Math.max(
    0,
    dir === 'down' && noteYInt !== undefined ? Math.max(rawY0, noteYInt + headClearance) : rawY0
  );
  const y1 = Math.min(
    height - 1,
    dir === 'up' && noteYInt !== undefined ? Math.min(rawY1, noteYInt - headClearance) : rawY1
  );
  if (y1 - y0 < 4) return 0;

  const tipBandY0 =
    dir === 'up' ? y0 : Math.max(y0, tipYInt - Math.round(lineGap * 0.95));
  const tipBandY1 =
    dir === 'up' ? Math.min(y1, tipYInt + Math.round(lineGap * 0.95)) : y1;

  const rightX0 = Math.max(0, stemRightEdge + 1);
  const rightX1 = Math.min(width - 1, stemRightEdge + Math.max(5, Math.round(lineGap * 1.05)));
  const rightBox =
    rightX0 <= rightX1
      ? countRegionInk(noStaff, width, height, rightX0, y0, rightX1, y1)
      : { ink: 0, total: 0 };
  const rightNearTip =
    rightX0 <= rightX1 && tipBandY0 <= tipBandY1
      ? countRegionInk(
          noStaff,
          width,
          height,
          rightX0,
          tipBandY0,
          Math.min(rightX1, stemRightEdge + Math.max(4, Math.round(lineGap * 0.85))),
          tipBandY1
        )
      : { ink: 0, total: 0 };
  let rightActiveCols = 0;
  for (let x = rightX0; x <= rightX1; x++) {
    for (let y = y0; y <= y1; y++) {
      if (noStaff[y * width + x] === 1) {
        rightActiveCols++;
        break;
      }
    }
  }

  const leftX0 = Math.max(0, stemLeftEdge - Math.max(5, Math.round(lineGap * 1.05)));
  const leftX1 = Math.min(width - 1, stemLeftEdge - 1);
  const leftTipBox =
    leftX0 <= leftX1 && tipBandY0 <= tipBandY1
      ? countRegionInk(noStaff, width, height, leftX0, tipBandY0, leftX1, tipBandY1)
      : { ink: 0, total: 0 };
  const leftNearTip =
    leftX0 <= leftX1 && tipBandY0 <= tipBandY1
      ? countRegionInk(
          noStaff,
          width,
          height,
          Math.max(leftX0, stemLeftEdge - Math.max(3, Math.round(lineGap * 0.35))),
          tipBandY0,
          leftX1,
          tipBandY1
        )
      : { ink: 0, total: 0 };

  const rightRatio = rightBox.total > 0 ? rightBox.ink / rightBox.total : 0;
  const leftTipRatio = leftTipBox.total > 0 ? leftTipBox.ink / leftTipBox.total : 0;

  const minRightCols = Math.max(3, Math.round(lineGap * 0.22));
  const minRightInk = Math.max(5, Math.round(lineGap * 0.5));
  const rightHit =
    rightNearTip.ink >= 2 &&
    rightActiveCols >= minRightCols &&
    rightBox.ink >= minRightInk &&
    rightRatio >= 0.055;

  const minLeftInk = Math.max(7, Math.round(lineGap * 0.65));
  const leftHit =
    leftNearTip.ink >= 2 && leftTipBox.ink >= minLeftInk && leftTipRatio >= 0.14;

  if (!rightHit && !leftHit) return 0;

  const dirSign = rightHit && (!leftHit || rightRatio >= leftTipRatio) ? 1 : -1;
  const baseEdge = dirSign === 1 ? stemRightEdge : stemLeftEdge;
  const chosenRatio = dirSign === 1 ? rightRatio : leftTipRatio;
  const minRun = lineGap < 9 ? 1 : 2;
  const maxDx = Math.max(4, Math.round(lineGap * 0.9));
  let totalCols = 0;
  let secCols = 0;
  for (let dx = 1; dx <= maxDx; dx++) {
    const checkX = baseEdge + dirSign * dx;
    if (checkX < 0 || checkX >= width) continue;
    totalCols++;
    const runs: number[] = [];
    let curRun = 0;
    for (let y = y0; y <= y1; y++) {
      if (noStaff[y * width + checkX] === 1) {
        curRun++;
      } else if (curRun > 0) {
        runs.push(curRun);
        curRun = 0;
      }
    }
    if (curRun > 0) runs.push(curRun);
    const sigRuns = runs.filter((len) => len >= minRun);
    const hasMergedDouble = sigRuns.some((len) => len >= Math.max(4, lineGap * 0.92));
    if ((sigRuns.length >= 2 || hasMergedDouble) && chosenRatio >= 0.18) {
      secCols++;
    }
  }
  if (totalCols >= 3 && secCols >= Math.max(2, Math.ceil(totalCols * 0.55))) {
    return 2;
  }
  return 1;
}

function isSystemPolyphonic(sys: GuidedStaffSystem, sysNotes: GuidedNotehead[]): boolean {
  if (sysNotes.some((n) => n.stemDirection === 'both' || n.voice === 2 || n.voice === 'both')) {
    return true;
  }
  const avgGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  for (let i = 0; i < sysNotes.length; i++) {
    const a = sysNotes[i];
    if (a.stemDirection !== 'up' && a.stemDirection !== 'down') continue;
    for (let j = i + 1; j < sysNotes.length; j++) {
      const b = sysNotes[j];
      if (Math.abs(a.x - b.x) <= avgGap * 1.65) {
        if (
          (a.stemDirection === 'up' && b.stemDirection === 'down') ||
          (a.stemDirection === 'down' && b.stemDirection === 'up')
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasVerticalStemInkBetween(
  noStaff: Uint8Array,
  width: number,
  height: number,
  stemX: number,
  y0: number,
  y1: number,
  xTol = 1
): boolean {
  const ys = Math.max(0, Math.round(Math.min(y0, y1)));
  const ye = Math.min(height - 1, Math.round(Math.max(y0, y1)));
  const span = ye - ys;
  if (span < 4) return false;
  let hits = 0;
  for (let y = ys; y <= ye; y++) {
    let found = false;
    for (let dx = -xTol; dx <= xTol; dx++) {
      const xx = Math.round(stemX + dx);
      if (xx >= 0 && xx < width && noStaff[y * width + xx] === 1) {
        found = true;
        break;
      }
    }
    if (found) hits++;
  }
  return hits / span >= 0.48;
}

function detectSecondaryBeamAtOffset(
  noStaff: Uint8Array,
  width: number,
  height: number,
  xCenter: number,
  beamSpineY: number,
  side: 'up' | 'down',
  lineGap: number,
  noteY?: number,
  opts?: {
    primaryThickness?: number;
    yAtX?: (x: number) => number;
    leftLimitX?: number;
    rightLimitX?: number;
    allowLeft?: boolean;
    allowRight?: boolean;
  }
): 1 | 2 {
  const pThick = opts?.primaryThickness ?? Math.max(2.5, lineGap * 0.38);
  const outerPad = Math.max(2, Math.ceil(pThick * 0.75) + 1);
  const minRun = lineGap < 9 ? 1 : 2;
  const mergedThreshold = Math.max(pThick * 1.65, lineGap * 0.90);
  const minGapFromStem = Math.max(2, Math.round(lineGap * 0.14));
  const maxReach = lineGap * 0.85;

  const evalWindow = (wx0: number, wx1: number): boolean => {
    const startX = Math.max(0, Math.round(wx0));
    const endX = Math.min(width - 1, Math.round(wx1));
    const totalCols = endX - startX + 1;
    if (totalCols < 3) return false;

    let secCols = 0;
    for (let cx = startX; cx <= endX; cx++) {
      const spineY = opts?.yAtX ? opts.yAtX(cx) : beamSpineY;
      const maxInward =
        noteY !== undefined
          ? Math.max(
              Math.round(lineGap * 0.45),
              Math.min(lineGap * 1.25, Math.abs(noteY - spineY) - lineGap * 0.65)
            )
          : lineGap * 1.15;
      const y0 =
        side === 'up'
          ? Math.max(0, Math.floor(spineY - outerPad))
          : Math.max(0, Math.floor(spineY - maxInward));
      const y1 =
        side === 'up'
          ? Math.min(height - 1, Math.ceil(spineY + maxInward))
          : Math.min(height - 1, Math.ceil(spineY + outerPad));

      const runs: { yTop: number; yBot: number; len: number }[] = [];
      let curStart = -1;
      for (let y = y0; y <= y1; y++) {
        if (noStaff[y * width + cx] === 1) {
          if (curStart < 0) curStart = y;
        } else if (curStart >= 0) {
          runs.push({ yTop: curStart, yBot: y - 1, len: y - curStart });
          curStart = -1;
        }
      }
      if (curStart >= 0) {
        runs.push({ yTop: curStart, yBot: y1, len: y1 - curStart + 1 });
      }

      const sigRuns = runs.filter((r) => r.len >= minRun);
      const hasMergedDouble = sigRuns.some((r) => r.len >= mergedThreshold);
      const hasSeparatedSecondary =
        sigRuns.length >= 2 &&
        sigRuns.some((r) => {
          const midY = (r.yTop + r.yBot) / 2;
          const inwardDist = side === 'up' ? midY - spineY : spineY - midY;
          return inwardDist >= Math.max(2, pThick * 0.65) && inwardDist <= lineGap * 1.18;
        });

      if (hasMergedDouble || hasSeparatedSecondary) {
        secCols++;
      }
    }

    return secCols >= Math.max(3, Math.ceil(totalCols * 0.55));
  };

  if (opts?.allowLeft !== false) {
    const leftBound = Math.max(opts?.leftLimitX ?? xCenter - maxReach, xCenter - maxReach);
    if (evalWindow(leftBound, xCenter - minGapFromStem)) return 2;
  }
  if (opts?.allowRight !== false) {
    const rightBound = Math.min(opts?.rightLimitX ?? xCenter + maxReach, xCenter + maxReach);
    if (evalWindow(xCenter + minGapFromStem, rightBound)) return 2;
  }
  return 1;
}

function detectNoteheadFillAt(
  noBeamNoStaff: Uint8Array,
  bin: Uint8Array,
  noStaff: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  lineGap: number
): 'filled' | 'hollow' {
  const rx = Math.max(3.2, lineGap * 0.52);
  const ry = Math.max(2.5, lineGap * 0.39);
  const sampleAt = (ox: number, oy: number): { innerRatio: number; ringRatio: number; fullRatio: number; horizFill: number } => {
    let innerInk = 0;
    let innerTotal = 0;
    let ringInk = 0;
    let ringTotal = 0;
    const xMin = Math.max(0, Math.floor(ox - rx));
    const xMax = Math.min(width - 1, Math.ceil(ox + rx));
    const yMin = Math.max(0, Math.floor(oy - ry));
    const yMax = Math.min(height - 1, Math.ceil(oy + ry));
    for (let y = yMin; y <= yMax; y++) {
      const dy = (y - oy) / ry;
      const off = y * width;
      for (let x = xMin; x <= xMax; x++) {
        const dx = (x - ox) / rx;
        const distSq = dx * dx + dy * dy;
        if (distSq <= 1.05) {
          const val = noBeamNoStaff[off + x];
          if (distSq <= 0.24) {
            innerInk += val;
            innerTotal++;
          } else {
            ringInk += val;
            ringTotal++;
          }
        }
      }
    }
    const innerRatio = innerTotal > 0 ? innerInk / innerTotal : 0;
    const ringRatio = ringTotal > 0 ? ringInk / ringTotal : 0;
    const fullRatio = innerTotal + ringTotal > 0 ? (innerInk + ringInk) / (innerTotal + ringTotal) : 0;
    const horizMid = countRegionInk(noBeamNoStaff, width, height, ox - rx * 0.85, oy - 1, ox + rx * 0.85, oy + 1);
    const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;
    return { innerRatio, ringRatio, fullRatio, horizFill };
  };

  let best = sampleAt(cx, cy);
  let bestOx = cx;
  let bestOy = cy;
  const maxShift = Math.max(1, Math.round(lineGap * 0.2));
  for (let dy = -maxShift; dy <= maxShift; dy += maxShift) {
    for (let dx = -maxShift; dx <= maxShift; dx += maxShift) {
      if (dx === 0 && dy === 0) continue;
      const s = sampleAt(cx + dx, cy + dy);
      if (s.fullRatio > best.fullRatio) {
        best = s;
        bestOx = cx + dx;
        bestOy = cy + dy;
      }
    }
  }

  if (best.innerRatio >= 0.56 && best.fullRatio >= 0.5 && best.horizFill >= 0.42) {
    return 'filled';
  }
  if (best.innerRatio <= 0.4 && best.ringRatio >= 0.28) {
    const topOrig = countRegionInk(bin, width, height, bestOx - rx * 0.5, bestOy - ry * 1.15, bestOx + rx * 0.5, bestOy - ry * 0.4);
    const botOrig = countRegionInk(bin, width, height, bestOx - rx * 0.5, bestOy + ry * 0.4, bestOx + rx * 0.5, bestOy + ry * 1.15);
    const leftArc = countRegionInk(noStaff, width, height, bestOx - rx * 1.1, bestOy - ry * 0.5, bestOx - rx * 0.4, bestOy + ry * 0.5);
    const rightArc = countRegionInk(noStaff, width, height, bestOx + rx * 0.4, bestOy - ry * 0.5, bestOx + rx * 1.1, bestOy + ry * 0.5);
    const topR = topOrig.total > 0 ? topOrig.ink / topOrig.total : 0;
    const botR = botOrig.total > 0 ? botOrig.ink / botOrig.total : 0;
    const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
    const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;
    if (topR >= 0.25 && botR >= 0.25 && leftR >= 0.22 && rightR >= 0.22) {
      return 'hollow';
    }
  }
  return best.innerRatio >= 0.44 ? 'filled' : 'hollow';
}

export function detectGuidedStep4Stems(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  noteheads: GuidedNotehead[],
  barlines: GuidedBarline[] = [],
  clefs: GuidedClefItem[] = [],
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[],
  _existingBeamSpans?: GuidedBeamSpan[]
): { noteheads: GuidedNotehead[]; beams: GuidedBeam[]; beamSpans: GuidedBeamSpan[] } {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const beamMask = new Uint8Array(width * height);
  const beamSpans: GuidedBeamSpan[] = [];
  const rawSpansBySysId = new Map<string, RawDetectedBeamSpan[]>();
  for (const sys of systems) {
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const firstInteriorBar =
      sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)
        ?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    const rawSpans = markGuidedSystemBeams(noStaff, beamMask, width, height, sys, contentStartX, sys.rightX);
    rawSpansBySysId.set(sys.id, rawSpans);
    for (const sp of rawSpans) {
      beamSpans.push({
        id: `bs-${sys.id}-${beamSpans.length + 1}`,
        systemId: sys.id,
        startX: sp.startX,
        endX: sp.endX,
        startY: sp.startY,
        endY: sp.endY,
        meanThickness: sp.meanThickness,
      });
    }
  }
  const noBeamNoStaff = new Uint8Array(noStaff);
  for (let i = 0; i < beamMask.length; i++) {
    if (beamMask[i] === 1) noBeamNoStaff[i] = 0;
  }

  const rawStemByNoteId = new Map<
    string,
    {
      stem: ReturnType<typeof hasVerticalStem>;
      upBeam: 0 | 1 | 2;
      downBeam: 0 | 1 | 2;
      lineGap: number;
    }
  >();

  const minStemLenForLevel = (g: number, level: number) =>
    Math.round(
      g *
        (level >= 4
          ? 4.8
          : level === 3
            ? 4.2
            : level === 2
              ? 3.7
              : level === 1
                ? 3.2
                : 2.8)
    );

  const mutableNotes: GuidedNotehead[] = noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    if (!sys) return { ...nh };
    const geom = getSystemGeometryAtX(sys, nh.x);
    const detectedFill = detectNoteheadFillAt(
      noBeamNoStaff,
      bin,
      noStaff,
      width,
      height,
      nh.x,
      nh.y,
      geom.lineGap
    );
    const stem = hasVerticalStem(noStaff, width, height, nh.x, nh.y, geom.lineGap);

    if (stem.direction === 'both') {
      const upBeam =
        detectedFill === 'filled'
          ? detectBeamLevelForTip(noStaff, width, height, stem.tipY, stem.stemX, 'up', geom.lineGap, nh.y)
          : 0;
      const downBeam =
        detectedFill === 'filled'
          ? detectBeamLevelForTip(
              noStaff,
              width,
              height,
              stem.downTipY ?? nh.y,
              stem.downStemX ?? nh.x,
              'down',
              geom.lineGap,
              nh.y
            )
          : 0;
      rawStemByNoteId.set(nh.id, { stem, upBeam, downBeam, lineGap: geom.lineGap });
      if (getSystemVoiceCount(sys) === 1) {
        const upLen = Math.max(minStemLenForLevel(geom.lineGap, upBeam), stem.stemLength);
        const downLen = Math.max(
          minStemLenForLevel(geom.lineGap, downBeam),
          stem.downStemLength ?? stem.stemLength
        );
        const chosenDir: 'up' | 'down' =
          downBeam !== upBeam
            ? downBeam > upBeam
              ? 'down'
              : 'up'
            : downLen > upLen * 1.15
              ? 'down'
              : upLen > downLen * 1.15
                ? 'up'
                : nh.staffPos >= 4
                  ? 'down'
                  : 'up';
        const chosenLen = chosenDir === 'down' ? downLen : upLen;
        const chosenBeam = chosenDir === 'down' ? downBeam : upBeam;
        const noteType = deriveNoteType(detectedFill, chosenDir, chosenBeam);
        return {
          ...nh,
          fill: detectedFill,
          stemDirection: chosenDir,
          stemLength: chosenLen,
          beamLevel: chosenBeam,
          downStemLength: undefined,
          downBeamLevel: undefined,
          noteType,
          durationBeats: noteTypeToBeats(noteType, nh.dots),
        };
      }
      const noteType = deriveNoteType(detectedFill, 'both', upBeam);
      return {
        ...nh,
        fill: detectedFill,
        stemDirection: 'both' as StemDirection,
        stemLength: Math.max(minStemLenForLevel(geom.lineGap, upBeam), stem.stemLength),
        beamLevel: upBeam,
        downStemLength: Math.max(
          minStemLenForLevel(geom.lineGap, downBeam),
          stem.downStemLength ?? stem.stemLength
        ),
        downBeamLevel: downBeam,
        noteType,
        durationBeats: noteTypeToBeats(noteType, nh.dots),
      };
    }

    const beamLevel: 0 | 1 | 2 =
      stem.direction !== 'none' && detectedFill === 'filled'
        ? detectBeamLevelForTip(
            noStaff,
            width,
            height,
            stem.tipY,
            stem.stemX,
            stem.direction,
            geom.lineGap,
            nh.y
          )
        : 0;

    rawStemByNoteId.set(nh.id, {
      stem,
      upBeam: stem.direction === 'up' ? beamLevel : 0,
      downBeam: stem.direction === 'down' ? beamLevel : 0,
      lineGap: geom.lineGap,
    });

    const noteType = deriveNoteType(detectedFill, stem.direction, beamLevel);
    return {
      ...nh,
      fill: detectedFill,
      stemDirection: stem.direction,
      stemLength:
        stem.direction === 'none'
          ? 0
          : Math.max(minStemLenForLevel(geom.lineGap, beamLevel), stem.stemLength),
      beamLevel,
      downStemLength: undefined,
      downBeamLevel: undefined,
      noteType,
      durationBeats: noteTypeToBeats(noteType, nh.dots),
    };
  });

  // Disambiguate stacked two-voice notes in the same X-column:
  // when opposing stems exist in a column, upper notes own the up-stem and lower notes own the down-stem
  // instead of both receiving false 'both' (double) stems from the neighbor note's shaft.
  const stackedVoiceDirection = new Map<string, 'up' | 'down'>();
  for (const sys of systems) {
    if (getSystemVoiceCount(sys) === 1) continue;
    const sysColumnNotes = mutableNotes
      .filter((n) => n.systemId === sys.id)
      .sort((a, b) => a.x - b.x || a.y - b.y);

    const clusters: GuidedNotehead[][] = [];
    for (const nh of sysColumnNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const prevCluster = clusters[clusters.length - 1];
      if (prevCluster && Math.abs(nh.x - prevCluster[0].x) <= g * 1.25) {
        prevCluster.push(nh);
      } else {
        clusters.push([nh]);
      }
    }

    for (const cluster of clusters) {
      if (cluster.length < 2) continue;
      cluster.sort((a, b) => a.y - b.y);

      const hasUpInCluster = cluster.some(
        (n) => n.stemDirection === 'up' || n.stemDirection === 'both'
      );
      const hasDownInCluster = cluster.some(
        (n) => n.stemDirection === 'down' || n.stemDirection === 'both'
      );
      if (!hasUpInCluster || !hasDownInCluster) continue;

      const assignSingleSide = (nh: GuidedNotehead, side: 'up' | 'down') => {
        const info = rawStemByNoteId.get(nh.id);
        const g = info?.lineGap ?? getSystemGeometryAtX(sys, nh.x).lineGap;
        const targetBeam: 0 | 1 | 2 | 3 | 4 =
          side === 'up'
            ? info?.upBeam ?? nh.beamLevel
            : info?.downBeam ?? (nh.stemDirection === 'down' ? nh.beamLevel : 0);
        const targetLen =
          side === 'up'
            ? Math.max(Math.round(g * 2.5), info?.stem.stemLength ?? nh.stemLength)
            : Math.max(
                Math.round(g * 2.5),
                info?.stem.downStemLength ?? nh.downStemLength ?? nh.stemLength
              );

        nh.stemDirection = side;
        nh.stemLength = targetLen;
        nh.beamLevel = targetBeam;
        nh.downStemLength = undefined;
        nh.downBeamLevel = undefined;
        nh.noteType = deriveNoteType(nh.fill, side, targetBeam);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        stackedVoiceDirection.set(nh.id, side);
      };

      if (cluster.length === 2) {
        const [topNote, botNote] = cluster;
        if (topNote.stemDirection === 'both' || topNote.stemDirection === 'up') {
          assignSingleSide(topNote, 'up');
        }
        if (botNote.stemDirection === 'both' || botNote.stemDirection === 'down') {
          assignSingleSide(botNote, 'down');
        }
      } else {
        const midY = (cluster[0].y + cluster[cluster.length - 1].y) / 2;
        cluster.forEach((nh, idx) => {
          if (idx === 0 && (nh.stemDirection === 'both' || nh.stemDirection === 'up')) {
            assignSingleSide(nh, 'up');
          } else if (
            idx === cluster.length - 1 &&
            (nh.stemDirection === 'both' || nh.stemDirection === 'down')
          ) {
            assignSingleSide(nh, 'down');
          } else if (nh.stemDirection === 'both') {
            assignSingleSide(nh, nh.y <= midY ? 'up' : 'down');
          } else if (nh.stemDirection === 'up' || nh.stemDirection === 'down') {
            stackedVoiceDirection.set(nh.id, nh.stemDirection);
          }
        });
      }
    }
  }

  // Second-interval chord shared-stem resolution:
  // A displaced notehead in a 2nd interval sits on the opposite side of the shared chord stem
  // (right of an up-stem -> upStemSide = 'left'; left of a down-stem -> downStemSide = 'right').
  for (const sys of systems) {
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id);
    for (const nh of sysNotes) {
      if (nh.stemDirection !== 'none') continue;
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const rx = Math.max(4.5, g * 0.54);

      const upAnchor = sysNotes.find((anchor) => {
        if (anchor.id === nh.id) return false;
        if (anchor.stemDirection !== 'up' && anchor.stemDirection !== 'both') return false;
        if (nh.x <= anchor.x + g * 0.4 || nh.x - anchor.x > g * 1.65) return false;
        if (Math.abs(anchor.staffPos - nh.staffPos) > 2) return false;
        const anchorStemX =
          rawStemByNoteId.get(anchor.id)?.stem.stemX ?? getNoteheadStemX(anchor, 'up', g);
        const expectedLeftStemX = nh.x - rx * 0.9;
        if (Math.abs(anchorStemX - expectedLeftStemX) > g * 0.65) return false;
        const tipY = anchor.y - anchor.stemLength;
        return nh.y >= tipY - g * 0.5 && (nh.y <= anchor.y + g * 0.5 || hasVerticalStemInkBetween(noStaff, width, height, anchorStemX, anchor.y, nh.y));
      });

      if (upAnchor) {
        const anchorTipY = upAnchor.y - upAnchor.stemLength;
        const alignedLen = Math.max(Math.round(g * 2.5), Math.round(nh.y - anchorTipY));
        nh.stemDirection = 'up';
        nh.upStemSide = 'left';
        nh.stemLength = alignedLen;
        nh.beamLevel = upAnchor.beamLevel;
        nh.noteType = deriveNoteType(nh.fill, 'up', upAnchor.beamLevel);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        continue;
      }

      const downAnchor = sysNotes.find((anchor) => {
        if (anchor.id === nh.id) return false;
        if (anchor.stemDirection !== 'down' && anchor.stemDirection !== 'both') return false;
        if (anchor.x <= nh.x + g * 0.4 || anchor.x - nh.x > g * 1.65) return false;
        if (Math.abs(anchor.staffPos - nh.staffPos) > 2) return false;
        const aLen =
          anchor.stemDirection === 'both'
            ? (anchor.downStemLength ?? anchor.stemLength)
            : anchor.stemLength;
        const anchorStemX =
          rawStemByNoteId.get(anchor.id)?.stem.downStemX ??
          rawStemByNoteId.get(anchor.id)?.stem.stemX ??
          getNoteheadStemX(anchor, 'down', g);
        const expectedRightStemX = nh.x + rx * 0.9;
        if (Math.abs(anchorStemX - expectedRightStemX) > g * 0.65) return false;
        const tipY = anchor.y + aLen;
        return nh.y <= tipY + g * 0.5 && (nh.y >= anchor.y - g * 0.5 || hasVerticalStemInkBetween(noStaff, width, height, anchorStemX, nh.y, anchor.y));
      });

      if (downAnchor) {
        const aLen =
          downAnchor.stemDirection === 'both'
            ? (downAnchor.downStemLength ?? downAnchor.stemLength)
            : downAnchor.stemLength;
        const aBeam =
          downAnchor.stemDirection === 'both'
            ? (downAnchor.downBeamLevel ?? downAnchor.beamLevel)
            : downAnchor.beamLevel;
        const anchorTipY = downAnchor.y + aLen;
        const alignedLen = Math.max(Math.round(g * 2.5), Math.round(anchorTipY - nh.y));
        nh.stemDirection = 'down';
        nh.downStemSide = 'right';
        nh.stemLength = alignedLen;
        nh.beamLevel = aBeam;
        nh.noteType = deriveNoteType(nh.fill, 'down', aBeam);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
      }
    }
  }

  // Detect connected multi-note beams and align stem directions, lengths, and durations
  const detectedBeams: GuidedBeam[] = [];
  const beamThicknessById = new Map<string, number>();
  for (const sys of systems) {
    const rawSpans = rawSpansBySysId.get(sys.id) ?? [];
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id && n.fill === 'filled');

    for (const span of rawSpans) {
      const midG = getSystemGeometryAtX(sys, (span.startX + span.endX) / 2).lineGap;
      const upGroup: GuidedNotehead[] = [];
      const downGroup: GuidedNotehead[] = [];

      const matchesStemForBeam = (nh: GuidedNotehead, side: 'up' | 'down', g: number, beamY: number) => {
        const expectedSx = getNoteheadStemX(nh, side, g);
        const rawInfo = rawStemByNoteId.get(nh.id)?.stem;
        const rawSx = side === 'up' ? rawInfo?.stemX : rawInfo?.downStemX ?? rawInfo?.stemX;
        const sxCandidates =
          rawSx !== undefined && Math.abs(rawSx - expectedSx) <= g * 0.65
            ? [expectedSx, rawSx]
            : [expectedSx];
        return sxCandidates.some((sx) =>
          side === 'up'
            ? hasVerticalStemInkBetween(noStaff, width, height, sx, beamY + 2, nh.y - 2, 2) &&
              !hasVerticalStemInkBetween(noStaff, width, height, sx, beamY - g * 1.95, beamY - g * 0.95, 1)
            : hasVerticalStemInkBetween(noStaff, width, height, sx, nh.y + 2, beamY - 2, 2) &&
              !hasVerticalStemInkBetween(noStaff, width, height, sx, beamY + g * 0.95, beamY + g * 1.95, 1)
        );
      };

      for (const nh of sysNotes) {
        const g = getSystemGeometryAtX(sys, nh.x).lineGap;
        if (nh.x < span.startX - g * 0.95 || nh.x > span.endX + g * 0.95) continue;
        const beamY = span.yAtX(nh.x);
        const dy = beamY - nh.y;
        if (Math.abs(dy) < g * 0.85 || Math.abs(dy) > g * 7.2) continue;
        const stackedDir = stackedVoiceDirection.get(nh.id);

        if (dy < 0) {
          if (stackedDir === 'down') continue;
          if (matchesStemForBeam(nh, 'up', g, beamY)) {
            upGroup.push(nh);
          }
        } else {
          if (stackedDir === 'up') continue;
          if (matchesStemForBeam(nh, 'down', g, beamY)) {
            downGroup.push(nh);
          }
        }
      }

      const detectNoteBeamLevelAtSpine = (
        sortedGroup: GuidedNotehead[],
        idx: number,
        side: 'up' | 'down',
        yAtX: (x: number) => number,
        primaryThickness: number
      ): 1 | 2 => {
        const nh = sortedGroup[idx];
        const g = getSystemGeometryAtX(sys, nh.x).lineGap;
        const sx = getNoteheadStemX(nh, side, g);
        const prevNh = idx > 0 ? sortedGroup[idx - 1] : null;
        const nextNh = idx < sortedGroup.length - 1 ? sortedGroup[idx + 1] : null;
        const prevSx = prevNh
          ? getNoteheadStemX(prevNh, side, getSystemGeometryAtX(sys, prevNh.x).lineGap)
          : undefined;
        const nextSx = nextNh
          ? getNoteheadStemX(nextNh, side, getSystemGeometryAtX(sys, nextNh.x).lineGap)
          : undefined;
        return detectSecondaryBeamAtOffset(
          noStaff,
          width,
          height,
          sx,
          yAtX(sx),
          side,
          g,
          nh.y,
          {
            primaryThickness,
            yAtX,
            allowLeft: idx > 0,
            allowRight: idx < sortedGroup.length - 1,
            leftLimitX: prevSx !== undefined ? sx - (sx - prevSx) * 0.40 : undefined,
            rightLimitX: nextSx !== undefined ? sx + (nextSx - sx) * 0.40 : undefined,
          }
        );
      };

      const applyBeamGroup = (group: GuidedNotehead[], side: 'up' | 'down') => {
        if (group.length < 2) return;
        group.sort((a, b) => a.x - b.x);
        const first = group[0];
        const last = group[group.length - 1];
        if (last.x - first.x < midG * 0.9) return;

        const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
        const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
        const bx0 = Math.round(getNoteheadStemX(first, side, firstG));
        const bx1 = Math.round(getNoteheadStemX(last, side, lastG));
        const by0 = Math.round(span.yAtX(bx0));
        const by1 = Math.round(span.yAtX(bx1));

        const groupIds = group.map((n) => n.id);
        const groupIdSet = new Set(groupIds);
        const existingBeam = detectedBeams.find((bm) => {
          if (bm.systemId !== sys.id || bm.stemSide !== side) return false;
          const shared = bm.noteIds.filter((id) => groupIdSet.has(id)).length;
          return shared >= 2;
        });

        if (existingBeam) {
          // Parallel secondary beam span for an already-detected beam group:
          // keep outermost beam spine and evaluate each note's individual beamLevel (supports mixed durations like 1/8 + 1/16 + 1/8)
          const curMidY = (existingBeam.startY + existingBeam.endY) / 2;
          const newMidY = (by0 + by1) / 2;
          const isOuter = side === 'up' ? newMidY < curMidY : newMidY > curMidY;
          if (isOuter) {
            existingBeam.startX = bx0;
            existingBeam.startY = by0;
            existingBeam.endX = bx1;
            existingBeam.endY = by1;
            beamThicknessById.set(existingBeam.id, span.meanThickness);
          }
          const primaryThickness = beamThicknessById.get(existingBeam.id) ?? span.meanThickness;
          const mergedIds = Array.from(new Set([...existingBeam.noteIds, ...groupIds]));
          existingBeam.noteIds = mergedIds;
          const mergedNotes = sysNotes
            .filter((n) => mergedIds.includes(n.id))
            .sort((a, b) => a.x - b.x);
          const targetYFn = (x: number) => {
            const sp = Math.max(1, existingBeam.endX - existingBeam.startX);
            return existingBeam.startY + ((existingBeam.endY - existingBeam.startY) * (x - existingBeam.startX)) / sp;
          };
          let anyTwo = false;
          for (let i = 0; i < mergedNotes.length; i++) {
            const nh = mergedNotes[i];
            const g = getSystemGeometryAtX(sys, nh.x).lineGap;
            const sx = getNoteheadStemX(nh, side, g);
            const noteLvl = detectNoteBeamLevelAtSpine(
              mergedNotes,
              i,
              side,
              targetYFn,
              primaryThickness
            );
            const alignedLen = Math.max(
              minStemLenForLevel(g, noteLvl),
              Math.round(Math.abs(targetYFn(sx) - nh.y))
            );
            if (noteLvl === 2) anyTwo = true;
            if (nh.stemDirection === 'both' && getSystemVoiceCount(sys) >= 2) {
              if (side === 'up') {
                nh.stemLength = alignedLen;
                nh.beamLevel = noteLvl;
              } else {
                nh.downStemLength = alignedLen;
                nh.downBeamLevel = noteLvl;
              }
            } else {
              nh.stemDirection = side;
              nh.stemLength = alignedLen;
              nh.beamLevel = noteLvl;
              nh.downStemLength = undefined;
              nh.downBeamLevel = undefined;
            }
            nh.noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
            nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
          }
          existingBeam.beamLevel = anyTwo ? 2 : 1;
          return;
        }

        // Prevent a notehead from belonging to two separate beams on the same stem side
        const unclaimedGroup = group.filter(
          (nh) =>
            !detectedBeams.some(
              (bm) => bm.systemId === sys.id && bm.stemSide === side && bm.noteIds.includes(nh.id)
            )
        );
        if (unclaimedGroup.length < 2) return;
        unclaimedGroup.sort((a, b) => a.x - b.x);

        const uFirst = unclaimedGroup[0];
        const uLast = unclaimedGroup[unclaimedGroup.length - 1];
        const uFirstG = getSystemGeometryAtX(sys, uFirst.x).lineGap;
        const uLastG = getSystemGeometryAtX(sys, uLast.x).lineGap;
        const ubx0 = Math.round(getNoteheadStemX(uFirst, side, uFirstG));
        const ubx1 = Math.round(getNoteheadStemX(uLast, side, uLastG));
        const uby0 = Math.round(span.yAtX(ubx0));
        const uby1 = Math.round(span.yAtX(ubx1));

        let groupMaxLevel: 1 | 2 = 1;
        for (let i = 0; i < unclaimedGroup.length; i++) {
          const nh = unclaimedGroup[i];
          const g = getSystemGeometryAtX(sys, nh.x).lineGap;
          const sx = getNoteheadStemX(nh, side, g);
          const targetTipY = span.yAtX(sx);
          const noteLvl = detectNoteBeamLevelAtSpine(
            unclaimedGroup,
            i,
            side,
            span.yAtX,
            span.meanThickness
          );
          const alignedLen = Math.max(
            minStemLenForLevel(g, noteLvl),
            Math.round(Math.abs(targetTipY - nh.y))
          );
          if (noteLvl === 2) groupMaxLevel = 2;

          if (nh.stemDirection === 'both' && getSystemVoiceCount(sys) >= 2) {
            if (side === 'up') {
              nh.stemLength = alignedLen;
              nh.beamLevel = noteLvl;
            } else {
              nh.downStemLength = alignedLen;
              nh.downBeamLevel = noteLvl;
            }
          } else {
            nh.stemDirection = side;
            nh.stemLength = alignedLen;
            nh.beamLevel = noteLvl;
            nh.downStemLength = undefined;
            nh.downBeamLevel = undefined;
          }
          nh.noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
          nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        }

        const newBeamId = `beam-${sys.id}-${detectedBeams.length + 1}`;
        beamThicknessById.set(newBeamId, span.meanThickness);
        detectedBeams.push({
          id: newBeamId,
          systemId: sys.id,
          noteIds: unclaimedGroup.map((n) => n.id),
          stemSide: side,
          beamLevel: groupMaxLevel,
          startX: ubx0,
          startY: uby0,
          endX: ubx1,
          endY: uby1,
        });
      };

      applyBeamGroup(upGroup, 'up');
      applyBeamGroup(downGroup, 'down');
    }
  }

  // Polyphonic pre-assignment per system (only split Voice 1 / Voice 2 when voiceCount === 2 and opposing/double stems exist)
  const polySysIds = new Set<string>();
  const singleVoiceSysIds = new Set<string>();
  for (const sys of systems) {
    if (getSystemVoiceCount(sys) === 1) {
      singleVoiceSysIds.add(sys.id);
      continue;
    }
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id);
    if (isSystemPolyphonic(sys, sysNotes)) {
      polySysIds.add(sys.id);
    }
  }

  const resolvedNotes = mutableNotes.map((nh) => {
    let voices: VoiceNumber[] = [1];
    if (!singleVoiceSysIds.has(nh.systemId)) {
      if (nh.stemDirection === 'both') {
        voices = [1, 2];
      } else if (polySysIds.has(nh.systemId)) {
        if (nh.stemDirection === 'up') voices = [1];
        else if (nh.stemDirection === 'down') voices = [2];
        else voices = nh.staffPos >= 4 ? [1] : [2];
      }
    }
    const voice: VoiceAssignment = voicesToLegacyVoice(voices);
    return { ...nh, voices, voice };
  });

  // Preserve per-note OMR durations/beamLevels (mixed 1/8 + 1/16, 3-note groups) without 4/4 auto-rebeam clobbering
  return {
    noteheads: recomputeGuidedNoteheads(resolvedNotes, systems, clefs, 0, keyBoxes),
    beams: detectedBeams,
    beamSpans,
  };
}

export function detectGuidedStep5Dots(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  noteheads: GuidedNotehead[],
  barlines: GuidedBarline[] = [],
  beams: GuidedBeam[] = [],
  rests: GuidedRest[] = []
): { noteheads: GuidedNotehead[]; rests: GuidedRest[] } {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const dotMask = new Uint8Array(noStaff);

  const eraseDisc = (cx: number, cy: number, rx: number, ry: number) => {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry));
    const invRx2 = 1 / Math.max(1, rx * rx);
    const invRy2 = 1 / Math.max(1, ry * ry);
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy * invRy2;
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx * invRx2 + dy2 <= 1) {
          dotMask[rowOff + x] = 0;
        }
      }
    }
  };

  const eraseRect = (x0f: number, y0f: number, x1f: number, y1f: number) => {
    const x0 = Math.max(0, Math.floor(x0f));
    const x1 = Math.min(width - 1, Math.ceil(x1f));
    const y0 = Math.max(0, Math.floor(y0f));
    const y1 = Math.min(height - 1, Math.ceil(y1f));
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        dotMask[rowOff + x] = 0;
      }
    }
  };

  const eraseSlopedBand = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    halfThick: number
  ) => {
    const startX = Math.max(0, Math.floor(Math.min(x0, x1) - 2));
    const endX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + 2));
    const spanX = Math.max(1, x1 - x0);
    for (let x = startX; x <= endX; x++) {
      const t = Math.max(0, Math.min(1, (x - x0) / spanX));
      const cy = y0 + (y1 - y0) * t;
      const yt = Math.max(0, Math.floor(cy - halfThick));
      const yb = Math.min(height - 1, Math.ceil(cy + halfThick));
      for (let y = yt; y <= yb; y++) {
        dotMask[y * width + x] = 0;
      }
    }
  };

  const eraseLedgerLineAt = (cx: number, lyFloat: number, halfSpan: number, maxRun: number) => {
    const x0 = Math.max(0, Math.floor(cx - halfSpan));
    const x1 = Math.min(width - 1, Math.ceil(cx + halfSpan));
    for (let x = x0; x <= x1; x++) {
      let localY = Math.round(lyFloat);
      if (localY < 0 || localY >= height) continue;
      if (dotMask[localY * width + x] === 0) {
        if (localY > 0 && dotMask[(localY - 1) * width + x] === 1) localY--;
        else if (localY + 1 < height && dotMask[(localY + 1) * width + x] === 1) localY++;
        else continue;
      }
      let top = localY;
      while (top > 0 && dotMask[(top - 1) * width + x] === 1 && localY - top < maxRun + 2) {
        top--;
      }
      let bottom = localY;
      while (
        bottom < height - 1 &&
        dotMask[(bottom + 1) * width + x] === 1 &&
        bottom - localY < maxRun + 2
      ) {
        bottom++;
      }
      if (bottom - top + 1 <= maxRun) {
        for (let yy = top; yy <= bottom; yy++) {
          dotMask[yy * width + x] = 0;
        }
      }
    }
  };

  const sysMap = new Map(systems.map((s) => [s.id, s]));

  // Mask barlines
  for (const bar of barlines) {
    const sys = sysMap.get(bar.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, bar.x);
    const hw = Math.max(3, geom.lineGap * 0.24);
    eraseRect(bar.x - hw, geom.topY - geom.lineGap * 0.8, bar.x + hw, geom.bottomY + geom.lineGap * 0.8);
  }

  // Mask beams (including secondary beam layers)
  for (const bm of beams) {
    const sys = sysMap.get(bm.systemId);
    if (!sys) continue;
    const g = getSystemGeometryAtX(sys, (bm.startX + bm.endX) / 2).lineGap;
    const dir = bm.stemSide === 'up' ? 1 : -1;
    const layers = Math.max(1, bm.beamLevel);
    const step = g * (layers >= 3 ? 0.42 : 0.48);
    for (let i = 0; i < layers; i++) {
      const off = dir * step * i;
      eraseSlopedBand(
        bm.startX,
        bm.startY + off,
        bm.endX,
        bm.endY + off,
        Math.max(3, g * 0.34)
      );
    }
  }

  // Mask noteheads, stems, and ledger lines
  for (const nh of noteheads) {
    const sys = sysMap.get(nh.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, nh.x);
    const g = geom.lineGap;
    const headRx = Math.max(4.5, g * 0.56);
    const headRy = Math.max(3.6, g * 0.45);
    eraseDisc(nh.x, nh.y, headRx, headRy);

    const stemHalfW = Math.max(2, g * 0.16);
    if (nh.stemDirection === 'up' || nh.stemDirection === 'both') {
      const sx = nh.x + headRx * 0.84;
      const len = nh.stemLength > 0 ? nh.stemLength : g * 3;
      eraseRect(sx - stemHalfW, nh.y - len - g * 0.3, sx + stemHalfW, nh.y + g * 0.2);
    }
    if (nh.stemDirection === 'down' || nh.stemDirection === 'both') {
      const sx = nh.x - headRx * 0.84;
      const len =
        nh.stemDirection === 'both'
          ? nh.downStemLength && nh.downStemLength > 0
            ? nh.downStemLength
            : g * 3
          : nh.stemLength > 0
            ? nh.stemLength
            : g * 3;
      eraseRect(sx - stemHalfW, nh.y - g * 0.2, sx + stemHalfW, nh.y + len + g * 0.3);
    }

    const ledgerMaxRun = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.25));
    if (nh.staffPos <= -2) {
      for (let lp = -2; lp >= nh.staffPos; lp -= 2) {
        const ly = staffPosToY(sys, nh.x, lp);
        eraseLedgerLineAt(nh.x, ly, g * 1.65, ledgerMaxRun);
      }
    }
    if (nh.staffPos >= 10) {
      for (let lp = 10; lp <= nh.staffPos; lp += 2) {
        const ly = staffPosToY(sys, nh.x, lp);
        eraseLedgerLineAt(nh.x, ly, g * 1.65, ledgerMaxRun);
      }
    }
  }

  // Mask rests (so rest symbols themselves aren't mistaken for dot blobs, including displaced polyphonic rests)
  for (const r of rests) {
    const sys = sysMap.get(r.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, r.x);
    const g = geom.lineGap;
    const rHalfH =
      r.restType === 'whole' || r.restType === 'half'
        ? g * 0.65
        : r.restType === 'eighth'
          ? g * 1.25
          : g * 1.75;
    eraseRect(r.x - g * 0.55, r.y - rHalfH, r.x + g * 0.55, r.y + rHalfH);
  }

  interface DotBlob {
    id: number;
    systemId: string;
    cx: number;
    cy: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    area: number;
    claimed: boolean;
  }

  const isCollinearThinHorizontalStub = (
    minX: number,
    maxX: number,
    cy: number,
    maxThick: number
  ): boolean => {
    const ry = Math.round(cy);
    if (ry < 1 || ry >= height - 1) return false;
    // Check if there is a thin horizontal stroke continuing immediately left or right in noStaff
    const checkSide = (startX: number, stepX: number): boolean => {
      let thinHits = 0;
      for (let k = 1; k <= 6; k++) {
        const x = startX + stepX * k;
        if (x < 0 || x >= width) break;
        let hitY = -1;
        if (noStaff[ry * width + x] === 1) hitY = ry;
        else if (noStaff[(ry - 1) * width + x] === 1) hitY = ry - 1;
        else if (noStaff[(ry + 1) * width + x] === 1) hitY = ry + 1;
        if (hitY < 0) continue;
        let top = hitY;
        while (top > 0 && noStaff[(top - 1) * width + x] === 1 && hitY - top < maxThick + 2) {
          top--;
        }
        let bot = hitY;
        while (
          bot < height - 1 &&
          noStaff[(bot + 1) * width + x] === 1 &&
          bot - hitY < maxThick + 2
        ) {
          bot++;
        }
        if (bot - top + 1 <= maxThick) {
          thinHits++;
        }
      }
      return thinHits >= 4;
    };
    return checkSide(minX, -1) || checkSide(maxX, 1);
  };

  // Detect isolated round dot blobs per system using BFS connected components
  const visited = new Uint8Array(width * height);
  const queueX: number[] = [];
  const queueY: number[] = [];
  const dotBlobsBySystem = new Map<string, DotBlob[]>();
  let nextBlobId = 1;

  for (const sys of systems) {
    const blobs: DotBlob[] = [];
    const avgGap = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2).lineGap;
    const x0 = Math.max(0, Math.floor(sys.leftX));
    const x1 = Math.min(width - 1, Math.ceil(sys.rightX));
    const topBound = Math.max(
      0,
      Math.floor(Math.min(sys.leftTopY, sys.rightTopY) - avgGap * 3.5)
    );
    const botBound = Math.min(
      height - 1,
      Math.ceil(Math.max(sys.leftBottomY, sys.rightBottomY) + avgGap * 3.5)
    );
    const maxLineThick = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.15));

    for (let y = topBound; y <= botBound; y++) {
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const idx = rowOff + x;
        if (dotMask[idx] === 0 || visited[idx] === 1) continue;

        visited[idx] = 1;
        queueX.length = 0;
        queueY.length = 0;
        queueX.push(x);
        queueY.push(y);

        let head = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        let sumX = 0;
        let sumY = 0;
        let area = 0;

        while (head < queueX.length) {
          const cx = queueX[head];
          const cy = queueY[head];
          head++;
          area++;
          sumX += cx;
          sumY += cy;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          if (area > 400) continue;

          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < topBound || ny > botBound) continue;
            const nRow = ny * width;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx;
              if (nx < x0 || nx > x1) continue;
              const nIdx = nRow + nx;
              if (dotMask[nIdx] === 1 && visited[nIdx] === 0) {
                visited[nIdx] = 1;
                queueX.push(nx);
                queueY.push(ny);
              }
            }
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const cx = sumX / area;
        const cy = sumY / area;
        const geom = getSystemGeometryAtX(sys, cx);
        const g = geom.lineGap;

        const minDim = Math.max(2, g * 0.16);
        const maxDim = Math.max(6, g * 0.62);
        if (bw < minDim || bw > maxDim || bh < minDim || bh > maxDim) continue;

        const aspect = bw / bh;
        if (aspect < 0.55 || aspect > 1.75) continue;

        const minArea = Math.max(4, Math.round(g * g * 0.032));
        const maxArea = Math.round(g * g * 0.30);
        if (area < minArea || area > maxArea) continue;

        const fillRatio = area / (bw * bh);
        if (fillRatio < 0.50) continue;

        // Real augmentation dots always sit in spaces (odd staffPos), never centered on staff/ledger lines (even staffPos)
        const staffPosFloat = (geom.lines[4] - cy) / (g / 2);
        const nearestEven = Math.round(staffPosFloat / 2) * 2;
        if (Math.abs(staffPosFloat - nearestEven) < 0.22) continue;

        // Reject fragments that continue horizontally as a thin line (e.g. severed ledger line stubs)
        if (isCollinearThinHorizontalStub(minX, maxX, cy, maxLineThick)) continue;

        blobs.push({
          id: nextBlobId++,
          systemId: sys.id,
          cx,
          cy,
          minX,
          maxX,
          minY,
          maxY,
          area,
          claimed: false,
        });
      }
    }

    dotBlobsBySystem.set(sys.id, blobs);
  }

  // Assign dot blobs uniquely to noteheads (supports stacked two-voice chords & double dots)
  const dotsByNoteId = new Map<string, 0 | 1 | 2>();
  const notesBySystem = new Map<string, GuidedNotehead[]>();
  for (const nh of noteheads) {
    const arr = notesBySystem.get(nh.systemId) ?? [];
    arr.push(nh);
    notesBySystem.set(nh.systemId, arr);
  }

  for (const sys of systems) {
    const sysNotes = [...(notesBySystem.get(sys.id) ?? [])].sort((a, b) =>
      Math.abs(a.x - b.x) > 1 ? a.x - b.x : b.staffPos - a.staffPos
    );
    const blobs = dotBlobsBySystem.get(sys.id) ?? [];

    for (const nh of sysNotes) {
      const geom = getSystemGeometryAtX(sys, nh.x);
      const g = geom.lineGap;

      // Account for staggered chord partners (seconds) immediately to the right
      let dxMin = g * 0.65;
      let dxMax = g * 2.45;
      let hasNoteAbove = false;
      for (const other of sysNotes) {
        if (other.id === nh.id) continue;
        const odx = other.x - nh.x;
        const ody = other.y - nh.y;
        if (Math.abs(odx) < g * 1.1 && ody < -g * 0.35 && ody > -g * 1.35) {
          hasNoteAbove = true;
        }
        if (odx > g * 0.25 && odx < g * 1.15 && Math.abs(ody) < g * 0.85) {
          dxMin = Math.max(dxMin, odx + g * 0.55);
          dxMax = Math.max(dxMax, odx + g * 2.2);
        }
      }

      const isLineNote = Math.abs(nh.staffPos) % 2 === 0;
      const targetStaffPosCandidates = isLineNote
        ? hasNoteAbove
          ? [nh.staffPos - 1, nh.staffPos + 1]
          : [nh.staffPos + 1, nh.staffPos - 1]
        : [nh.staffPos];

      let bestBlob: DotBlob | null = null;
      let bestScore = Infinity;

      for (const blob of blobs) {
        if (blob.claimed) continue;
        const dx = blob.cx - nh.x;
        if (dx < dxMin || dx > dxMax) continue;

        const blobGeom = getSystemGeometryAtX(sys, blob.cx);
        const bg = blobGeom.lineGap;
        const blobStaffPosFloat = (blobGeom.lines[4] - blob.cy) / (bg / 2);

        let minPosDiff = Infinity;
        let prefPenalty = 0;
        for (let ci = 0; ci < targetStaffPosCandidates.length; ci++) {
          const dPos = Math.abs(blobStaffPosFloat - targetStaffPosCandidates[ci]);
          if (dPos < minPosDiff) {
            minPosDiff = dPos;
            prefPenalty = ci === 0 ? 0 : 0.35;
          }
        }
        if (minPosDiff > 0.62) continue;

        // Avoid stealing a dot that belongs to a clearly separate later notehead
        const blockedByLaterNote = sysNotes.some((other) => {
          if (other.id === nh.id) return false;
          if (other.x <= nh.x + g * 1.15 || other.x >= blob.cx - g * 0.15) return false;
          return Math.abs(other.y - blob.cy) < g * 0.8;
        });
        if (blockedByLaterNote) continue;

        const idealDx = nh.stemDirection === 'up' ? g * 1.35 : g * 1.25;
        const score = Math.abs(dx - idealDx) / g + minPosDiff * 1.4 + prefPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestBlob = blob;
        }
      }

      if (!bestBlob) {
        dotsByNoteId.set(nh.id, 0);
        continue;
      }

      bestBlob.claimed = true;
      let dots: 0 | 1 | 2 = 1;

      // Check for optional second augmentation dot horizontally aligned to the right
      const second = blobs.find((cand) => {
        if (cand.claimed) return false;
        const sdx = cand.cx - bestBlob!.cx;
        const sdy = Math.abs(cand.cy - bestBlob!.cy);
        return sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32;
      });
      if (second) {
        second.claimed = true;
        dots = 2;
      }

      dotsByNoteId.set(nh.id, dots);
    }
  }

  // Assign dot blobs uniquely to rests (e.g. dotted quarter rest, dotted half rest)
  const dotsByRestId = new Map<string, 0 | 1 | 2>();
  for (const sys of systems) {
    const sysRests = rests.filter((r) => r.systemId === sys.id);
    const blobs = dotBlobsBySystem.get(sys.id) ?? [];

    for (const r of sysRests) {
      const geom = getSystemGeometryAtX(sys, r.x);
      const g = geom.lineGap;
      const dxMin = g * 0.6;
      const dxMax = g * 2.3;

      let bestBlob: DotBlob | null = null;
      let bestDist = Infinity;

      for (const blob of blobs) {
        if (blob.claimed) continue;
        const dx = blob.cx - r.x;
        if (dx < dxMin || dx > dxMax) continue;
        const dySelf = Math.abs(blob.cy - r.y);
        const dy1 = Math.abs(blob.cy - (geom.lines[1] + g * 0.5));
        const dy2 = Math.abs(blob.cy - (geom.lines[2] + g * 0.5));
        const isDisplacedRest = Math.abs(r.y - geom.lines[2]) > g * 0.65;
        const minDy = isDisplacedRest ? dySelf : Math.min(dySelf, dy1, dy2);
        if (minDy > g * 0.85) continue;
        if (minDy < bestDist) {
          bestDist = minDy;
          bestBlob = blob;
        }
      }

      if (bestBlob) {
        bestBlob.claimed = true;
        let dots: 0 | 1 | 2 = 1;
        const second = blobs.find((cand) => {
          if (cand.claimed || cand.id === bestBlob!.id) return false;
          const sdx = cand.cx - bestBlob!.cx;
          const sdy = Math.abs(cand.cy - bestBlob!.cy);
          return sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32;
        });
        if (second) {
          second.claimed = true;
          dots = 2;
        }
        dotsByRestId.set(r.id, dots);
      }
    }
  }

  const updatedNoteheads = noteheads.map((nh) => {
    const dots = dotsByNoteId.get(nh.id) ?? 0;
    const noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
    return {
      ...nh,
      dots,
      noteType,
      durationBeats: noteTypeToBeats(noteType, dots),
    };
  });

  const updatedRests = rests.map((r) => {
    const dots = dotsByRestId.get(r.id) ?? (r.dots ?? 0);
    return {
      ...r,
      dots,
      durationBeats: noteTypeToBeats(r.restType, dots),
    };
  });

  return { noteheads: updatedNoteheads, rests: updatedRests };
}

export const detectGuidedStep6Dots = detectGuidedStep5Dots;
export const detectGuidedStep5Rests = detectGuidedStep6Rests;

export function detectGuidedStep6Rests(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  clefs: GuidedClefItem[] = [],
  keyBoxes: GuidedKeySignatureBox[] = [],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): GuidedRest[] {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const detectedRests: GuidedRest[] = [];

  for (const sys of systems) {
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysNotes = noteheads.filter((n) => n.systemId === sys.id);
    const startGeom = getSystemGeometryAtX(sys, sys.leftX);
    const firstInteriorBar =
      sysBars.find((b) => b.x > sys.leftX + startGeom.lineGap * 4)?.x ?? sys.rightX;

    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );

    // Build exclusion boxes for already-locked noteheads (head + stem + flag + beam + dot) & barlines
    const exclusions: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const noteTypeFlagLevel = (nt: NoteType): number => {
      switch (nt) {
        case 'eighth':
          return 1;
        case '16th':
          return 2;
        case '32nd':
          return 3;
        case '64th':
          return 4;
        default:
          return 0;
      }
    };
    const hasHorizontalBeamLink = (
      nh: GuidedNotehead,
      g: number,
      side: 'up' | 'down',
      tipY: number
    ): boolean => {
      const ownBeamLvl =
        nh.stemDirection === 'both' && side === 'down'
          ? (nh.downBeamLevel ?? nh.beamLevel)
          : nh.beamLevel;
      if (ownBeamLvl <= 0) return false;
      const rx = Math.max(4.5, g * 0.54);
      const stemX =
        side === 'up'
          ? nh.upStemSide === 'left'
            ? nh.x - rx * 0.9
            : nh.x + rx * 0.9
          : nh.downStemSide === 'right'
            ? nh.x + rx * 0.9
            : nh.x - rx * 0.9;
      const tolY = Math.max(2, Math.round(g * 0.25));
      const samples = 14;
      for (const other of sysNotes) {
        if (other.id === nh.id) continue;
        const otherHasSide = other.stemDirection === side || other.stemDirection === 'both';
        if (!otherHasSide) continue;
        const otherBeamLvl =
          other.stemDirection === 'both' && side === 'down'
            ? (other.downBeamLevel ?? other.beamLevel)
            : other.beamLevel;
        if (otherBeamLvl <= 0) continue;
        const dx = Math.abs(other.x - nh.x);
        if (dx < g * 0.6 || dx > g * 5.8) continue;
        const otherLen =
          other.stemDirection === 'both' && side === 'down'
            ? (other.downStemLength ?? other.stemLength)
            : other.stemLength;
        const otherTipY = side === 'up' ? other.y - otherLen : other.y + otherLen;
        if (Math.abs(otherTipY - tipY) > g * 2.5) continue;
        const otherG = getSystemGeometryAtX(sys, other.x).lineGap;
        const otherRx = Math.max(4.5, otherG * 0.54);
        const otherStemX =
          side === 'up'
            ? other.upStemSide === 'left'
              ? other.x - otherRx * 0.9
              : other.x + otherRx * 0.9
            : other.downStemSide === 'right'
              ? other.x + otherRx * 0.9
              : other.x - otherRx * 0.9;
        let hits = 0;
        for (let s = 0; s < samples; s++) {
          const t = 0.18 + (0.64 * s) / (samples - 1);
          const sx = Math.round(stemX + (otherStemX - stemX) * t);
          const sy = Math.round(tipY + (otherTipY - tipY) * t);
          if (sx < 0 || sx >= width) continue;
          let found = false;
          for (let yy = Math.max(0, sy - tolY); yy <= Math.min(height - 1, sy + tolY); yy++) {
            if (noStaff[yy * width + sx] === 1) {
              found = true;
              break;
            }
          }
          if (found) hits++;
        }
        if (hits / samples >= 0.75) return true;
      }
      return false;
    };
    const pushFlagExclusion = (
      nh: GuidedNotehead,
      g: number,
      side: 'up' | 'down',
      tipY: number,
      flagLevel: number
    ) => {
      if (flagLevel <= 0 || hasHorizontalBeamLink(nh, g, side, tipY)) return;
      const rx = Math.max(4.5, g * 0.54);
      const stemX =
        side === 'up'
          ? nh.upStemSide === 'left'
            ? nh.x - rx * 0.9
            : nh.x + rx * 0.9
          : nh.downStemSide === 'right'
            ? nh.x + rx * 0.9
            : nh.x - rx * 0.9;
      const extraH = Math.max(0, flagLevel - 1) * g * (flagLevel >= 3 ? 0.58 : 0.72);
      const flagSpanY = g * (2.85 + extraH);
      // Flags curve right from the stem tip (~1.48g peak in SMuFL/Bravura; include margin for scan/offset shift).
      const x0 = stemX - g * 0.25;
      const x1 = stemX + g * 1.55;
      if (side === 'up') {
        exclusions.push({
          x0,
          x1,
          y0: tipY - g * 0.55,
          y1: Math.max(tipY + g * 0.55, Math.min(nh.y + g * 0.15, tipY + flagSpanY)),
        });
      } else {
        exclusions.push({
          x0,
          x1,
          y0: Math.min(tipY - g * 0.55, Math.max(nh.y - g * 0.15, tipY - flagSpanY)),
          y1: tipY + g * 0.55,
        });
      }
    };
    for (const nh of sysNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const ntFlagLvl = noteTypeFlagLevel(nh.noteType);
      exclusions.push({
        x0: nh.x - g * 0.9,
        x1: nh.x + g * (nh.dots === 2 ? 2.55 : nh.dots === 1 ? 1.95 : 0.9),
        y0: nh.y - g * (nh.dots > 0 ? 1.15 : 0.78),
        y1: nh.y + g * (nh.dots > 0 ? 1.15 : 0.78),
      });
      if (nh.stemDirection === 'both') {
        const upTipY = nh.y - nh.stemLength;
        const downTipY = nh.y + (nh.downStemLength ?? nh.stemLength);
        const upFlagLvl = Math.max(nh.beamLevel, ntFlagLvl);
        const downFlagLvl = nh.downBeamLevel ?? nh.beamLevel;
        exclusions.push({
          x0: nh.x - g * 0.95,
          x1: nh.x + g * (Math.max(upFlagLvl, downFlagLvl) > 0 ? 1.35 : 0.95),
          y0: upTipY - g * 0.55,
          y1: downTipY + g * 0.55,
        });
        pushFlagExclusion(nh, g, 'up', upTipY, upFlagLvl);
        pushFlagExclusion(nh, g, 'down', downTipY, downFlagLvl);
      } else if (nh.stemDirection !== 'none') {
        const tipY = nh.stemDirection === 'up' ? nh.y - nh.stemLength : nh.y + nh.stemLength;
        const flagLvl = Math.max(nh.beamLevel, ntFlagLvl);
        exclusions.push({
          x0: nh.x - g * 0.95,
          x1: nh.x + g * (flagLvl > 0 ? 1.35 : 0.95),
          y0: Math.min(nh.y, tipY) - g * 0.55,
          y1: Math.max(nh.y, tipY) + g * 0.55,
        });
        pushFlagExclusion(nh, g, nh.stemDirection, tipY, flagLvl);
      }
    }
    // Also mask horizontal beams spanning consecutive beamed eighth/16th notes so beams in space 2 are never misread as whole/half rests
    const sortedSysNotes = [...sysNotes].sort((a, b) => a.x - b.x);
    for (let i = 0; i < sortedSysNotes.length - 1; i++) {
      const a = sortedSysNotes[i];
      const b = sortedSysNotes[i + 1];
      if (
        a.beamLevel > 0 &&
        b.beamLevel > 0 &&
        a.stemDirection !== 'none' &&
        a.stemDirection === b.stemDirection
      ) {
        const g = getSystemGeometryAtX(sys, (a.x + b.x) / 2).lineGap;
        if (b.x - a.x <= g * 5.8) {
          const tipYa = a.stemDirection === 'up' ? a.y - a.stemLength : a.y + a.stemLength;
          const tipYb = b.stemDirection === 'up' ? b.y - b.stemLength : b.y + b.stemLength;
          exclusions.push({
            x0: a.x - g * 0.5,
            x1: b.x + g * 0.5,
            y0: Math.min(tipYa, tipYb) - g * 0.75,
            y1: Math.max(tipYa, tipYb) + g * 0.75,
          });
        }
      }
    }
    for (const bar of sysBars) {
      const g = getSystemGeometryAtX(sys, bar.x).lineGap;
      exclusions.push({
        x0: bar.x - g * 0.7,
        x1: bar.x + g * 0.7,
        y0: 0,
        y1: height - 1,
      });
    }

    const isMasked = (x: number, y: number) =>
      exclusions.some((ex) => x >= ex.x0 && x <= ex.x1 && y >= ex.y0 && y <= ex.y1);

    const boundaries = sysBars
      .map((b) => b.x)
      .filter((bx) => bx > contentStartX + 12);
    if (boundaries.length === 0 || boundaries[boundaries.length - 1] < sys.rightX - 16) {
      boundaries.push(sys.rightX);
    }

    const isPolySys = getSystemVoiceCount(sys) >= 2 || isSystemPolyphonic(sys, sysNotes);
    const sysRefX = (sys.leftX + sys.rightX) / 2;
    const sysRefGeom = getSystemGeometryAtX(sys, sysRefX);
    const sysLineThick = Math.max(1, sys.lineThickness || 2);

    // Clamp vertical scan margins against neighboring systems so upper/lower polyphonic rests never bleed into adjacent staves
    let upperLimitY = 1;
    let lowerLimitY = height - 2;
    for (const other of systems) {
      if (other.id === sys.id) continue;
      const otherGeom = getSystemGeometryAtX(other, sysRefX);
      if (otherGeom.lines[4] < sysRefGeom.lines[0]) {
        const mid = Math.floor((otherGeom.lines[4] + sysRefGeom.lines[0]) / 2);
        if (mid > upperLimitY) upperLimitY = mid;
      } else if (otherGeom.lines[0] > sysRefGeom.lines[4]) {
        const mid = Math.ceil((sysRefGeom.lines[4] + otherGeom.lines[0]) / 2);
        if (mid < lowerLimitY) lowerLimitY = mid;
      }
    }

    const getVerticalScanBounds = (colGeom: ReturnType<typeof getSystemGeometryAtX>) => {
      const margin = colGeom.lineGap * (isPolySys ? 2.1 : 0.5);
      const y0 = Math.max(upperLimitY, Math.floor(colGeom.lines[0] - margin));
      const y1 = Math.min(lowerLimitY, Math.ceil(colGeom.lines[4] + margin));
      return { y0, y1 };
    };

    const sysDetectedRests: GuidedRest[] = [];

    let prevX = contentStartX;
    for (const endX of boundaries) {
      const midGeom = getSystemGeometryAtX(sys, (prevX + endX) / 2);
      const g = midGeom.lineGap;
      if (endX - prevX < g * 1.4) {
        prevX = endX;
        continue;
      }

      const scanX0 = Math.max(1, Math.ceil(prevX + g * 0.45));
      const scanX1 = Math.min(width - 2, Math.floor(endX - g * 0.45));
      if (scanX1 <= scanX0) {
        prevX = endX;
        continue;
      }

      // Compute measure-wide vertical ROI and run 2D bridged connected components so vertically stacked rests stay separate
      const startScan = getVerticalScanBounds(getSystemGeometryAtX(sys, scanX0));
      const endScan = getVerticalScanBounds(getSystemGeometryAtX(sys, scanX1));
      const roiY0 = Math.max(1, Math.min(startScan.y0, endScan.y0));
      const roiY1 = Math.min(height - 2, Math.max(startScan.y1, endScan.y1));
      const roiW = scanX1 - scanX0 + 1;
      const roiH = roiY1 - roiY0 + 1;
      if (roiW <= 0 || roiH <= 0) {
        prevX = endX;
        continue;
      }

      const bridgeX = Math.max(2, Math.min(4, Math.round(g * 0.22)));
      const bridgeY = Math.max(2, Math.min(Math.round(g * 0.45), Math.ceil(sysLineThick + 2)));
      const visited = new Uint8Array(roiW * roiH);
      const queueX: number[] = [];
      const queueY: number[] = [];
      const clusters: ComponentBox[] = [];

      // Precompute column bounds inside the ROI
      const colY0 = new Int32Array(roiW);
      const colY1 = new Int32Array(roiW);
      for (let lx = 0; lx < roiW; lx++) {
        const b = getVerticalScanBounds(getSystemGeometryAtX(sys, scanX0 + lx));
        colY0[lx] = b.y0;
        colY1[lx] = b.y1;
      }

      for (let lx = 0; lx < roiW; lx++) {
        const x = scanX0 + lx;
        const cy0 = Math.max(roiY0, colY0[lx]);
        const cy1 = Math.min(roiY1, colY1[lx]);
        for (let y = cy0; y <= cy1; y++) {
          const ly = y - roiY0;
          const vIdx = ly * roiW + lx;
          if (visited[vIdx] === 1) continue;
          if (noStaff[y * width + x] !== 1 || isMasked(x, y)) continue;

          visited[vIdx] = 1;
          queueX.length = 0;
          queueY.length = 0;
          queueX.push(x);
          queueY.push(y);

          let cMinX = x;
          let cMaxX = x;
          let cMinY = y;
          let cMaxY = y;
          let area = 0;
          let head = 0;

          while (head < queueX.length) {
            const qx = queueX[head];
            const qy = queueY[head];
            head++;
            area++;
            if (qx < cMinX) cMinX = qx;
            if (qx > cMaxX) cMaxX = qx;
            if (qy < cMinY) cMinY = qy;
            if (qy > cMaxY) cMaxY = qy;

            const nx0 = Math.max(scanX0, qx - bridgeX);
            const nx1 = Math.min(scanX1, qx + bridgeX);
            for (let nx = nx0; nx <= nx1; nx++) {
              const nlx = nx - scanX0;
              const ny0 = Math.max(roiY0, colY0[nlx], qy - bridgeY);
              const ny1 = Math.min(roiY1, colY1[nlx], qy + bridgeY);
              for (let ny = ny0; ny <= ny1; ny++) {
                const nly = ny - roiY0;
                const nIdx = nly * roiW + nlx;
                if (visited[nIdx] === 1) continue;
                if (noStaff[ny * width + nx] === 1 && !isMasked(nx, ny)) {
                  visited[nIdx] = 1;
                  queueX.push(nx);
                  queueY.push(ny);
                }
              }
            }
          }

          if (area >= 10 && cMaxX - cMinX >= 2) {
            clusters.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, area });
          }
        }
      }

      for (const c of clusters) {
        const cx = Math.round((c.minX + c.maxX) / 2);
        const geom = getSystemGeometryAtX(sys, cx);
        const cg = geom.lineGap;
        const w = c.maxX - c.minX + 1;
        const h = c.maxY - c.minY + 1;
        const boxArea = Math.max(1, w * h);
        const fillRatio = c.area / boxArea;

        // Avoid tiny noise or fragments right inside a notehead column
        const overlapsNote = sysNotes.some(
          (n) => Math.abs(n.x - cx) < cg * 0.9 && c.minY <= n.y + cg * 0.7 && c.maxY >= n.y - cg * 0.7
        );
        if (overlapsNote) continue;

        let restType: NoteType | null = null;
        const inStandardWholeHalfBand =
          c.minY >= geom.lines[1] - cg * 0.28 && c.maxY <= geom.lines[2] + cg * 0.28;
        const scanBounds = getVerticalScanBounds(geom);

        // 1. Whole / Half Rest (solid horizontal bar in space 2, or stricter solid block in polyphonic outer positions)
        if (
          inStandardWholeHalfBand &&
          w >= cg * 0.65 &&
          w <= cg * 2.1 &&
          h >= 2 &&
          h <= cg * 0.85 &&
          fillRatio >= 0.5
        ) {
          const midY = (c.minY + c.maxY) / 2;
          const spaceMid = (geom.lines[1] + geom.lines[2]) / 2;
          restType = midY < spaceMid ? 'whole' : 'half';
        } else if (
          isPolySys &&
          w >= cg * 0.8 &&
          w <= cg * 1.75 &&
          h >= Math.max(3, cg * 0.32) &&
          h <= cg * 0.8 &&
          fillRatio >= 0.68 &&
          c.minY >= scanBounds.y0 &&
          c.maxY <= scanBounds.y1
        ) {
          const midY = (c.minY + c.maxY) / 2;
          const relPos = (midY - geom.lines[0]) / cg;
          const frac = relPos - Math.floor(relPos);
          restType = frac < 0.5 ? 'whole' : 'half';
        }
        // 2. Vertical Rests (Quarter, Eighth, 16th)
        else if (
          w >= cg * 0.3 &&
          w <= cg * 1.55 &&
          h >= cg * 1.15 &&
          h <= cg * 3.8 &&
          c.area >= Math.max(14, Math.round(cg * 1.35)) &&
          fillRatio >= 0.12 &&
          fillRatio <= 0.72 &&
          (isPolySys
            ? c.minY >= scanBounds.y0 - 2 && c.maxY <= scanBounds.y1 + 2
            : c.minY >= geom.lines[0] - cg * 0.45 && c.maxY <= geom.lines[4] + cg * 0.45)
        ) {
          const thirdH = h / 3;
          const topR = countRegionInk(noStaff, width, height, c.minX, c.minY, c.maxX, c.minY + thirdH);
          const midR = countRegionInk(
            noStaff,
            width,
            height,
            c.minX,
            c.minY + thirdH,
            c.maxX,
            c.minY + thirdH * 2
          );
          const botR = countRegionInk(
            noStaff,
            width,
            height,
            c.minX,
            c.minY + thirdH * 2,
            c.maxX,
            c.maxY
          );

          const topRatio = topR.total > 0 ? topR.ink / topR.total : 0;
          const midRatio = midR.total > 0 ? midR.ink / midR.total : 0;
          const botRatio = botR.total > 0 ? botR.ink / botR.total : 0;

          if (h >= cg * 2.05 && topRatio >= 0.08 && midRatio >= 0.14 && botRatio >= 0.08) {
            // Distinguish quarter rest vs tall 16th rest (16th leans right-top to left-bottom with two left hooks)
            const topLeft = countRegionInk(
              noStaff,
              width,
              height,
              c.minX,
              c.minY,
              cx,
              c.minY + h * 0.45
            );
            const botLeft = countRegionInk(
              noStaff,
              width,
              height,
              c.minX,
              c.minY + h * 0.45,
              cx,
              c.maxY
            );
            const tlRatio = topLeft.total > 0 ? topLeft.ink / topLeft.total : 0;
            const blRatio = botLeft.total > 0 ? botLeft.ink / botLeft.total : 0;
            restType = tlRatio > 0.34 && blRatio > 0.28 && midRatio < 0.34 ? '16th' : 'quarter';
          } else if (
            h >= cg * 1.15 &&
            h < cg * 2.2 &&
            (isPolySys
              ? c.minY >= geom.lines[0] - cg * 1.25 && c.maxY <= geom.lines[4] + cg * 1.25
              : c.minY >= geom.lines[1] - cg * 0.45 && c.maxY <= geom.lines[3] + cg * 0.55)
          ) {
            restType = 'eighth';
          }
        }

        if (!restType) continue;

        const restMidPosY = (c.minY + c.maxY) / 2;
        const stdRestY =
          restType === 'whole'
            ? Math.round(geom.lines[1] + cg * 0.25)
            : restType === 'half'
              ? Math.round(geom.lines[2] - cg * 0.25)
              : Math.round(geom.lines[2]);
        const restY =
          isPolySys && Math.abs(restMidPosY - stdRestY) > cg * 0.55
            ? Math.round(restMidPosY)
            : stdRestY;

        // Avoid duplicate close rests in the same 2D slot (allowing vertically stacked polyphonic rests at the same X)
        if (
          sysDetectedRests.some(
            (r) => Math.abs(r.x - cx) < cg * 0.9 && Math.abs(r.y - restY) < cg * 1.15
          )
        ) {
          continue;
        }

        // Check for optional augmentation dot immediately right of rest at the rest's own vertical position
        let dots: 0 | 1 | 2 = 0;
        const dotRegion = countRegionInk(
          noStaff,
          width,
          height,
          c.maxX + 2,
          restY - cg * 0.55,
          c.maxX + Math.round(cg * 0.95),
          restY + cg * 0.55
        );
        if (dotRegion.total > 0 && dotRegion.ink >= 4) {
          const dr = dotRegion.ink / dotRegion.total;
          if (dr >= 0.06 && dr <= 0.42) {
            dots = 1;
          }
        }

        const voice: VoiceAssignment =
          isPolySys && restMidPosY > geom.lines[2] + cg * 0.35 ? 2 : 1;

        sysDetectedRests.push({
          id: `rest-${sys.id}-${detectedRests.length + sysDetectedRests.length + 1}`,
          systemId: sys.id,
          x: cx,
          y: restY,
          restType,
          dots,
          durationBeats: noteTypeToBeats(restType, dots),
          voice,
        });
      }

      prevX = endX;
    }

    // Ensure vertically stacked rests in the same horizontal slot always split cleanly into Voice 1 (upper) and Voice 2 (lower)
    if (isPolySys && sysDetectedRests.length > 1) {
      const used = new Set<number>();
      for (let i = 0; i < sysDetectedRests.length; i++) {
        if (used.has(i)) continue;
        const g = getSystemGeometryAtX(sys, sysDetectedRests[i].x).lineGap;
        const group = [i];
        for (let j = i + 1; j < sysDetectedRests.length; j++) {
          if (used.has(j)) continue;
          if (Math.abs(sysDetectedRests[j].x - sysDetectedRests[i].x) < g * 1.1) {
            group.push(j);
          }
        }
        if (group.length >= 2) {
          group.sort((a, b) => sysDetectedRests[a].y - sysDetectedRests[b].y);
          sysDetectedRests[group[0]].voice = 1;
          for (let k = 1; k < group.length; k++) {
            sysDetectedRests[group[k]].voice = 2;
          }
          group.forEach((idx) => used.add(idx));
        }
      }
    }

    detectedRests.push(...sysDetectedRests);
  }

  return detectedRests;
}

export function detectGuidedStep7Arcs(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  beams: GuidedBeam[] = [],
  existingBeamSpans?: GuidedBeamSpan[]
): GuidedArc[] {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const beamMask = new Uint8Array(width * height);
  const rasterSpansBySys = new Map<string, RawDetectedBeamSpan[]>();
  if (existingBeamSpans !== undefined) {
    rasterizeBeamSpansToMask(beamMask, width, height, existingBeamSpans);
    for (const sys of systems) {
      rasterSpansBySys.set(
        sys.id,
        existingBeamSpans.filter((sp) => sp.systemId === sys.id).map(toRawBeamSpan)
      );
    }
  } else {
    for (const sys of systems) {
      const startGeom = getSystemGeometryAtX(sys, sys.leftX);
      const scanStart = Math.max(0, Math.round(sys.leftX + startGeom.lineGap * 1.5));
      const spans = extractGuidedSystemBeams(noStaff, beamMask, width, height, sys, scanStart, sys.rightX);
      rasterSpansBySys.set(sys.id, spans);
    }
  }
  const noBeamNoStaff = new Uint8Array(noStaff);
  for (let i = 0; i < beamMask.length; i++) {
    if (beamMask[i] === 1) noBeamNoStaff[i] = 0;
  }

  interface ArcPt {
    x: number;
    yTop: number;
    yBot: number;
    yMid: number;
  }
  interface ArcChain {
    startX: number;
    lastX: number;
    lastY: number;
    avgH: number;
    slope: number;
    pts: ArcPt[];
  }
  interface QuadFit {
    c0: number;
    c1: number;
    c2: number;
    midX: number;
    halfW: number;
    rms: number;
    maxErr: number;
    yAt: (x: number) => number;
  }

  const fitQuadratic = (pts: ArcPt[]): QuadFit | null => {
    if (pts.length < 6) return null;
    const x0 = pts[0].x;
    const x1 = pts[pts.length - 1].x;
    const halfW = (x1 - x0) / 2;
    if (halfW < 4) return null;
    const midX = (x0 + x1) / 2;

    // Normal equations for y = c0 + c1*u + c2*u^2 with u = (x - midX) / halfW in [-1, 1]
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let sy = 0;
    let suy = 0;
    let su2y = 0;
    for (const p of pts) {
      const u = (p.x - midX) / halfW;
      const u2 = u * u;
      s0 += 1;
      s1 += u;
      s2 += u2;
      s3 += u2 * u;
      s4 += u2 * u2;
      sy += p.yMid;
      suy += u * p.yMid;
      su2y += u2 * p.yMid;
    }

    const M = [
      [s0, s1, s2, sy],
      [s1, s2, s3, suy],
      [s2, s3, s4, su2y],
    ];
    for (let col = 0; col < 3; col++) {
      let pivot = col;
      for (let r = col + 1; r < 3; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
      }
      if (Math.abs(M[pivot][col]) < 1e-8) return null;
      if (pivot !== col) {
        const tmp = M[col];
        M[col] = M[pivot];
        M[pivot] = tmp;
      }
      const div = M[col][col];
      for (let c = col; c < 4; c++) M[col][c] /= div;
      for (let r = 0; r < 3; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        for (let c = col; c < 4; c++) M[r][c] -= factor * M[col][c];
      }
    }

    const c0 = M[0][3];
    const c1 = M[1][3];
    const c2 = M[2][3];
    const yAt = (x: number) => {
      const u = (x - midX) / halfW;
      return c0 + c1 * u + c2 * u * u;
    };

    let sumSq = 0;
    let maxErr = 0;
    for (const p of pts) {
      const err = Math.abs(p.yMid - yAt(p.x));
      sumSq += err * err;
      if (err > maxErr) maxErr = err;
    }
    const rms = Math.sqrt(sumSq / pts.length);
    return { c0, c1, c2, midX, halfW, rms, maxErr, yAt };
  };

  const arcs: GuidedArc[] = [];

  for (const sys of systems) {
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysNotes = noteheads
      .filter((n) => n.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysBeams = beams.filter((b) => b.systemId === sys.id);
    const sysRasterSpans = rasterSpansBySys.get(sys.id) ?? [];
    if (sysNotes.length < 2) continue;

    const sysRefX = (sys.leftX + sys.rightX) / 2;
    const sysRefGeom = getSystemGeometryAtX(sys, sysRefX);
    let upperLimitY = 2;
    let lowerLimitY = height - 3;
    for (const other of systems) {
      if (other.id === sys.id) continue;
      const otherGeom = getSystemGeometryAtX(other, sysRefX);
      if (otherGeom.lines[4] < sysRefGeom.lines[0]) {
        const mid = Math.floor((otherGeom.lines[4] + sysRefGeom.lines[0]) / 2);
        if (mid > upperLimitY) upperLimitY = mid;
      } else if (otherGeom.lines[0] > sysRefGeom.lines[4]) {
        const mid = Math.ceil((sysRefGeom.lines[4] + otherGeom.lines[0]) / 2);
        if (mid < lowerLimitY) lowerLimitY = mid;
      }
    }

    const isPolySys = getSystemVoiceCount(sys) >= 2 && isSystemPolyphonic(sys, sysNotes);
    const beamByUpNoteId = new Map<string, GuidedBeam>();
    const beamByDownNoteId = new Map<string, GuidedBeam>();
    for (const bm of sysBeams) {
      const targetMap = bm.stemSide === 'up' ? beamByUpNoteId : beamByDownNoteId;
      for (const id of bm.noteIds) {
        if (!targetMap.has(id)) targetMap.set(id, bm);
      }
    }

    // Build working image for this system with noteheads, stems, beams, and barlines erased,
    // plus a mask marking erased crossings so curves cleanly bridge narrow stem/barline cuts.
    const arcImg = new Uint8Array(noBeamNoStaff);
    const bridgeMask = new Uint8Array(width * height);

    const eraseRect = (x0: number, y0: number, x1: number, y1: number, markBridge = false) => {
      const ix0 = Math.max(0, Math.floor(x0));
      const ix1 = Math.min(width - 1, Math.ceil(x1));
      const iy0 = Math.max(0, Math.floor(y0));
      const iy1 = Math.min(height - 1, Math.ceil(y1));
      for (let y = iy0; y <= iy1; y++) {
        const row = y * width;
        for (let x = ix0; x <= ix1; x++) {
          arcImg[row + x] = 0;
          if (markBridge) bridgeMask[row + x] = 1;
        }
      }
    };

    const eraseEllipse = (cx: number, cy: number, rx: number, ry: number) => {
      const ix0 = Math.max(0, Math.floor(cx - rx));
      const ix1 = Math.min(width - 1, Math.ceil(cx + rx));
      const iy0 = Math.max(0, Math.floor(cy - ry));
      const iy1 = Math.min(height - 1, Math.ceil(cy + ry));
      const invRx2 = 1 / Math.max(1, rx * rx);
      const invRy2 = 1 / Math.max(1, ry * ry);
      for (let y = iy0; y <= iy1; y++) {
        const dy2 = (y - cy) * (y - cy) * invRy2;
        const row = y * width;
        for (let x = ix0; x <= ix1; x++) {
          const dx2 = (x - cx) * (x - cx) * invRx2;
          if (dx2 + dy2 <= 1) {
            arcImg[row + x] = 0;
            bridgeMask[row + x] = 1;
          }
        }
      }
    };

    for (const nh of sysNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      eraseEllipse(nh.x, nh.y, g * 0.66, g * 0.52);
      if (nh.dots > 0) {
        eraseRect(nh.x + g * 0.65, nh.y - g * 0.45, nh.x + g * (0.95 + nh.dots * 0.55), nh.y + g * 0.45, true);
      }
      if (nh.stemDirection === 'up' || nh.stemDirection === 'both') {
        const sx = getNoteheadStemX(nh, 'up', g);
        const halfW = Math.max(1.8, g * 0.17);
        eraseRect(sx - halfW, nh.y - nh.stemLength - g * 0.08, sx + halfW, nh.y, true);
      }
      if (nh.stemDirection === 'down' || nh.stemDirection === 'both') {
        const sx = getNoteheadStemX(nh, 'down', g);
        const dLen = nh.stemDirection === 'both' ? (nh.downStemLength ?? nh.stemLength) : nh.stemLength;
        const halfW = Math.max(1.8, g * 0.17);
        eraseRect(sx - halfW, nh.y, sx + halfW, nh.y + dLen + g * 0.08, true);
      }
    }

    for (const bm of sysBeams) {
      const g = getSystemGeometryAtX(sys, (bm.startX + bm.endX) / 2).lineGap;
      const span = Math.max(1, bm.endX - bm.startX);
      const padA = bm.stemSide === 'down' && bm.beamLevel >= 2 ? g * 0.8 : g * 0.25;
      const padB = bm.stemSide === 'up' && bm.beamLevel >= 2 ? g * 0.8 : g * 0.25;
      const x0 = Math.max(0, Math.floor(Math.min(bm.startX, bm.endX) - g * 0.15));
      const x1 = Math.min(width - 1, Math.ceil(Math.max(bm.startX, bm.endX) + g * 0.15));
      for (let x = x0; x <= x1; x++) {
        const t = Math.max(0, Math.min(1, (x - bm.startX) / span));
        const by = bm.startY + (bm.endY - bm.startY) * t;
        const iy0 = Math.max(0, Math.floor(by - padA));
        const iy1 = Math.min(height - 1, Math.ceil(by + padB));
        for (let y = iy0; y <= iy1; y++) {
          arcImg[y * width + x] = 0;
        }
      }
    }
    for (const span of sysRasterSpans) {
      const g = getSystemGeometryAtX(sys, (span.startX + span.endX) / 2).lineGap;
      const pad = Math.max(2.2, span.meanThickness * 0.65, g * 0.22);
      const x0 = Math.max(0, Math.floor(span.startX - 1));
      const x1 = Math.min(width - 1, Math.ceil(span.endX + 1));
      for (let x = x0; x <= x1; x++) {
        const by = span.yAtX(x);
        const iy0 = Math.max(0, Math.floor(by - pad));
        const iy1 = Math.min(height - 1, Math.ceil(by + pad));
        for (let y = iy0; y <= iy1; y++) {
          arcImg[y * width + x] = 0;
        }
      }
    }

    for (const bar of sysBars) {
      const g = getSystemGeometryAtX(sys, bar.x).lineGap;
      const halfW = Math.max(2, g * 0.24);
      eraseRect(bar.x - halfW, Math.max(0, upperLimitY), bar.x + halfW, Math.min(height - 1, lowerLimitY), true);
    }

    // Bottom-up extraction of thin curved horizontal chains across the system content area
    const firstNoteX = sysNotes[0].x;
    const scanStart = Math.max(1, Math.floor(firstNoteX - sysRefGeom.lineGap * 1.2));
    const scanEnd = Math.min(width - 2, Math.ceil(sys.rightX - 1));
    const maxRunH = Math.max(3, Math.ceil(sysRefGeom.lineGap * 0.42));
    const maxGapGeneral = 3;
    const maxGapBridge = Math.max(7, Math.round(sysRefGeom.lineGap * 0.95));

    let active: ArcChain[] = [];
    const finished: ArcChain[] = [];

    const hasBridgeBetween = (xFrom: number, xTo: number, yEst: number): boolean => {
      const stepY = Math.max(2, Math.round(sysRefGeom.lineGap * 0.22));
      for (let x = xFrom + 1; x < xTo; x++) {
        if (x < 0 || x >= width) continue;
        for (let dy = -stepY; dy <= stepY; dy++) {
          const y = Math.round(yEst) + dy;
          if (y >= 0 && y < height && bridgeMask[y * width + x] === 1) return true;
        }
      }
      return false;
    };

    for (let x = scanStart; x <= scanEnd; x++) {
      const geom = getSystemGeometryAtX(sys, x);
      const yScan0 = Math.max(upperLimitY, Math.floor(geom.topY - geom.lineGap * 4.2));
      const yScan1 = Math.min(lowerLimitY, Math.ceil(geom.bottomY + geom.lineGap * 4.2));

      const runs: ArcPt[] = [];
      let y = yScan0;
      while (y <= yScan1) {
        if (arcImg[y * width + x] === 1) {
          const rTop = y;
          while (y <= yScan1 && arcImg[y * width + x] === 1) y++;
          const rBot = y - 1;
          const h = rBot - rTop + 1;
          if (h >= 1 && h <= maxRunH) {
            runs.push({ x, yTop: rTop, yBot: rBot, yMid: (rTop + rBot) / 2 });
          }
        } else {
          y++;
        }
      }

      const stillActive: ArcChain[] = [];
      for (const ch of active) {
        if (x - ch.lastX > maxGapBridge) {
          finished.push(ch);
        } else {
          stillActive.push(ch);
        }
      }
      active = stillActive;

      const matched = new Set<ArcChain>();
      for (const run of runs) {
        let bestCh: ArcChain | null = null;
        let bestScore = Infinity;
        for (const ch of active) {
          if (matched.has(ch) || x <= ch.lastX) continue;
          const dx = x - ch.lastX;
          const expY = ch.lastY + ch.slope * dx;
          const dy = Math.abs(run.yMid - expY);
          const allowedGap = dx <= maxGapGeneral || hasBridgeBetween(ch.lastX, x, (ch.lastY + run.yMid) / 2);
          if (!allowedGap) continue;
          const maxDy = Math.max(3.2, geom.lineGap * 0.38 + dx * 0.2);
          if (dy <= maxDy && dy < bestScore) {
            bestScore = dy;
            bestCh = ch;
          }
        }

        if (bestCh) {
          matched.add(bestCh);
          const dx = x - bestCh.lastX;
          const instSlope = Math.max(-1.15, Math.min(1.15, (run.yMid - bestCh.lastY) / dx));
          bestCh.slope =
            bestCh.pts.length <= 2
              ? instSlope * 0.7
              : bestCh.slope * 0.65 + instSlope * 0.35;
          const h = run.yBot - run.yTop + 1;
          bestCh.avgH = bestCh.avgH * 0.78 + h * 0.22;
          bestCh.lastX = x;
          bestCh.lastY = run.yMid;
          bestCh.pts.push(run);
        } else {
          active.push({
            startX: x,
            lastX: x,
            lastY: run.yMid,
            avgH: run.yBot - run.yTop + 1,
            slope: 0,
            pts: [run],
          });
        }
      }
    }
    for (const ch of active) finished.push(ch);

    // Merge split halves of a long slur separated by a wide stem/barline/notehead crossing
    const minMergeFrag = Math.max(5, Math.round(sysRefGeom.lineGap * 0.45));
    const candidates = finished
      .filter((ch) => ch.lastX - ch.startX + 1 >= minMergeFrag && ch.pts.length >= 4)
      .sort((a, b) => a.startX - b.startX);

    const mergedChains: ArcChain[] = [];
    const consumed = new Uint8Array(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      if (consumed[i]) continue;
      let cur = candidates[i];
      let didMerge = true;
      while (didMerge) {
        didMerge = false;
        let bestIdx = -1;
        let bestRms = Infinity;
        for (let j = i + 1; j < candidates.length; j++) {
          if (consumed[j]) continue;
          const nxt = candidates[j];
          const gapX = nxt.startX - cur.lastX;
          if (gapX < -2 || gapX > sysRefGeom.lineGap * 1.6) continue;
          const maxDy = sysRefGeom.lineGap * 1.1;
          if (Math.abs(nxt.pts[0].yMid - cur.lastY) > maxDy) continue;
          const combinedPts = [...cur.pts, ...nxt.pts].sort((a, b) => a.x - b.x);
          const fit = fitQuadratic(combinedPts);
          if (!fit) continue;
          if (
            Math.abs(fit.c2) >= Math.max(2.0, sysRefGeom.lineGap * 0.18) &&
            fit.rms <= Math.max(1.8, sysRefGeom.lineGap * 0.16) &&
            fit.rms < bestRms
          ) {
            bestRms = fit.rms;
            bestIdx = j;
          }
        }
        if (bestIdx >= 0) {
          const nxt = candidates[bestIdx];
          const combinedPts = [...cur.pts, ...nxt.pts].sort((a, b) => a.x - b.x);
          cur = {
            startX: combinedPts[0].x,
            lastX: combinedPts[combinedPts.length - 1].x,
            lastY: combinedPts[combinedPts.length - 1].yMid,
            avgH: (cur.avgH + nxt.avgH) / 2,
            slope: nxt.slope,
            pts: combinedPts,
          };
          consumed[bestIdx] = 1;
          didMerge = true;
        }
      }
      mergedChains.push(cur);
    }

    // Validate extracted curves via normalized quadratic fit
    interface DetectedCurve {
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      placement: ArcPlacement;
      bow: number;
      rms: number;
      spanX: number;
      yAt: (x: number) => number;
    }
    const curves: DetectedCurve[] = [];

    for (const ch of mergedChains) {
      const spanX = ch.lastX - ch.startX + 1;
      const midX = (ch.startX + ch.lastX) / 2;
      const gMid = getSystemGeometryAtX(sys, midX).lineGap;
      if (spanX < Math.max(10, gMid * 1.05)) continue;
      if (ch.pts.length / spanX < 0.42) continue;
      if (ch.avgH > Math.max(3.1, gMid * 0.36)) continue;

      const fit = fitQuadratic(ch.pts);
      if (!fit) continue;

      const bow = Math.abs(fit.c2);
      if (bow < Math.max(2.2, gMid * 0.22) || bow > Math.max(36, gMid * 3.4)) continue;
      if (fit.rms > Math.max(1.85, gMid * 0.16) || fit.maxErr > Math.max(3.8, gMid * 0.34)) continue;
      if (bow / Math.max(0.4, fit.rms) < 2.2) continue;

      const startY = fit.yAt(ch.startX);
      const endY = fit.yAt(ch.lastX);
      if (Math.abs(endY - startY) / spanX > 0.85) continue;

      // Require coverage across left, apex, and right portions of the arc
      let hasLeft = false;
      let hasApex = false;
      let hasRight = false;
      for (const p of ch.pts) {
        const u = (p.x - fit.midX) / fit.halfW;
        if (u <= -0.28) hasLeft = true;
        else if (u >= 0.28) hasRight = true;
        else hasApex = true;
      }
      if (!hasLeft || !hasApex || !hasRight) continue;

      const placement: ArcPlacement = fit.c2 > 0 ? 'above' : 'below';
      curves.push({
        startX: ch.startX,
        startY,
        endX: ch.lastX,
        endY,
        placement,
        bow,
        rms: fit.rms,
        spanX,
        yAt: fit.yAt,
      });
    }

    // Deduplicate overlapping detected curves (keep longer / tighter fit)
    curves.sort((a, b) => b.spanX - a.spanX || a.rms - b.rms);
    const dedupCurves: DetectedCurve[] = [];
    for (const c of curves) {
      const overlaps = dedupCurves.some((k) => {
        if (k.placement !== c.placement) return false;
        const ov = Math.min(k.endX, c.endX) - Math.max(k.startX, c.startX);
        if (ov < Math.min(k.spanX, c.spanX) * 0.6) return false;
        const testX = (Math.max(k.startX, c.startX) + Math.min(k.endX, c.endX)) / 2;
        const g = getSystemGeometryAtX(sys, testX).lineGap;
        return Math.abs(k.yAt(testX) - c.yAt(testX)) < g * 0.65;
      });
      if (!overlaps) dedupCurves.push(c);
    }

    const getNoteAnchorCandidates = (nh: GuidedNotehead, placement: ArcPlacement) => {
      const gNh = getSystemGeometryAtX(sys, nh.x).lineGap;
      const dir = placement === 'above' ? -1 : 1;
      const out: { x: number; y: number }[] = [
        { x: nh.x, y: nh.y + dir * gNh * 0.62 },
      ];
      const bmRef = placement === 'above' ? beamByUpNoteId.get(nh.id) : beamByDownNoteId.get(nh.id);
      if (bmRef) {
        const sx = getNoteheadStemX(nh, placement === 'above' ? 'up' : 'down', gNh);
        const sp = bmRef.endX - bmRef.startX;
        const t = Math.abs(sp) > 1 ? (sx - bmRef.startX) / sp : 0;
        const by = bmRef.startY + (bmRef.endY - bmRef.startY) * t;
        out.push({ x: sx, y: by + dir * gNh * 0.32 });
      } else if (placement === 'above' && (nh.stemDirection === 'up' || nh.stemDirection === 'both')) {
        out.push({
          x: getNoteheadStemX(nh, 'up', gNh),
          y: nh.y - nh.stemLength - gNh * 0.18,
        });
      } else if (placement === 'below' && (nh.stemDirection === 'down' || nh.stemDirection === 'both')) {
        const dLen = nh.stemDirection === 'both' ? (nh.downStemLength ?? nh.stemLength) : nh.stemLength;
        out.push({
          x: getNoteheadStemX(nh, 'down', gNh),
          y: nh.y + dLen + gNh * 0.18,
        });
      }
      return out;
    };

    const usedPairs = new Set<string>();

    for (const curve of dedupCurves) {
      const gStart = getSystemGeometryAtX(sys, curve.startX).lineGap;
      const gEnd = getSystemGeometryAtX(sys, curve.endX).lineGap;

      let bestStart: { nh: GuidedNotehead; cost: number } | null = null;
      let bestEnd: { nh: GuidedNotehead; cost: number } | null = null;

      for (const nh of sysNotes) {
        const anchors = getNoteAnchorCandidates(nh, curve.placement);
        const nhVoices = getNoteheadVoices(nh);
        const voiceBonus =
          !isPolySys
            ? 0
            : curve.placement === 'above' && nhVoices.some((v) => v === 1 || v === 3)
              ? -0.35 * gStart
              : curve.placement === 'below' && nhVoices.some((v) => v === 2 || v === 4)
                ? -0.35 * gStart
                : 0;

        for (const anc of anchors) {
          const dxS = Math.abs(anc.x - curve.startX);
          const dyS = Math.abs(anc.y - curve.startY);
          if (dxS <= gStart * 2.2 && dyS <= gStart * 2.15) {
            const cost = Math.hypot(dxS * 1.1, dyS) + voiceBonus;
            if (!bestStart || cost < bestStart.cost) {
              bestStart = { nh, cost };
            }
          }

          const dxE = Math.abs(anc.x - curve.endX);
          const dyE = Math.abs(anc.y - curve.endY);
          if (dxE <= gEnd * 2.2 && dyE <= gEnd * 2.15) {
            const cost = Math.hypot(dxE * 1.1, dyE) + voiceBonus;
            if (!bestEnd || cost < bestEnd.cost) {
              bestEnd = { nh, cost };
            }
          }
        }
      }

      if (!bestStart || !bestEnd) continue;
      const a = bestStart.nh;
      const b = bestEnd.nh;
      if (a.id === b.id || b.x - a.x < gStart * 0.4) continue;

      const pairKey = `${a.id}|${b.id}|${curve.placement}`;
      if (usedPairs.has(pairKey)) continue;
      usedPairs.add(pairKey);

      const barsBetween = sysBars.filter((bar) => bar.x > a.x + 2 && bar.x < b.x - 2).length;
      const aVoices = getNoteheadVoices(a);
      const bVoices = getNoteheadVoices(b);
      const sharedVoices = aVoices.filter((v) => bVoices.includes(v));
      const resolvedVoices: VoiceNumber[] =
        sharedVoices.length > 0
          ? sharedVoices
          : isPolySys
            ? curve.placement === 'below'
              ? [2]
              : [1]
            : [aVoices[0] ?? 1];
      const voice: VoiceAssignment = voicesToLegacyVoice(resolvedVoices);

      const interveningDifferentPitch = sysNotes.some(
        (mid) =>
          mid.x > a.x + gStart * 0.5 &&
          mid.x < b.x - gEnd * 0.5 &&
          mid.staffPos !== a.staffPos &&
          (!isPolySys || getNoteheadVoices(mid).some((mv) => resolvedVoices.includes(mv)))
      );
      const kind: ArcKind =
        a.staffPos === b.staffPos &&
        barsBetween <= 1 &&
        !interveningDifferentPitch &&
        Math.abs(b.x - a.x) <= gStart * 10.5
          ? 'tie'
          : 'slur';

      arcs.push({
        id: `arc-${sys.id}-${arcs.length + 1}`,
        systemId: sys.id,
        kind,
        startNoteId: a.id,
        endNoteId: b.id,
        placement: curve.placement,
        archHeight: Math.max(8, Math.round(curve.bow)),
        voice,
        voices: resolvedVoices,
      });
    }
  }

  return arcs;
}

function countMaxVerticalRun(
  img: Uint8Array,
  width: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  maxGap = 2
): { maxRun: number; barCols: number; barClusters: number } {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.max(ys, Math.ceil(y1));
  const targetH = Math.max(1, ye - ys + 1);
  let maxRun = 0;
  let barCols = 0;
  let barClusters = 0;
  let inBar = false;
  let gapCols = 0;

  for (let x = xs; x <= xe; x++) {
    let bestColRun = 0;
    let run = 0;
    let gap = 0;
    for (let y = ys; y <= ye; y++) {
      if (img[y * width + x] === 1) {
        run += 1 + gap;
        gap = 0;
        if (run > bestColRun) bestColRun = run;
      } else if (run > 0 && gap < maxGap) {
        gap++;
      } else {
        run = 0;
        gap = 0;
      }
    }
    if (bestColRun > maxRun) maxRun = bestColRun;
    if (bestColRun >= targetH * 0.72) {
      barCols++;
      if (!inBar) {
        barClusters++;
        inBar = true;
      }
      gapCols = 0;
    } else if (inBar) {
      gapCols++;
      if (gapCols >= 1) inBar = false;
    }
  }
  return { maxRun, barCols, barClusters };
}

function classifyClefGroup(
  noStaff: Uint8Array,
  width: number,
  height: number,
  geom: ReturnType<typeof getSystemGeometryAtX>,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): ClefType {
  const g = geom.lineGap;
  const staffH = Math.max(1, geom.lines[4] - geom.lines[0]);
  const boxW = Math.max(1, maxX - minX + 1);
  const topLine = geom.lines[0];
  const botLine = geom.lines[4];

  const density = (x0: number, y0: number, x1: number, y1: number): number => {
    const res = countRegionInk(noStaff, width, height, x0, y0, x1, y1);
    return res.total > 0 ? res.ink / res.total : 0;
  };

  // True vertical extent of non-trivial ink (rows with >= 2 px) inside box X span
  let effMinY = maxY;
  let effMaxY = minY;
  const scanTop = Math.max(0, Math.floor(minY));
  const scanBot = Math.min(height - 1, Math.ceil(maxY));
  for (let y = scanTop; y <= scanBot; y++) {
    let rowInk = 0;
    const off = y * width;
    for (let x = minX; x <= maxX; x++) {
      if (noStaff[off + x] === 1) rowInk++;
    }
    if (rowInk >= 2) {
      if (y < effMinY) effMinY = y;
      if (y > effMaxY) effMaxY = y;
    }
  }
  if (effMinY > effMaxY) {
    effMinY = minY;
    effMaxY = maxY;
  }

  const topProtrude = (topLine - effMinY) / g;
  const botProtrude = (effMaxY - botLine) / g;

  // Left vertical bar check (signature of C-clef / alto clef)
  const leftZoneEnd = minX + Math.max(4, Math.min(boxW * 0.48, g * 1.1));
  const leftBar = countMaxVerticalRun(noStaff, width, minX, leftZoneEnd, topLine + 1, botLine - 1, 2);
  const leftBarFrac = leftBar.maxRun / staffH;

  // Left upper vs lower halves & bottom staff band
  const upperLeftInk = density(minX, topLine, minX + boxW * 0.35, geom.lines[2]);
  const lowerLeftInk = density(minX, geom.lines[2], minX + boxW * 0.35, botLine);
  const upperHalfInk = density(minX, topLine, maxX, geom.lines[2]);
  const lowerHalfInk = density(minX, geom.lines[2], maxX, botLine);
  const botSpaceInk = density(minX, geom.lines[3] + g * 0.38, maxX, botLine + g * 0.12);
  const lowerBandInk = density(minX, geom.lines[3], maxX, botLine);

  // Upper & lower lobe ink on the right side (for C-clef)
  const rightUpperInk = density(minX + boxW * 0.45, topLine, maxX, geom.lines[2]);
  const rightLowerInk = density(minX + boxW * 0.45, geom.lines[2], maxX, botLine);

  // Bass clef two-dot pattern in spaces 1 & 2 on the right edge
  const dotZoneX0 = Math.max(minX + boxW * 0.58, maxX - g * 0.72);
  const space1DotInk = density(dotZoneX0, geom.lines[0] + g * 0.12, maxX, geom.lines[1] - g * 0.08);
  const space2DotInk = density(dotZoneX0, geom.lines[1] + g * 0.12, maxX, geom.lines[2] - g * 0.08);
  const onLine1Right = density(dotZoneX0, geom.lines[1] - g * 0.1, maxX, geom.lines[1] + g * 0.1);
  const hasBassDots = space1DotInk >= 0.09 && space2DotInk >= 0.09 && onLine1Right < Math.min(space1DotInk, space2DotInk) * 0.9;

  // Upper/lower protrusion ink for treble clef
  const aboveStaffInk = density(minX, Math.max(0, topLine - g * 1.6), maxX, topLine - g * 0.32);
  const belowStaffInk = density(minX, botLine + g * 0.32, maxX, Math.min(height - 1, botLine + g * 1.6));

  // Score Alto (C-clef)
  let scoreAlto = 0;
  if (topProtrude <= 0.35 && botProtrude <= 0.35) scoreAlto += 2.6;
  else if (topProtrude > 0.65 || botProtrude > 0.65) scoreAlto -= 3.8;
  if (leftBarFrac >= 0.80) scoreAlto += 4.2;
  else if (leftBarFrac >= 0.68) scoreAlto += 2.4;
  else if (leftBarFrac < 0.52) scoreAlto -= 2.4;
  if (leftBar.barClusters >= 2) scoreAlto += 3.0;
  if (upperLeftInk >= 0.32 && lowerLeftInk >= 0.32) scoreAlto += 2.0;
  if (lowerBandInk >= 0.16 && botSpaceInk >= 0.10) scoreAlto += 1.6;
  if (rightUpperInk >= 0.12 && rightLowerInk >= 0.12 && Math.abs(upperHalfInk - lowerHalfInk) <= 0.22) {
    scoreAlto += 1.4;
  }
  if (botSpaceInk < 0.06 && leftBarFrac < 0.60) scoreAlto -= 3.0;

  // Score Bass (F-clef)
  let scoreBass = 0;
  if (topProtrude <= 0.38) scoreBass += 1.4;
  else if (topProtrude > 0.62) scoreBass -= 3.2;
  if (botSpaceInk < 0.08) scoreBass += 3.6;
  else if (botSpaceInk < 0.15) scoreBass += 1.6;
  else if (botSpaceInk >= 0.24) scoreBass -= 2.8;
  if (botProtrude <= -0.32) scoreBass += 2.8;
  else if (botProtrude > 0.32) scoreBass -= 2.6;
  if (hasBassDots) scoreBass += 2.4;
  else if (space1DotInk >= 0.10 && space2DotInk >= 0.10) scoreBass += 1.2;
  if (upperLeftInk >= lowerLeftInk * 1.45 + 0.04) scoreBass += 1.6;
  if (leftBarFrac >= 0.78) scoreBass -= 3.8;
  if (leftBar.barClusters >= 2 && lowerBandInk >= 0.18) scoreBass -= 3.2;

  // Score Treble (G-clef)
  let scoreTreble = 0;
  if (topProtrude >= 0.52) scoreTreble += 3.6;
  else if (topProtrude >= 0.34) scoreTreble += 1.5;
  else if (topProtrude <= 0.18) scoreTreble -= 2.0;
  if (botProtrude >= 0.40) scoreTreble += 2.6;
  else if (botProtrude >= 0.24) scoreTreble += 0.9;
  if (aboveStaffInk >= 0.06) scoreTreble += 1.4;
  if (belowStaffInk >= 0.05) scoreTreble += 1.0;
  if (leftBarFrac >= 0.78) scoreTreble -= 3.2;
  if (leftBar.barClusters >= 2 && topProtrude < 0.35) scoreTreble -= 3.2;
  if (botSpaceInk < 0.08 && botProtrude < -0.2) scoreTreble -= 3.2;
  if (lowerHalfInk >= 0.16 && upperHalfInk >= 0.12) scoreTreble += 0.6;

  if (scoreAlto >= scoreBass && scoreAlto >= scoreTreble) return 'alto';
  if (scoreBass >= scoreTreble) return 'bass';
  return 'treble';
}

export function detectGuidedStep8Clefs(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[]
): GuidedClefItem[] {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const clefs: GuidedClefItem[] = [];

  for (const sys of systems) {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const firstBar =
      barlines
        .filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 2.5)
        .sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;

    const xStart = Math.max(0, Math.round(sys.leftX + Math.max(2, g * 0.12)));
    const xEnd = Math.min(width - 1, firstBar - 2, Math.round(sys.leftX + g * 5.8));
    const y0 = Math.max(0, Math.floor(geom.topY - g * 1.9));
    const y1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 1.9));

    const rawComps = extractHeaderComponents2D(
      noStaff,
      width,
      height,
      xStart,
      xEnd,
      y0,
      y1,
      Math.max(4, Math.round(g * 0.25))
    );

    // Exclude bracket hooks, brace tips, and stray text entirely outside staff lines
    // as well as ultra-thin vertical left-border slivers right on sys.leftX.
    const coreTop = geom.lines[0] - g * 0.18;
    const coreBot = geom.lines[4] + g * 0.18;
    const validComps = rawComps.filter((c) => {
      const cw = c.maxX - c.minX + 1;
      const ch = c.maxY - c.minY + 1;
      if (c.maxY < coreTop || c.minY > coreBot) return false;
      // Left-edge bracket / system border sliver (thin, flush against sys.leftX)
      if (c.minX <= sys.leftX + 3 && cw <= Math.max(3, Math.round(g * 0.22)) && ch >= g * 3.2) {
        return false;
      }
      // Tall narrow bracket line extending far outside both top and bottom of staff
      if (c.minY < geom.lines[0] - g * 1.15 && c.maxY > geom.lines[4] + g * 1.15 && cw <= g * 0.6) {
        return false;
      }
      // Bracket bottom hook / serif extending inward from left edge mostly below bottom line
      const overlapCore = Math.max(0, Math.min(c.maxY, geom.lines[4]) - Math.max(c.minY, geom.lines[0]));
      if (c.minX <= xStart + 2 && overlapCore < ch * 0.35 && (c.maxY > geom.lines[4] + g * 0.45 || c.minY < geom.lines[0] - g * 0.45)) {
        return false;
      }
      return true;
    });

    // Anchor on the leftmost substantial clef component inside the opening region
    const anchor = validComps.find((c) => {
      if (c.minX > sys.leftX + g * 4.2) return false;
      const overlapCore = Math.max(0, Math.min(c.maxY, geom.lines[4]) - Math.max(c.minY, geom.lines[0]));
      return overlapCore >= g * 0.9 || c.area >= Math.max(12, Math.round(g * 1.2));
    });

    let detectedClef: ClefType = 'treble';
    let x = Math.round(sys.leftX + g * 0.9);
    let yTop = Math.round(geom.topY - g * 0.7);
    let yBottom = Math.round(geom.bottomY + g * 0.7);
    let clefWidth = Math.round(g * 2.1);

    if (anchor) {
      let grpMinX = anchor.minX;
      let grpMaxX = anchor.maxX;
      let grpMinY = anchor.minY;
      let grpMaxY = anchor.maxY;

      const anchorIdx = validComps.indexOf(anchor);
      const maxClefWidth = g * 2.95;

      // Track whether the anchor starts like a tall vertical left bar of a C-clef
      const anchorH = anchor.maxY - anchor.minY + 1;
      const anchorW = anchor.maxX - anchor.minX + 1;
      let looksLikeCClefLeft =
        anchorH >= g * 3.0 &&
        anchorW <= g * 1.15 &&
        anchor.minY >= geom.lines[0] - g * 0.38 &&
        anchor.maxY <= geom.lines[4] + g * 0.38;

      for (let i = 0; i < validComps.length; i++) {
        if (i === anchorIdx) continue;
        const c = validComps[i];
        const cw = c.maxX - c.minX + 1;
        const ch = c.maxY - c.minY + 1;
        const cy = (c.minY + c.maxY) / 2;

        // Ignore anything far to the left of the anchor (spurious border specks)
        if (c.maxX < grpMinX - g * 0.35) continue;

        const nextMaxX = Math.max(grpMaxX, c.maxX);
        const nextMinX = Math.min(grpMinX, c.minX);
        if (nextMaxX - nextMinX + 1 > maxClefWidth) continue;

        const gapX = c.minX - grpMaxX;
        const grpW = grpMaxX - grpMinX + 1;
        const grpH = grpMaxY - grpMinY + 1;
        const overlapsX = c.minX <= grpMaxX + 2 && c.maxX >= grpMinX - 2;

        let shouldMerge = false;

        // 1. Vertically split fragments of the same symbol (e.g. treble loop / tail after staff removal)
        if (overlapsX && c.minY >= geom.lines[0] - g * 1.85 && c.maxY <= geom.lines[4] + g * 1.85) {
          shouldMerge = true;
        }
        // 2. Small bass-clef dots in spaces 1 & 2 right next to the F-clef body
        else if (
          cw <= g * 0.72 &&
          ch <= g * 0.72 &&
          gapX >= -2 &&
          gapX <= g * 0.85 &&
          cy >= geom.lines[0] - g * 0.08 &&
          cy <= geom.lines[2] + g * 0.25 &&
          grpMaxY <= geom.lines[3] + g * 0.85
        ) {
          shouldMerge = true;
        }
        // 3. Companion vertical bar and curved lobes of an alto/C-clef
        else if (
          looksLikeCClefLeft &&
          gapX >= -2 &&
          gapX <= g * 0.88 &&
          c.minY >= geom.lines[0] - g * 0.4 &&
          c.maxY <= geom.lines[4] + g * 0.4
        ) {
          // Stop once we already absorbed a wide full-height C-clef (bars + lobes) so we don't grab the first sharp
          const alreadyHasFullCClef = grpW >= g * 1.55 && grpH >= g * 3.2;
          if (!alreadyHasFullCClef || (overlapsX || gapX <= g * 0.35)) {
            shouldMerge = true;
          }
        }
        // 4. Tightly adjacent parts of the same clef body (e.g. broken curve / left bar + arch)
        else if (
          gapX >= -2 &&
          gapX <= g * 0.48 &&
          grpW < g * 1.9 &&
          c.minY >= geom.lines[0] - g * 0.55 &&
          c.maxY <= geom.lines[4] + g * 0.55
        ) {
          shouldMerge = true;
        }

        if (shouldMerge) {
          grpMinX = nextMinX;
          grpMaxX = nextMaxX;
          grpMinY = Math.min(grpMinY, c.minY);
          grpMaxY = Math.max(grpMaxY, c.maxY);
          if (
            !looksLikeCClefLeft &&
            grpMaxX - grpMinX + 1 <= g * 1.25 &&
            grpMaxY - grpMinY + 1 >= g * 3.0 &&
            grpMinY >= geom.lines[0] - g * 0.38 &&
            grpMaxY <= geom.lines[4] + g * 0.38
          ) {
            looksLikeCClefLeft = true;
          }
        }
      }

      // Trim any pure outer vertical specks caused by bracket hooks just below/above the staff
      const trimmed = trimNonStaffInkBox(
        noStaff,
        width,
        height,
        grpMinX,
        Math.max(Math.floor(geom.lines[0] - g * 1.75), grpMinY),
        grpMaxX,
        Math.min(Math.ceil(geom.lines[4] + g * 1.75), grpMaxY)
      );
      const bx0 = trimmed ? trimmed.x0 : grpMinX;
      const bx1 = trimmed ? trimmed.x1 : grpMaxX;
      const by0 = trimmed ? trimmed.y0 : grpMinY;
      const by1 = trimmed ? trimmed.y1 : grpMaxY;

      detectedClef = classifyClefGroup(noStaff, width, height, geom, bx0, bx1, by0, by1);
      x = Math.round((bx0 + bx1) / 2);
      clefWidth = Math.max(Math.round(g * 1.6), Math.round(bx1 - bx0 + 1));

      if (detectedClef === 'alto') {
        yTop = Math.min(by0, Math.round(geom.lines[0]));
        yBottom = Math.max(by1, Math.round(geom.lines[4]));
      } else if (detectedClef === 'bass') {
        yTop = Math.min(by0, Math.round(geom.lines[0]));
        yBottom = Math.min(
          Math.max(by1, Math.round(geom.lines[3] + g * 0.2)),
          Math.round(geom.lines[4] + g * 0.2)
        );
      } else {
        yTop = by0;
        yBottom = by1;
      }
    }

    clefs.push({
      systemId: sys.id,
      clef: detectedClef,
      x,
      yTop,
      yBottom,
      width: clefWidth,
    });
  }

  return clefs;
}

interface KeyHeaderComp2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
}

function extractHeaderComponents2D(
  noStaff: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  minArea: number
): KeyHeaderComp2D[] {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.min(height - 1, Math.ceil(y1));
  const roiW = xe - xs + 1;
  const roiH = ye - ys + 1;
  if (roiW <= 1 || roiH <= 1) return [];

  const visited = new Uint8Array(roiW * roiH);
  const qx = new Int32Array(roiW * roiH);
  const qy = new Int32Array(roiW * roiH);
  const comps: KeyHeaderComp2D[] = [];

  for (let y = ys; y <= ye; y++) {
    for (let x = xs; x <= xe; x++) {
      const lx = x - xs;
      const ly = y - ys;
      const vIdx = ly * roiW + lx;
      if (visited[vIdx] || noStaff[y * width + x] !== 1) continue;

      let head = 0;
      let tail = 0;
      qx[tail] = x;
      qy[tail] = y;
      tail++;
      visited[vIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;

      while (head < tail) {
        const cx = qx[head];
        const cy = qy[head];
        head++;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < ys || ny > ye) continue;
          const nly = ny - ys;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < xs || nx > xe) continue;
            const nlx = nx - xs;
            const nvIdx = nly * roiW + nlx;
            if (visited[nvIdx] || noStaff[ny * width + nx] !== 1) continue;
            visited[nvIdx] = 1;
            qx[tail] = nx;
            qy[tail] = ny;
            tail++;
          }
        }
      }

      if (area >= minArea) {
        comps.push({ minX, maxX, minY, maxY, area });
      }
    }
  }

  comps.sort((a, b) => a.minX - b.minX || a.minY - b.minY);
  return comps;
}

interface HeaderColumnStack {
  comps: KeyHeaderComp2D[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  totalW: number;
  totalH: number;
  area: number;
}

interface SystemHeaderSegmentation {
  clefEndX: number;
  firstBarX: number;
  stacks: HeaderColumnStack[];
  timeSigStack: HeaderColumnStack | null;
  timeSigCandidate: { ts: GuidedTimeSignature; margin: number } | null;
  keyEndLimitX: number;
}

function getHeaderClefEndX(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  firstBar: number,
  sysClef?: GuidedClefItem
): number {
  const geom = getSystemGeometryAtX(sys, sys.leftX);
  const g = geom.lineGap;
  const clusters = findHeaderClusters(noStaff, width, height, sys, firstBar);
  const clefCluster = sysClef
    ? clusters.find((c) => sysClef.x >= c.minX - g * 0.5 && sysClef.x <= c.maxX + g * 0.5)
    : clusters[0];

  if (sysClef) {
    return Math.max(
      Math.round(sys.leftX + g * 1.6),
      Math.round(
        sysClef.width
          ? sysClef.x + sysClef.width / 2 + 2
          : clefCluster
            ? Math.min(sysClef.x + g * 1.5, clefCluster.maxX + 2)
            : sysClef.x + g * 1.15
      )
    );
  }
  return Math.round(
    clefCluster && clefCluster.minX <= sys.leftX + g * 4.5
      ? clefCluster.maxX + 2
      : sys.leftX + g * 2.4
  );
}

function groupHeaderColumnStacks(
  comps: KeyHeaderComp2D[],
  sys: GuidedStaffSystem
): HeaderColumnStack[] {
  const geom = getSystemGeometryAtX(sys, sys.leftX);
  const g = geom.lineGap;
  const rawGroups: KeyHeaderComp2D[][] = [];

  for (const comp of comps) {
    const w = comp.maxX - comp.minX + 1;
    const h = comp.maxY - comp.minY + 1;
    if (w < 2 && h < 3) continue;
    // Ignore far-out specks outside the extended staff band
    if (comp.maxY < geom.topY - g * 0.75 || comp.minY > geom.bottomY + g * 0.75) continue;

    // Require genuine X overlap (<= 1px tolerance) so vertically stacked time-sig digits group together
    // without merging horizontally adjacent symbols (e.g. a flat right before 3/4).
    const match = rawGroups.find((grp) => {
      const gMinX = Math.min(...grp.map((item) => item.minX));
      const gMaxX = Math.max(...grp.map((item) => item.maxX));
      return Math.min(gMaxX, comp.maxX) >= Math.max(gMinX, comp.minX) - 1;
    });
    if (match) {
      match.push(comp);
    } else {
      rawGroups.push([comp]);
    }
  }

  const stacks: HeaderColumnStack[] = rawGroups.map((grp) => {
    const minX = Math.min(...grp.map((c) => c.minX));
    const maxX = Math.max(...grp.map((c) => c.maxX));
    const minY = Math.min(...grp.map((c) => c.minY));
    const maxY = Math.max(...grp.map((c) => c.maxY));
    const area = grp.reduce((acc, c) => acc + c.area, 0);
    return {
      comps: grp,
      minX,
      maxX,
      minY,
      maxY,
      totalW: maxX - minX + 1,
      totalH: maxY - minY + 1,
      area,
    };
  });

  stacks.sort((a, b) => a.minX - b.minX || a.minY - b.minY);
  return stacks;
}

function classifyTimeSigStack(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  stack: HeaderColumnStack
): { ts: GuidedTimeSignature; margin: number } | null {
  const { minX, maxX, minY, maxY, totalW, totalH, comps } = stack;
  const localGeom = getSystemGeometryAtX(sys, (minX + maxX) / 2);
  const lg = localGeom.lineGap;

  // Case 1: Stacked two-digit time signature (e.g. 4/4, 3/4, 2/4, 6/8, 12/8)
  if (totalH >= lg * 2.65 && totalH <= lg * 4.85 && totalW >= lg * 0.55 && totalW <= lg * 3.1) {
    const topBox = trimNonStaffInkBox(
      noStaff,
      width,
      height,
      minX,
      localGeom.lines[0] - lg * 0.45,
      maxX,
      localGeom.lines[2] - 1
    );
    const botBox = trimNonStaffInkBox(
      noStaff,
      width,
      height,
      minX,
      localGeom.lines[2] + 1,
      maxX,
      localGeom.lines[4] + lg * 0.45
    );

    if (topBox && botBox) {
      const uH = topBox.y1 - topBox.y0 + 1;
      const uW = topBox.x1 - topBox.x0 + 1;
      const lH = botBox.y1 - botBox.y0 + 1;
      const lW = botBox.x1 - botBox.x0 + 1;

      const midBand = countRegionInk(
        noStaff,
        width,
        height,
        minX,
        localGeom.lines[2] - 2,
        maxX,
        localGeom.lines[2] + 2
      );
      const midR = midBand.total > 0 ? midBand.ink / midBand.total : 1;
      const topR = topBox.ink / Math.max(1, uW * uH);
      const botR = botBox.ink / Math.max(1, lW * lH);

      if (
        uH >= lg * 1.12 &&
        lH >= lg * 1.12 &&
        uW >= lg * 0.42 &&
        lW >= lg * 0.42 &&
        topR >= 0.14 &&
        botR >= 0.14 &&
        topR <= 0.78 &&
        botR <= 0.78 &&
        (midR < Math.min(topR, botR) * 0.78 || (uH <= lg * 2.25 && lH <= lg * 2.25))
      ) {
        const numRes = classifyTimeSigDigit(noStaff, width, height, topBox, 'numerator');
        const denRes = classifyTimeSigDigit(noStaff, width, height, botBox, 'denominator');
        return {
          ts: {
            systemId: sys.id,
            beats: numRes.digit,
            beatType: denRes.digit,
            x: Math.round((minX + maxX) / 2),
            yTop: Math.round(localGeom.topY),
            yBottom: Math.round(localGeom.bottomY),
            detectedBy: 'header-cv',
          },
          margin: numRes.margin,
        };
      }
    }
  }

  // Case 2: Common Time (C = 4/4) or Cut Time (C| = 2/2)
  if (
    comps.length === 1 &&
    totalH >= lg * 1.55 &&
    totalH <= lg * 3.25 &&
    totalW >= lg * 0.72 &&
    totalW <= lg * 2.4 &&
    minY >= localGeom.lines[0] - lg * 0.25 &&
    maxY <= localGeom.lines[4] + lg * 0.25
  ) {
    const cBox = trimNonStaffInkBox(noStaff, width, height, minX, minY, maxX, maxY);
    if (cBox) {
      const cw = cBox.x1 - cBox.x0 + 1;
      const ch = cBox.y1 - cBox.y0 + 1;
      const leftArc = countRegionInk(
        noStaff,
        width,
        height,
        cBox.x0,
        cBox.y0 + ch * 0.15,
        cBox.x0 + cw * 0.45,
        cBox.y0 + ch * 0.85
      );
      const midRightGap = countRegionInk(
        noStaff,
        width,
        height,
        cBox.x0 + cw * 0.56,
        cBox.y0 + ch * 0.34,
        cBox.x1,
        cBox.y0 + ch * 0.66
      );
      const topRight = countRegionInk(
        noStaff,
        width,
        height,
        cBox.x0 + cw * 0.5,
        cBox.y0,
        cBox.x1,
        cBox.y0 + ch * 0.32
      );
      const botRight = countRegionInk(
        noStaff,
        width,
        height,
        cBox.x0 + cw * 0.5,
        cBox.y0 + ch * 0.68,
        cBox.x1,
        cBox.y1
      );
      const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
      const midRightR = midRightGap.total > 0 ? midRightGap.ink / midRightGap.total : 1;
      const trR = topRight.total > 0 ? topRight.ink / topRight.total : 0;
      const brR = botRight.total > 0 ? botRight.ink / botRight.total : 0;

      if (leftR >= 0.26 && midRightR <= 0.15 && (trR >= 0.14 || brR >= 0.14)) {
        let hasCutBar = false;
        for (let cx = Math.floor(cBox.x0 + cw * 0.36); cx <= Math.ceil(cBox.x0 + cw * 0.64); cx++) {
          let colInk = 0;
          for (let cy = cBox.y0; cy <= cBox.y1; cy++) {
            if (noStaff[cy * width + cx] === 1) colInk++;
          }
          if (colInk / ch >= 0.82) {
            hasCutBar = true;
            break;
          }
        }
        return {
          ts: {
            systemId: sys.id,
            beats: hasCutBar ? 2 : 4,
            beatType: hasCutBar ? 2 : 4,
            x: Math.round((minX + maxX) / 2),
            yTop: Math.round(localGeom.topY),
            yBottom: Math.round(localGeom.bottomY),
            detectedBy: 'header-cv',
          },
          margin: 3.0,
        };
      }
    }
  }

  return null;
}

function classifyKeyAccidentalShape(
  noStaff: Uint8Array,
  width: number,
  height: number,
  comp: KeyHeaderComp2D,
  g: number,
  lineThick: number
): 'sharp' | 'flat' | 'unknown' {
  const w = comp.maxX - comp.minX + 1;
  const h = comp.maxY - comp.minY + 1;
  if (w < Math.max(2, g * 0.2) || h < g * 0.95 || h > g * 2.9) return 'unknown';

  const fillRatio = comp.area / Math.max(1, w * h);
  if (fillRatio < 0.14 || fillRatio > 0.78) return 'unknown';

  const midY = (comp.minY + comp.maxY) / 2;
  const upper = countRegionInk(noStaff, width, height, comp.minX, comp.minY, comp.maxX, midY);
  const lower = countRegionInk(noStaff, width, height, comp.minX, midY, comp.maxX, comp.maxY);
  const uR = upper.total > 0 ? upper.ink / upper.total : 0;
  const lR = lower.total > 0 ? lower.ink / lower.total : 0;

  const topRight = countRegionInk(
    noStaff,
    width,
    height,
    comp.minX + w * 0.42,
    comp.minY,
    comp.maxX,
    comp.minY + h * 0.44
  );
  const trR = topRight.total > 0 ? topRight.ink / topRight.total : 0;

  // Measure continuous vertical ink runs per column (bridging small staff-line removal cuts)
  const maxGap = Math.max(2, Math.ceil(lineThick + 1));
  const colRuns = new Float32Array(w);
  for (let lx = 0; lx < w; lx++) {
    const x = comp.minX + lx;
    let bestRun = 0;
    let curRun = 0;
    let gap = 0;
    let started = false;
    for (let y = comp.minY; y <= comp.maxY; y++) {
      if (noStaff[y * width + x] === 1) {
        if (!started) {
          started = true;
          curRun = 1;
        } else {
          curRun += 1 + gap;
        }
        gap = 0;
        if (curRun > bestRun) bestRun = curRun;
      } else if (started) {
        gap++;
        if (gap > maxGap) {
          started = false;
          curRun = 0;
          gap = 0;
        }
      }
    }
    colRuns[lx] = bestRun / h;
  }

  // Left vertical stem ratio (for flat and sharp)
  const leftColsEnd = Math.max(1, Math.ceil(w * 0.36));
  let leftStemRun = 0;
  let leftStemX = 0;
  for (let lx = 0; lx < leftColsEnd; lx++) {
    if (colRuns[lx] > leftStemRun) {
      leftStemRun = colRuns[lx];
      leftStemX = lx;
    }
  }

  // Right vertical stem ratio (distinct from left stem, for sharp)
  const rightColsStart = Math.min(w - 1, Math.max(leftStemX + 2, Math.floor(w * 0.48)));
  let rightStemRun = 0;
  for (let lx = rightColsStart; lx < w; lx++) {
    if (colRuns[lx] > rightStemRun) {
      rightStemRun = colRuns[lx];
    }
  }

  // Flat (♭): tall left stem, empty upper-right, heavier lower belly
  if (
    w <= g * 1.18 &&
    leftStemRun >= 0.5 &&
    ((lR > uR * 1.24 && trR <= 0.22) || (trR <= 0.12 && lR >= uR * 1.02))
  ) {
    return 'flat';
  }

  // Sharp (♯): two vertical stems separated horizontally with balanced upper/lower ink
  if (
    w >= Math.max(4, g * 0.36) &&
    w <= g * 1.48 &&
    leftStemRun >= 0.42 &&
    rightStemRun >= 0.42 &&
    uR >= 0.12 &&
    lR >= 0.12 &&
    Math.max(uR, lR) <= Math.min(uR, lR) * 2.15 &&
    trR >= 0.12
  ) {
    return 'sharp';
  }

  // Unknown (e.g. broken time-sig digit fragment, noise, C/C| fragment) -> do NOT blindly count as sharp
  return 'unknown';
}

function segmentGuidedSystemHeader(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  barlines: GuidedBarline[],
  sysClef?: GuidedClefItem
): SystemHeaderSegmentation {
  const geom = getSystemGeometryAtX(sys, sys.leftX);
  const g = geom.lineGap;
  const firstBarX =
    barlines
      .filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 3)
      .sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;

  const clefEndX = getHeaderClefEndX(noStaff, width, height, sys, firstBarX, sysClef);
  const scanX1 = Math.min(firstBarX - 2, Math.round(sys.leftX + g * 14.5));
  const roiY0 = Math.max(0, Math.floor(geom.topY - g * 1.2));
  const roiY1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 1.2));

  const rawComps = extractHeaderComponents2D(
    noStaff,
    width,
    height,
    clefEndX,
    scanX1,
    roiY0,
    roiY1,
    Math.max(5, Math.round(g * 0.45))
  );
  const stacks = groupHeaderColumnStacks(rawComps, sys);

  let timeSigStack: HeaderColumnStack | null = null;
  let timeSigCandidate: { ts: GuidedTimeSignature; margin: number } | null = null;

  for (const stack of stacks) {
    const tsCand = classifyTimeSigStack(noStaff, width, height, sys, stack);
    if (tsCand) {
      timeSigStack = stack;
      timeSigCandidate = tsCand;
      break;
    }
  }

  const keyEndLimitX = timeSigStack ? Math.max(clefEndX, timeSigStack.minX - 2) : firstBarX - 2;

  return {
    clefEndX,
    firstBarX,
    stacks,
    timeSigStack,
    timeSigCandidate,
    keyEndLimitX,
  };
}

export function detectGuidedKeySignatures(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  clefs: GuidedClefItem[] = []
): {
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
} {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);

  let keyFifths = 0;
  const keyBoxes: GuidedKeySignatureBox[] = [];

  systems.forEach((sys, sysIdx) => {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const lineThick = Math.max(1, sys.lineThickness || 2);
    const sysClef = clefs.find((c) => c.systemId === sys.id);

    // SSOT header segmentation: time signature column is detected first and forms a hard right boundary
    const header = segmentGuidedSystemHeader(noStaff, width, height, sys, barlines, sysClef);
    const scanX0 = header.clefEndX;
    const scanX1 = header.keyEndLimitX;
    const roiY0 = Math.max(0, Math.floor(geom.topY - g * 1.2));
    const roiY1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 1.2));

    const rawComps =
      scanX1 > scanX0
        ? extractHeaderComponents2D(
            noStaff,
            width,
            height,
            scanX0,
            scanX1,
            roiY0,
            roiY1,
            Math.max(5, Math.round(g * 0.45))
          )
        : [];

    // Reunite sharp stems broken by staff-line removal (2 vertical stems at the SAME pitch height!)
    const mergedComps: KeyHeaderComp2D[] = [];
    const consumed = new Uint8Array(rawComps.length);
    for (let i = 0; i < rawComps.length; i++) {
      if (consumed[i]) continue;
      let cur = { ...rawComps[i] };
      consumed[i] = 1;
      const curH = cur.maxY - cur.minY + 1;
      const curW = cur.maxX - cur.minX + 1;
      const curCy = (cur.minY + cur.maxY) / 2;

      if (curW <= g * 0.65 && curH >= g * 0.85 && curH <= g * 2.8) {
        for (let j = i + 1; j < rawComps.length; j++) {
          if (consumed[j]) continue;
          const nxt = rawComps[j];
          if (nxt.minX - cur.maxX > g * 0.62) break;
          const nxtH = nxt.maxY - nxt.minY + 1;
          const nxtW = nxt.maxX - nxt.minX + 1;
          const nxtCy = (nxt.minY + nxt.maxY) / 2;

          const isSmallBridge =
            nxtW <= g * 0.65 &&
            nxtH <= g * 0.8 &&
            nxt.minY >= cur.minY - g * 0.25 &&
            nxt.maxY <= cur.maxY + g * 0.25;
          const isMateStem =
            nxtW <= g * 0.42 &&
            nxtH >= g * 0.85 &&
            nxtH <= g * 2.8 &&
            Math.abs(nxtCy - curCy) <= g * 0.35 &&
            nxt.maxX - cur.minX <= g * 1.25;

          if (isSmallBridge || isMateStem) {
            cur = {
              minX: Math.min(cur.minX, nxt.minX),
              maxX: Math.max(cur.maxX, nxt.maxX),
              minY: Math.min(cur.minY, nxt.minY),
              maxY: Math.max(cur.maxY, nxt.maxY),
              area: cur.area + nxt.area,
            };
            consumed[j] = 1;
            if (isMateStem) break;
          }
        }
      }
      mergedComps.push(cur);
    }

    let keyStart = Math.round(
      sysClef
        ? Math.max(
            sys.leftX + g * 2.2,
            sysClef.x + (sysClef.width ? sysClef.width / 2 + 2 : g * 1.25)
          )
        : sys.leftX + g * 2.6
    );
    let keyEnd = keyStart;
    let sharpCount = 0;
    let flatCount = 0;
    let polarity: 'sharp' | 'flat' | null = null;
    let foundAnyAcc = false;

    for (let i = 0; i < mergedComps.length; i++) {
      if (sharpCount + flatCount >= 7) break;
      const c = mergedComps[i];
      if (c.maxX > header.keyEndLimitX + 1) break;
      if (foundAnyAcc && c.minX - keyEnd > g * 2.4) break;

      const w = c.maxX - c.minX + 1;
      const h = c.maxY - c.minY + 1;

      // Skip tiny noise/clef specks
      if (h < g * 0.85 || c.area < Math.max(8, Math.round(g * 0.8))) {
        continue;
      }

      if (w >= Math.max(2, g * 0.2) && w <= g * 1.48 && h >= g * 0.95 && h <= g * 2.9) {
        const shape = classifyKeyAccidentalShape(noStaff, width, height, c, g, lineThick);
        if (shape === 'unknown') {
          if (foundAnyAcc) break;
          continue;
        }
        if (polarity && shape !== polarity) {
          break;
        }
        polarity = shape;
        if (!foundAnyAcc) {
          keyStart = c.minX - 2;
          foundAnyAcc = true;
        }
        keyEnd = Math.max(keyEnd, c.maxX + 2);
        if (shape === 'flat') flatCount++;
        else sharpCount++;
      } else if (
        w > g * 1.48 &&
        w <= g * 3.1 &&
        h >= g * 1.0 &&
        h <= g * 2.95 &&
        !(c.minY <= geom.lines[0] + g * 0.5 && c.maxY >= geom.lines[4] - g * 0.5)
      ) {
        // Two touching accidentals at overlapping height: verify left/right halves instead of blind sharp fallback
        const midX = Math.round((c.minX + c.maxX) / 2);
        const leftHalf: KeyHeaderComp2D = {
          minX: c.minX,
          maxX: midX,
          minY: c.minY,
          maxY: c.maxY,
          area: countRegionInk(noStaff, width, height, c.minX, c.minY, midX, c.maxY).ink,
        };
        const rightHalf: KeyHeaderComp2D = {
          minX: midX + 1,
          maxX: c.maxX,
          minY: c.minY,
          maxY: c.maxY,
          area: countRegionInk(noStaff, width, height, midX + 1, c.minY, c.maxX, c.maxY).ink,
        };
        const ls = classifyKeyAccidentalShape(noStaff, width, height, leftHalf, g, lineThick);
        const rs = classifyKeyAccidentalShape(noStaff, width, height, rightHalf, g, lineThick);
        const matched: ('sharp' | 'flat')[] = [];
        if (ls !== 'unknown') matched.push(ls);
        if (rs !== 'unknown') matched.push(rs);
        if (matched.length === 0) {
          if (foundAnyAcc) break;
          continue;
        }
        if (polarity && matched.some((m) => m !== polarity)) break;
        const groupPol = matched[0];
        if (!matched.every((m) => m === groupPol)) break;
        polarity = groupPol;
        if (!foundAnyAcc) {
          keyStart = c.minX - 2;
          foundAnyAcc = true;
        }
        keyEnd = Math.max(keyEnd, c.maxX + 2);
        const addCount = Math.min(matched.length, 7 - (sharpCount + flatCount));
        if (groupPol === 'flat') flatCount += addCount;
        else sharpCount += addCount;
      } else if (foundAnyAcc) {
        break;
      }
    }

    let sysFifths = 0;
    if (sharpCount > 0 && flatCount === 0) sysFifths = Math.min(7, sharpCount);
    else if (flatCount > 0 && sharpCount === 0) sysFifths = -Math.min(7, flatCount);

    if (sysIdx === 0) {
      keyFifths = sysFifths;
    }

    const maxAllowedEndX = Math.max(keyStart + 6, header.keyEndLimitX);
    const oneAccSpan = Math.round(g * 1.4);
    const minSpan =
      sysFifths === 0
        ? Math.round(oneAccSpan / 2)
        : Math.round(Math.max(oneAccSpan, Math.abs(sysFifths) * g * 0.85 + g * 0.55));
    const desiredEndX =
      sysFifths === 0 ? keyStart + minSpan : Math.max(keyStart + minSpan, keyEnd);

    keyBoxes.push({
      systemId: sys.id,
      fifths: sysFifths,
      x: keyStart,
      endX: Math.min(maxAllowedEndX, desiredEndX),
      yTop: Math.round(geom.topY - g * 0.5),
      yBottom: Math.round(geom.bottomY + g * 0.5),
    });
  });

  return { keyFifths, keyBoxes };
}

export function detectGuidedLocalAccidentals(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  clefs: GuidedClefItem[],
  keyFifths: number,
  keyBoxes: GuidedKeySignatureBox[],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): GuidedNotehead[] {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );

  const withAccidentals: GuidedNotehead[] = noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    if (!sys) return nh;
    const g = getSystemGeometryAtX(sys, nh.x).lineGap;

    const accBox = countRegionInk(
      noStaff,
      width,
      height,
      nh.x - g * 1.65,
      nh.y - g * 0.9,
      nh.x - g * 0.72,
      nh.y + g * 0.9
    );
    const ratio = accBox.total > 0 ? accBox.ink / accBox.total : 0;
    let localAccidental: GuidedNotehead['localAccidental'] = 'none';
    if (ratio >= 0.17 && accBox.ink >= 9) {
      const upper = countRegionInk(noStaff, width, height, nh.x - g * 1.6, nh.y - g * 0.85, nh.x - g * 0.75, nh.y);
      const lower = countRegionInk(noStaff, width, height, nh.x - g * 1.6, nh.y, nh.x - g * 0.75, nh.y + g * 0.85);
      const uR = upper.total > 0 ? upper.ink / upper.total : 0;
      const lR = lower.total > 0 ? lower.ink / lower.total : 0;
      if (lR > uR * 1.5) localAccidental = 'flat';
      else if (ratio < 0.27) localAccidental = 'natural';
      else localAccidental = 'sharp';
    }
    return { ...nh, localAccidental };
  });

  return recomputeGuidedNoteheads(withAccidentals, systems, clefs, keyFifths, keyBoxes);
}

export function detectGuidedStep9Accidentals(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  clefs: GuidedClefItem[]
): {
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
  noteheads: GuidedNotehead[];
} {
  const { keyFifths, keyBoxes } = detectGuidedKeySignatures(session, systems, barlines, clefs);
  const resolved = detectGuidedLocalAccidentals(
    session,
    systems,
    barlines,
    noteheads,
    clefs,
    keyFifths,
    keyBoxes
  );
  return { keyFifths, keyBoxes, noteheads: resolved };
}

interface TrimmedInkBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ink: number;
}

function trimNonStaffInkBox(
  noStaff: Uint8Array,
  width: number,
  height: number,
  bx0: number,
  by0: number,
  bx1: number,
  by1: number
): TrimmedInkBox | null {
  const xs = Math.max(0, Math.floor(bx0));
  const xe = Math.min(width - 1, Math.ceil(bx1));
  const ys = Math.max(0, Math.floor(by0));
  const ye = Math.min(height - 1, Math.ceil(by1));
  if (xe < xs || ye < ys) return null;

  let x0 = xe + 1;
  let x1 = xs - 1;
  let y0 = ye + 1;
  let y1 = ys - 1;
  let ink = 0;

  for (let y = ys; y <= ye; y++) {
    const off = y * width;
    for (let x = xs; x <= xe; x++) {
      if (noStaff[off + x] === 1) {
        ink++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (ink < 6 || x1 < x0 || y1 < y0) return null;
  return { x0, y0, x1, y1, ink };
}

function classifyTimeSigDigit(
  noStaff: Uint8Array,
  width: number,
  height: number,
  box: TrimmedInkBox,
  role: 'numerator' | 'denominator'
): { digit: number; margin: number } {
  const W = Math.max(1, box.x1 - box.x0 + 1);
  const H = Math.max(1, box.y1 - box.y0 + 1);

  const density = (nx0: number, ny0: number, nx1: number, ny1: number): number => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    const sy = Math.max(box.y0, Math.min(box.y1, Math.floor(box.y0 + ny0 * (H - 1))));
    const ey = Math.max(sy, Math.min(box.y1, Math.ceil(box.y0 + ny1 * (H - 1))));
    let total = 0;
    let ink = 0;
    for (let y = sy; y <= ey; y++) {
      const off = y * width;
      for (let x = sx; x <= ex; x++) {
        total++;
        if (noStaff[off + x] === 1) ink++;
      }
    }
    return total > 0 ? ink / total : 0;
  };

  const maxRowInk = (ny0: number, ny1: number, nx0: number, nx1: number): number => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    const sy = Math.max(box.y0, Math.min(box.y1, Math.floor(box.y0 + ny0 * (H - 1))));
    const ey = Math.max(sy, Math.min(box.y1, Math.ceil(box.y0 + ny1 * (H - 1))));
    const span = Math.max(1, ex - sx + 1);
    let best = 0;
    for (let y = sy; y <= ey; y++) {
      const off = y * width;
      let ink = 0;
      for (let x = sx; x <= ex; x++) {
        if (noStaff[off + x] === 1) ink++;
      }
      const r = ink / span;
      if (r > best) best = r;
    }
    return best;
  };

  const maxColVertSpan = (nx0: number, nx1: number): number => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    let bestRun = 0;
    for (let x = sx; x <= ex; x++) {
      let run = 0;
      let gap = 0;
      for (let y = box.y0; y <= box.y1; y++) {
        if (noStaff[y * width + x] === 1) {
          run += 1 + gap;
          gap = 0;
          if (run > bestRun) bestRun = run;
        } else if (run > 0 && gap < 2) {
          gap++;
        } else {
          run = 0;
          gap = 0;
        }
      }
    }
    return bestRun / H;
  };

  const topLeft = density(0.0, 0.02, 0.38, 0.28);
  const midLeftWaist = density(0.0, 0.32, 0.34, 0.62);
  const midLeftCross = density(0.0, 0.48, 0.42, 0.76);
  const midLeftFull = density(0.0, 0.24, 0.38, 0.76);
  const botLeft = density(0.0, 0.78, 0.38, 0.98);
  const botFull = density(0.04, 0.80, 0.96, 0.98);
  const topRight = density(0.55, 0.05, 0.96, 0.40);
  const midRight = density(0.55, 0.48, 0.96, 0.76);
  const lowerMidRight = density(0.62, 0.56, 0.98, 0.82);
  const botRight = density(0.55, 0.62, 0.96, 0.96);
  const crossbarSpan = maxRowInk(0.50, 0.78, 0.04, 0.94);
  const rightStemSpan = maxColVertSpan(0.42, 0.88);

  const score4 =
    (botLeft < 0.14 ? 3.2 : botLeft < 0.22 ? 1.4 : -3.2) +
    (topLeft < 0.24 ? 2.0 : -1.0) +
    (crossbarSpan >= 0.62 ? 2.6 : crossbarSpan >= 0.48 ? 1.2 : -1.2) +
    (midLeftCross > botLeft * 1.7 + 0.06 ? 2.2 : 0) +
    (rightStemSpan >= 0.70 ? 2.0 : 0);

  const score2 =
    (botFull >= 0.42 && botLeft >= 0.28 ? 3.0 : -2.6) +
    (topLeft >= 0.15 && midRight < 0.24 ? 2.0 : 0) +
    (lowerMidRight < 0.20 ? 1.8 : lowerMidRight >= 0.30 ? -2.6 : 0) +
    (botLeft > botRight + 0.16 ? 1.4 : 0) +
    (crossbarSpan >= 0.68 && botLeft < 0.18 ? -2.0 : 0);

  if (role === 'denominator') {
    const topCenter = density(0.32, 0.15, 0.68, 0.36);
    const botCenter = density(0.32, 0.62, 0.68, 0.84);
    const score8 =
      (topLeft >= 0.20 && topRight >= 0.20 && botLeft >= 0.20 && botRight >= 0.20 ? 3.2 : -1.5) +
      (topCenter < 0.36 && botCenter < 0.36 ? 1.6 : 0) +
      (botLeft < 0.14 ? -3.0 : 0);

    const cands = [
      { digit: 4, score: score4 },
      { digit: 2, score: score2 },
      { digit: 8, score: score8 },
    ].sort((a, b) => b.score - a.score);
    return { digit: cands[0].digit, margin: cands[0].score - cands[1].score };
  }

  const score3 =
    (topLeft >= 0.14 && botLeft >= 0.14 ? 2.4 : 0) +
    (midLeftWaist < Math.min(topLeft, botLeft) * 0.82 ? 2.4 : -0.8) +
    (topRight >= 0.20 && botRight >= 0.20 ? 1.8 : 0) +
    (lowerMidRight >= 0.28 ? 2.2 : 0) +
    (botLeft >= 0.16 && crossbarSpan < 0.56 ? 1.4 : 0) +
    (botLeft < 0.12 && midLeftCross > 0.18 ? -3.2 : 0);

  const score6 =
    (midLeftFull >= 0.26 && botLeft >= 0.22 && botRight >= 0.22 && topRight < 0.28 ? 3.4 : -1.5) +
    (crossbarSpan >= 0.62 && botLeft < 0.16 ? -3.0 : 0);

  const cands = [
    { digit: 4, score: score4 },
    { digit: 3, score: score3 },
    { digit: 2, score: score2 },
    { digit: 6, score: score6 },
  ].sort((a, b) => b.score - a.score);
  return { digit: cands[0].digit, margin: cands[0].score - cands[1].score };
}

function computeSystemBeatSumEstimate(
  sys: GuidedStaffSystem,
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  rests: GuidedRest[]
): { beats: number; beatType: number } | null {
  const g = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysNotes = noteheads.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysRests = rests.filter((r) => r.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sums: number[] = [];
  let prevX = sys.leftX;
  for (const bar of sysBars) {
    if (bar.x - prevX < g * 2) {
      prevX = bar.x;
      continue;
    }
    const inBarNotes = sysNotes.filter((n) => n.x >= prevX && n.x <= bar.x);
    const inBarRests = sysRests.filter((r) => r.x >= prevX && r.x <= bar.x);
    if (inBarNotes.length > 0 || inBarRests.length > 0) {
      const sum =
        inBarNotes.reduce((acc, n) => acc + n.durationBeats, 0) +
        inBarRests.reduce((acc, r) => acc + r.durationBeats, 0);
      sums.push(sum);
    }
    prevX = bar.x;
  }
  if (sums.length < 2) return null;
  const sorted = [...sums].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (Math.abs(median - 3) <= 0.25) return { beats: 3, beatType: 4 };
  if (Math.abs(median - 2) <= 0.25) return { beats: 2, beatType: 4 };
  if (Math.abs(median - 4) <= 0.25) return { beats: 4, beatType: 4 };
  if (Math.abs(median - 1.5) <= 0.2) return { beats: 3, beatType: 8 };
  return null;
}

export function detectGuidedStep10TimeSignature(
  session: CachedSession,
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  rests: GuidedRest[],
  keyBoxes: GuidedKeySignatureBox[],
  clefs: GuidedClefItem[] = []
): {
  timeSignature: GuidedTimeSignature;
  timeSignatures: GuidedTimeSignature[];
} {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);

  if (systems.length === 0) {
    const fallback: GuidedTimeSignature = {
      beats: 4,
      beatType: 4,
      x: 60,
      yTop: 40,
      yBottom: 100,
      detectedBy: 'rhythm-fallback',
    };
    return { timeSignature: fallback, timeSignatures: [] };
  }

  const orderedSystems = [...systems].sort((a, b) => {
    const aa = a.accoladeIndex ?? 0;
    const ab = b.accoladeIndex ?? 0;
    if (aa !== ab) return aa - ab;
    const ta = a.trackIndex ?? 0;
    const tb = b.trackIndex ?? 0;
    if (ta !== tb) return ta - tb;
    return a.leftTopY - b.leftTopY;
  });

  const detectedBySysId = new Map<string, GuidedTimeSignature>();
  let activeMeter = { beats: 4, beatType: 4 };

  orderedSystems.forEach((sys, orderedIdx) => {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const sysClef = clefs.find((c) => c.systemId === sys.id);
    const sysKeyBox = keyBoxes.find((k) => k.systemId === sys.id);

    // SSOT header segmentation: never let an overgrown keyBox hide the true time-signature stack
    const header = segmentGuidedSystemHeader(noStaff, width, height, sys, barlines, sysClef);
    const headerCandidate = header.timeSigCandidate;
    const firstBar = header.firstBarX;
    const keyEnd =
      sysKeyBox && (sysKeyBox.fifths ?? 0) !== 0
        ? Math.min(sysKeyBox.endX - 1, header.keyEndLimitX)
        : header.clefEndX;

    const beatSumBest = computeSystemBeatSumEstimate(sys, barlines, noteheads, rests);
    if (headerCandidate) {
      let resolvedTs = headerCandidate.ts;
      if (beatSumBest && headerCandidate.margin < 1.0 && beatSumBest.beats !== resolvedTs.beats) {
        resolvedTs = {
          ...resolvedTs,
          beats: beatSumBest.beats,
          beatType: beatSumBest.beatType,
        };
      }
      activeMeter = { beats: resolvedTs.beats, beatType: resolvedTs.beatType };
      detectedBySysId.set(sys.id, resolvedTs);
      return;
    }

    const fallbackX = Math.min(firstBar - 6, Math.round(keyEnd + g * 1.4));
    if (orderedIdx === 0) {
      const firstMeter = beatSumBest ?? { beats: 4, beatType: 4 };
      activeMeter = firstMeter;
      detectedBySysId.set(sys.id, {
        systemId: sys.id,
        beats: firstMeter.beats,
        beatType: firstMeter.beatType,
        x: Math.max(Math.round(sys.leftX + g * 1.5), fallbackX),
        yTop: Math.round(geom.topY),
        yBottom: Math.round(geom.bottomY),
        detectedBy: 'rhythm-fallback',
      });
      return;
    }

    // No explicit time signature printed on this subsequent system -> inherit active meter
    const inheritedMeter = beatSumBest ?? activeMeter;
    activeMeter = inheritedMeter;
    detectedBySysId.set(sys.id, {
      systemId: sys.id,
      beats: inheritedMeter.beats,
      beatType: inheritedMeter.beatType,
      x: Math.max(Math.round(sys.leftX + g * 1.5), fallbackX),
      yTop: Math.round(geom.topY),
      yBottom: Math.round(geom.bottomY),
      detectedBy: 'inherited',
    });
  });

  const timeSignatures = systems
    .map((sys) => detectedBySysId.get(sys.id))
    .filter((ts): ts is GuidedTimeSignature => Boolean(ts));

  const primary =
    timeSignatures.find((ts) => ts.detectedBy === 'header-cv') ??
    timeSignatures[0] ?? {
      beats: 4,
      beatType: 4,
      x: 60,
      yTop: 40,
      yBottom: 100,
      detectedBy: 'rhythm-fallback' as const,
    };

  return {
    timeSignature: { ...primary },
    timeSignatures,
  };
}

export function initGuidedOmrSession(
  buffer: Buffer,
  mimeType: string,
  filename: string,
  options?: { skipPreviewDataUrl?: boolean }
): GuidedOmrSessionState {
  const decoded = decodeImageBuffer(buffer, mimeType);
  const img = normalizeResolution(decoded);
  const { bin: rawBin, otsuThreshold, usedAdaptive } = toGrayscaleAndAdaptiveBin(img);
  const { bin, rgba, angleDeg } = estimateAndCorrectSkewWithRgba(
    rawBin,
    img.rgba,
    img.width,
    img.height
  );

  const normalizedPngDataUrl = options?.skipPreviewDataUrl
    ? ''
    : encodeRgbaToPngDataUrl(rgba, img.width, img.height);
  const systems = detectInitialStaffSystems(bin, img.width, img.height);
  const sessionId = crypto.randomUUID();

  const preprocessingInfo = `${img.width}×${img.height} px · ${
    usedAdaptive ? 'Sauvola-Lokaladaptiv' : `Otsu ${otsuThreshold}/255`
  }${angleDeg !== 0 ? ` · Entzerrt ${angleDeg.toFixed(2)}°` : ''}`;

  saveSession({
    sessionId,
    filename,
    width: img.width,
    height: img.height,
    bin,
    normalizedPngDataUrl,
    preprocessingInfo,
  });

  return {
    sessionId,
    filename,
    imageWidth: img.width,
    imageHeight: img.height,
    normalizedPngDataUrl,
    preprocessingInfo,
    systems,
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
}

export function getOrCreateGuidedCachedSession(params: {
  sessionId?: string;
  fileBase64?: string;
  mimeType?: string;
  filename?: string;
}): CachedSession {
  const existing = params.sessionId ? SESSION_CACHE.get(params.sessionId) : undefined;
  if (existing) return existing;
  if (!params.fileBase64 || !params.mimeType) {
    throw new Error('Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.');
  }
  const cleanBase64 = params.fileBase64.includes(',')
    ? params.fileBase64.split(',')[1]
    : params.fileBase64;
  const decodedBuf = Buffer.from(cleanBase64, 'base64');
  if (decodedBuf.length === 0 || decodedBuf.length > MAX_IMAGE_BUFFER_BYTES) {
    throw new Error('Bilddatei ist leer oder überschreitet das Limit von 25 MB.');
  }
  const init = initGuidedOmrSession(
    decodedBuf,
    params.mimeType,
    params.filename || 'Notenblatt'
  );
  return SESSION_CACHE.get(init.sessionId)!;
}

export function runGuidedStepDetection(params: {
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
}): Partial<GuidedOmrSessionState> & { sessionId: string } {
  const cached = getOrCreateGuidedCachedSession(params);

  switch (params.targetStep) {
    case 1:
      return {
        sessionId: cached.sessionId,
        systems: detectInitialStaffSystems(cached.bin, cached.width, cached.height),
      };
    case 2:
      return {
        sessionId: cached.sessionId,
        barlines: detectGuidedStep2Barlines(cached, params.systems),
      };
    case 3: {
      // Clefs directly after Barlines (UI Step 4)
      const clefs = detectGuidedStep8Clefs(cached, params.systems, params.barlines);
      return {
        sessionId: cached.sessionId,
        clefs,
        ...(params.noteheads.length > 0
          ? {
              noteheads: recomputeGuidedNoteheads(
                params.noteheads,
                params.systems,
                clefs,
                params.keyFifths,
                params.keyBoxes
              ),
            }
          : {}),
      };
    }
    case 4: {
      // Key signatures directly after Clefs (UI Step 5)
      const keyRes = detectGuidedKeySignatures(
        cached,
        params.systems,
        params.barlines,
        params.clefs
      );
      return {
        sessionId: cached.sessionId,
        keyFifths: keyRes.keyFifths,
        keyBoxes: keyRes.keyBoxes,
        ...(params.noteheads.length > 0
          ? {
              noteheads: recomputeGuidedNoteheads(
                params.noteheads,
                params.systems,
                params.clefs,
                keyRes.keyFifths,
                keyRes.keyBoxes
              ),
            }
          : {}),
      };
    }
    case 5: {
      // Time signature directly after Key Signatures (UI Step 6)
      const tsRes = detectGuidedStep10TimeSignature(
        cached,
        params.systems,
        params.barlines,
        params.noteheads,
        params.rests ?? [],
        params.keyBoxes,
        params.clefs
      );
      return {
        sessionId: cached.sessionId,
        timeSignature: tsRes.timeSignature,
        timeSignatures: tsRes.timeSignatures,
      };
    }
    case 6: {
      // Noteheads (UI Step 7): masks out confirmed Clefs, KeyBoxes, and TimeSignature(s)
      const res = detectGuidedStep3NoteheadsWithLedgerLines(
        cached,
        params.systems,
        params.barlines,
        params.clefs,
        params.keyFifths,
        params.keyBoxes,
        params.timeSignature,
        params.timeSignatures,
        params.ledgerLines,
        params.beamSpans
      );
      return {
        sessionId: cached.sessionId,
        noteheads: res.noteheads,
        ledgerLines: res.ledgerLines,
        beamSpans: res.beamSpans,
      };
    }
    case 7: {
      // Fills, Stems & Beams (UI Step 8): masks confirmed header boxes and preserves curated beamSpans
      const res = detectGuidedStep4Stems(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.clefs,
        params.keyBoxes,
        params.timeSignature,
        params.timeSignatures,
        params.beamSpans
      );
      return {
        sessionId: cached.sessionId,
        noteheads: res.noteheads,
        beams: res.beams,
        beamSpans: res.beamSpans,
      };
    }
    case 8: {
      // Notehead Augmentation Dots (UI Step 9) BEFORE Rests
      const dotRes = detectGuidedStep5Dots(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.beams ?? [],
        []
      );
      return {
        sessionId: cached.sessionId,
        noteheads: dotRes.noteheads,
      };
    }
    case 9: {
      // Rests + Rest Augmentation Dots (UI Step 10): masks headers + dotted noteheads
      const detectedRests = detectGuidedStep6Rests(
        cached,
        params.systems,
        params.barlines,
        params.noteheads,
        params.clefs,
        params.keyBoxes,
        params.timeSignature,
        params.timeSignatures
      );
      const restDotRes = detectGuidedStep5Dots(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.beams ?? [],
        detectedRests
      );
      return {
        sessionId: cached.sessionId,
        rests: restDotRes.rests,
      };
    }
    case 10:
      // Ties & Slurs (UI Step 11)
      return {
        sessionId: cached.sessionId,
        arcs: detectGuidedStep7Arcs(
          cached,
          params.systems,
          params.barlines,
          params.noteheads,
          params.beams ?? [],
          params.beamSpans
        ),
      };
    case 11:
      // Local Accidentals on individual notes ONLY (UI Step 12), preserving confirmed keyBoxes
      return {
        sessionId: cached.sessionId,
        noteheads: detectGuidedLocalAccidentals(
          cached,
          params.systems,
          params.barlines,
          params.noteheads,
          params.clefs,
          params.keyFifths,
          params.keyBoxes,
          params.timeSignature,
          params.timeSignatures
        ),
      };
    case 12:
      return {
        sessionId: cached.sessionId,
      };
  }
}
