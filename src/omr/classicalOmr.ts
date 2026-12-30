import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import type { ClefType, NoteType, OmrMeasure, OmrNote, OmrScoreResult, Pitch } from '../types/omr.ts';
import {
  buildMusicXml,
  deriveDefaultTitleFromFilename,
  noteTypeToBeats,
} from '../utils/musicXmlBuilder.ts';

interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

interface StaffSystem {
  lines: [number, number, number, number, number];
  lineGap: number;
  lineThickness: number;
  leftX: number;
  rightX: number;
}

interface NoteheadCandidate {
  cx: number;
  cy: number;
  kind: 'filled' | 'hollow';
  score: number;
}

interface ComponentBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
}

const STEPS: Pitch['step'][] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARP_ORDER: Pitch['step'][] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Pitch['step'][] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

function staffPosToPitch(
  pos: number,
  clef: ClefType,
  keyFifths: number,
  explicitAlter?: number
): Pitch {
  const baseDiatonic = clef === 'bass' ? 18 : 30;
  const diatonic = baseDiatonic + pos;
  const octave = Math.floor(diatonic / 7);
  const stepIdx = ((diatonic % 7) + 7) % 7;
  const step = STEPS[stepIdx];

  let alter = 0;
  if (explicitAlter !== undefined) {
    alter = explicitAlter;
  } else if (keyFifths > 0 && SHARP_ORDER.slice(0, keyFifths).includes(step)) {
    alter = 1;
  } else if (keyFifths < 0 && FLAT_ORDER.slice(0, Math.abs(keyFifths)).includes(step)) {
    alter = -1;
  }

  return { step, alter, octave };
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

/**
 * Downscale excessively large images (> 1800px wide) to keep classical CV fast & consistent,
 * while keeping lineGap sharp (>= 10px).
 */
function normalizeResolution(img: DecodedImage): DecodedImage {
  const maxWidth = 1750;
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

/**
 * Converts RGBA to grayscale + hybrid Otsu & Sauvola local adaptive thresholding
 * (handles camera shadows, uneven paper lighting, and low-contrast scans).
 */
function toGrayscaleAndAdaptiveBin(img: DecodedImage): {
  gray: Uint8Array;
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

  // Otsu global threshold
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

  // Build integral image & squared integral image for O(1) Sauvola local mean & std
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

  // Check brightness variance across 4 quadrants to decide if lighting is uneven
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
    return { gray, bin, otsuThreshold, usedAdaptive };
  }

  // Sauvola local thresholding (window radius = ~24px)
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
      // Skip empty uniform paper areas (std < 6) so paper noise never turns black
      if (std < 6 && gray[y * width + x] > otsuThreshold - 20) {
        bin[y * width + x] = 0;
      } else {
        const localThresh = mean * (1 + k * (std / R - 1));
        bin[y * width + x] = gray[y * width + x] < localThresh ? 1 : 0;
      }
    }
  }

  return { gray, bin, otsuThreshold, usedAdaptive };
}

/**
 * Estimates page skew angle (-4.0° .. +4.0°) via horizontal projection sharpness
 * on a 2x downsampled binary image and rotates the binary image if |angle| >= 0.3°.
 */
function estimateAndCorrectSkew(
  bin: Uint8Array,
  width: number,
  height: number
): { bin: Uint8Array; angleDeg: number } {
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

    // Sum of squares of row counts peaks sharply when staff lines are perfectly horizontal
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
    return { bin, angleDeg: 0 };
  }

  const rotated = new Uint8Array(width * height);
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
        rotated[dstOff + x] = bin[sy * width + sx];
      }
    }
  }

  return { bin: rotated, angleDeg: -bestAngle };
}

function detectStaffSystems(bin: Uint8Array, width: number, height: number): StaffSystem[] {
  const rowCounts = new Int32Array(height);
  for (let y = 0; y < height; y++) {
    let count = 0;
    const offset = y * width;
    for (let x = 0; x < width; x++) {
      count += bin[offset + x];
    }
    rowCounts[y] = count;
  }

  const maxRowCount = Math.max(...rowCounts, 1);
  const lineMinPixels = Math.max(width * 0.25, maxRowCount * 0.45);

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

  const systems: StaffSystem[] = [];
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

      let leftX = width - 1;
      let rightX = 0;
      for (let x = 0; x < width; x++) {
        let hits = 0;
        for (const ly of c) {
          for (let dy = -1; dy <= 1; dy++) {
            const yy = ly + dy;
            if (yy >= 0 && yy < height && bin[yy * width + x] === 1) {
              hits++;
              break;
            }
          }
        }
        if (hits >= 3) {
          if (x < leftX) leftX = x;
          if (x > rightX) rightX = x;
        }
      }

      if (rightX - leftX > width * 0.22) {
        systems.push({
          lines: [c[0], c[1], c[2], c[3], c[4]],
          lineGap: avgGap,
          lineThickness: Math.max(1, avgThick),
          leftX,
          rightX,
        });
      }
      i += 5;
    } else {
      i += 1;
    }
  }

  return systems;
}

function removeStaffLines(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: StaffSystem[]
): Uint8Array {
  const cleaned = new Uint8Array(bin);

  for (const sys of systems) {
    const maxRun = Math.max(2, Math.ceil(sys.lineThickness * 2.15));
    for (const ly of sys.lines) {
      for (let x = sys.leftX; x <= sys.rightX; x++) {
        // Track slight local drift (±1px) around ly
        let localY = ly;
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

function detectBarlines(
  bin: Uint8Array,
  width: number,
  sys: StaffSystem,
  minBarX?: number
): number[] {
  const yTop = sys.lines[0];
  const yBot = sys.lines[4];
  const staffHeight = Math.max(1, yBot - yTop);
  const candidates: number[] = [];
  const startScanX = minBarX !== undefined ? Math.max(sys.leftX, Math.round(minBarX)) : sys.leftX;

  for (let x = startScanX; x <= sys.rightX; x++) {
    let ink = 0;
    let longestRun = 0;
    let currentRun = 0;
    let gap = 0;
    for (let y = yTop; y <= yBot; y++) {
      // Check 3px horizontal window to tolerate 0.3° residual tilt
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
        if (gap <= 1) {
          currentRun++;
        } else {
          currentRun = 0;
        }
      }
    }
    if (ink / staffHeight >= 0.86 && longestRun >= staffHeight * 0.85) {
      candidates.push(x);
    }
  }

  const barlines: number[] = [];
  let idx = 0;
  while (idx < candidates.length) {
    const startX = candidates[idx];
    let endX = startX;
    while (idx + 1 < candidates.length && candidates[idx + 1] <= endX + 2) {
      idx++;
      endX = candidates[idx];
    }
    if (endX - startX + 1 <= Math.max(6, sys.lineGap * 0.55)) {
      barlines.push(Math.round((startX + endX) / 2));
    }
    idx++;
  }

  const merged: number[] = [];
  for (const bx of barlines) {
    if (merged.length === 0 || bx - merged[merged.length - 1] >= sys.lineGap * 2.5) {
      merged.push(bx);
    }
  }
  return merged;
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

/**
 * Extracts vertical ink slices (horizontal projection along staff region) to segment
 * header symbols: Clef -> Key Signature -> Time Signature -> First Note/Rest.
 */
function findHeaderClusters(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: StaffSystem,
  maxSearchX: number
): ComponentBox[] {
  const y0 = Math.max(0, Math.floor(sys.lines[0] - sys.lineGap * 1.5));
  const y1 = Math.min(height - 1, Math.ceil(sys.lines[4] + sys.lineGap * 1.5));
  const xStart = Math.min(width - 1, sys.leftX + 3);
  const xEnd = Math.min(maxSearchX, Math.round(sys.leftX + sys.lineGap * 16));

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

function analyzeStaffHeader(
  noStaff: Uint8Array,
  width: number,
  height: number,
  sys: StaffSystem,
  firstBarX: number,
  isFirstSystem: boolean,
  clefHint: 'auto' | ClefType
): {
  clef: ClefType;
  keyFifths: number;
  timeBeats: number;
  timeBeatType: number;
  contentStartX: number;
} {
  const clusters = findHeaderClusters(noStaff, width, height, sys, firstBarX);

  let clef: ClefType = clefHint === 'bass' ? 'bass' : 'treble';
  let keyFifths = 0;
  let timeBeats = 4;
  const timeBeatType = 4;
  let headerEndX = Math.round(sys.leftX + sys.lineGap * 4.2);

  if (clusters.length === 0) {
    return { clef, keyFifths, timeBeats, timeBeatType, contentStartX: headerEndX };
  }

  // Cluster 0 is the Clef if it starts near leftX
  const clefBox = clusters[0];
  if (clefBox.minX > sys.leftX + sys.lineGap * 4.2) {
    // No clef/header present at left margin; start content directly at leftX + small margin
    return {
      clef: clefHint === 'bass' ? 'bass' : 'treble',
      keyFifths: 0,
      timeBeats: 4,
      timeBeatType: 4,
      contentStartX: sys.leftX + 4,
    };
  }

  headerEndX = clefBox.maxX + 2;
  if (clefHint === 'auto') {
    // Bass clef occupies upper staff [y0 .. y3] and does NOT extend below bottom line y4;
    // Treble clef extends above y0 and/or reaches down to/below y4.
    const sitsUpperOnly =
      clefBox.minY >= sys.lines[0] - sys.lineGap * 0.3 &&
      clefBox.maxY <= sys.lines[3] + sys.lineGap * 0.45;
    clef = sitsUpperOnly ? 'bass' : 'treble';
  }

  // Identify Key Signature accidentals & Time Signature digits after Clef
  const remaining = clusters.slice(1);
  let timeClusterIdx = -1;

  if (isFirstSystem) {
    // Look for Time Signature cluster: sits vertically centered in staff [y0-2 .. y4+2], width ~1.1-2.5*lineGap,
    // AND usually has a clear horizontal gap between upper digit (y0..y2) and lower digit (y2..y4)
    for (let i = 0; i < Math.min(remaining.length, 8); i++) {
      const c = remaining[i];
      const w = c.maxX - c.minX;
      const h = c.maxY - c.minY;
      const midBand = countRegionInk(
        noStaff,
        width,
        height,
        c.minX,
        sys.lines[2] - 2,
        c.maxX,
        sys.lines[2] + 2
      );
      const topBand = countRegionInk(noStaff, width, height, c.minX, sys.lines[0], c.maxX, sys.lines[2] - 2);
      const botBand = countRegionInk(noStaff, width, height, c.minX, sys.lines[2] + 2, c.maxX, sys.lines[4]);
      const midRatio = midBand.total > 0 ? midBand.ink / midBand.total : 1;
      const topRatio = topBand.total > 0 ? topBand.ink / topBand.total : 0;
      const botRatio = botBand.total > 0 ? botBand.ink / botBand.total : 0;

      if (
        h >= sys.lineGap * 2.8 &&
        h <= sys.lineGap * 4.6 &&
        w >= sys.lineGap * 0.65 &&
        w <= sys.lineGap * 2.6 &&
        topRatio > 0.14 &&
        botRatio > 0.14 &&
        midRatio < Math.min(topRatio, botRatio) * 0.65
      ) {
        timeClusterIdx = i;
        headerEndX = c.maxX + Math.round(sys.lineGap * 0.45);

        // Distinguish 3/4 vs 4/4 vs 2/4 by top digit horizontal symmetry & left/right ink distribution
        const leftHalf = countRegionInk(
          noStaff,
          width,
          height,
          c.minX,
          sys.lines[0],
          (c.minX + c.maxX) / 2,
          sys.lines[2] - 1
        );
        const rightHalf = countRegionInk(
          noStaff,
          width,
          height,
          (c.minX + c.maxX) / 2,
          sys.lines[0],
          c.maxX,
          sys.lines[2] - 1
        );
        const lRatio = leftHalf.total > 0 ? leftHalf.ink / leftHalf.total : 0;
        const rRatio = rightHalf.total > 0 ? rightHalf.ink / rightHalf.total : 0;

        // "3" has substantially heavier ink on the right curve than the left side
        if (rRatio > lRatio * 1.32) {
          timeBeats = 3;
        } else {
          timeBeats = 4;
        }
        break;
      }
    }
  }

  // Count Key Signature accidentals between Clef and Time Signature (or first larger note cluster)
  const keySearchEndIdx = timeClusterIdx >= 0 ? timeClusterIdx : Math.min(remaining.length, 4);
  let sharpCount = 0;
  let flatCount = 0;
  for (let i = 0; i < keySearchEndIdx; i++) {
    const c = remaining[i];
    const w = c.maxX - c.minX;
    const h = c.maxY - c.minY;
    // Key sig accidental is compact (width ~0.5..1.3*lineGap, height ~1.2..2.7*lineGap) and precedes the first note
    if (
      w >= sys.lineGap * 0.35 &&
      w <= sys.lineGap * 1.4 &&
      h >= sys.lineGap * 1.0 &&
      h <= sys.lineGap * 2.9 &&
      c.minX < sys.leftX + sys.lineGap * 8.5
    ) {
      if (timeClusterIdx < 0) {
        // On system 2+, ensure it isn't actually the first note (notes are taller with stems >= 2.8*lineGap)
        if (h > sys.lineGap * 2.7) break;
      }
      // Sharp has ink on both upper and lower halves symmetrically; flat has heavier bottom loop
      const upper = countRegionInk(noStaff, width, height, c.minX, c.minY, c.maxX, (c.minY + c.maxY) / 2);
      const lower = countRegionInk(noStaff, width, height, c.minX, (c.minY + c.maxY) / 2, c.maxX, c.maxY);
      const uR = upper.total > 0 ? upper.ink / upper.total : 0;
      const lR = lower.total > 0 ? lower.ink / lower.total : 0;
      if (lR > uR * 1.45) flatCount++;
      else sharpCount++;
      headerEndX = Math.max(headerEndX, c.maxX + Math.round(sys.lineGap * 0.35));
    } else {
      break;
    }
  }

  if (sharpCount > 0 && flatCount === 0) keyFifths = Math.min(7, sharpCount);
  else if (flatCount > 0 && sharpCount === 0) keyFifths = -Math.min(7, flatCount);

  return {
    clef,
    keyFifths,
    timeBeats,
    timeBeatType,
    contentStartX: Math.min(firstBarX, headerEndX),
  };
}

function detectNoteheadsInMeasure(
  noStaff: Uint8Array,
  origBin: Uint8Array,
  width: number,
  height: number,
  sys: StaffSystem,
  mStartX: number,
  mEndX: number
): NoteheadCandidate[] {
  const rx = Math.max(3.2, sys.lineGap * 0.52);
  const ry = Math.max(2.5, sys.lineGap * 0.39);
  const ySearchTop = Math.max(Math.ceil(ry) + 2, Math.floor(sys.lines[0] - sys.lineGap * 2.4));
  const ySearchBot = Math.min(
    height - Math.ceil(ry) - 2,
    Math.ceil(sys.lines[4] + sys.lineGap * 2.4)
  );
  const xStart = Math.max(Math.ceil(rx) + 2, Math.floor(mStartX + 3));
  const xEnd = Math.min(width - Math.ceil(rx) - 2, Math.ceil(mEndX - 4));

  const rawCandidates: NoteheadCandidate[] = [];
  const step = sys.lineGap >= 18 ? 2 : 1;

  for (let cy = ySearchTop; cy <= ySearchBot; cy += step) {
    for (let cx = xStart; cx <= xEnd; cx += step) {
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

      const horizMid = countRegionInk(
        noStaff,
        width,
        height,
        cx - rx * 0.85,
        cy - 1,
        cx + rx * 0.85,
        cy + 1
      );
      const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;

      if (innerRatio >= 0.68 && fullRatio >= 0.6 && horizFill >= 0.48) {
        const above = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.4,
          cy - ry * 1.9,
          cx + rx * 0.4,
          cy - ry * 1.15
        );
        const below = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.4,
          cy + ry * 1.15,
          cx + rx * 0.4,
          cy + ry * 1.9
        );
        const aboveRatio = above.total > 0 ? above.ink / above.total : 1;
        const belowRatio = below.total > 0 ? below.ink / below.total : 1;

        if (aboveRatio < 0.78 || belowRatio < 0.78) {
          rawCandidates.push({
            cx,
            cy,
            kind: 'filled',
            score: fullRatio * 100 + innerRatio * 40,
          });
        }
      } else if (innerRatio <= 0.36 && ringRatio >= 0.36 && fullRatio >= 0.28) {
        const topArcOrig = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.5,
          cy - ry * 1.15,
          cx + rx * 0.5,
          cy - ry * 0.4
        );
        const botArcOrig = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.5,
          cy + ry * 0.4,
          cx + rx * 0.5,
          cy + ry * 1.15
        );
        const topArcClean = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.65,
          cy - ry * 1.05,
          cx + rx * 0.65,
          cy - ry * 0.3
        );
        const botArcClean = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.65,
          cy + ry * 0.3,
          cx + rx * 0.65,
          cy + ry * 1.05
        );
        const leftArc = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 1.1,
          cy - ry * 0.5,
          cx - rx * 0.4,
          cy + ry * 0.5
        );
        const rightArc = countRegionInk(
          noStaff,
          width,
          height,
          cx + rx * 0.4,
          cy - ry * 0.5,
          cx + rx * 1.1,
          cy + ry * 0.5
        );
        const topR = topArcOrig.total > 0 ? topArcOrig.ink / topArcOrig.total : 0;
        const botR = botArcOrig.total > 0 ? botArcOrig.ink / botArcOrig.total : 0;
        const topCleanR = topArcClean.total > 0 ? topArcClean.ink / topArcClean.total : 0;
        const botCleanR = botArcClean.total > 0 ? botArcClean.ink / botArcClean.total : 0;
        const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
        const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;

        // Ensure it is not an accidental empty space bounded by stems/beams
        const leftOutside = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 1.65,
          cy - ry * 0.4,
          cx - rx * 1.15,
          cy + ry * 0.4
        );
        const rightOutside = countRegionInk(
          noStaff,
          width,
          height,
          cx + rx * 1.15,
          cy - ry * 0.4,
          cx + rx * 1.65,
          cy + ry * 0.4
        );
        const lOutR = leftOutside.total > 0 ? leftOutside.ink / leftOutside.total : 0;
        const rOutR = rightOutside.total > 0 ? rightOutside.ink / rightOutside.total : 0;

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
          rawCandidates.push({
            cx,
            cy,
            kind: 'hollow',
            score: ringRatio * 100 + (1 - innerRatio) * 30,
          });
        }
      }
    }
  }

  rawCandidates.sort((a, b) => b.score - a.score);
  const kept: NoteheadCandidate[] = [];
  for (const cand of rawCandidates) {
    const overlaps = kept.some(
      (k) =>
        Math.abs(k.cx - cand.cx) < sys.lineGap * 0.92 &&
        Math.abs(k.cy - cand.cy) < sys.lineGap * 0.78
    );
    if (!overlaps) {
      kept.push(cand);
    }
  }

  kept.sort((a, b) => a.cx - b.cx);
  return kept;
}

function hasVerticalStem(
  noStaff: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  lineGap: number
): { hasStem: boolean; direction: 'up' | 'down' | null; tipY: number; stemX: number } {
  const cyInt = Math.round(cy);
  if (width <= 0 || height <= 0 || cyInt < 0 || cyInt >= height) {
    return { hasStem: false, direction: null, tipY: cyInt, stemX: Math.round(cx) };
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
  ): { len: number; inkCount: number; tipX: number } => {
    const xMinBound = Math.max(0, bandStart - 1);
    const xMaxBound = Math.min(width - 1, bandEnd + 1);
    let bestLen = 0;
    let bestInk = 0;
    let bestTipX = bandStart;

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
          }
        }
      }
    }

    return { len: bestLen, inkCount: bestInk, tipX: bestLen > 0 ? bestTipX : bandStart };
  };

  const rightXStart = Math.round(cx + lineGap * 0.26);
  const rightXEnd = Math.round(cx + lineGap * 0.78);
  const upTrace = traceStemSide(rightXStart, rightXEnd, -1);

  const leftXStart = Math.round(cx - lineGap * 0.78);
  const leftXEnd = Math.round(cx - lineGap * 0.26);
  const downTrace = traceStemSide(leftXStart, leftXEnd, 1);

  if (upTrace.len >= minStemLen && upTrace.len >= downTrace.len) {
    return {
      hasStem: true,
      direction: 'up',
      tipY: Math.max(0, cyInt - upTrace.len),
      stemX: upTrace.tipX,
    };
  }
  if (downTrace.len >= minStemLen) {
    return {
      hasStem: true,
      direction: 'down',
      tipY: Math.min(height - 1, cyInt + downTrace.len),
      stemX: downTrace.tipX,
    };
  }
  return { hasStem: false, direction: null, tipY: cyInt, stemX: Math.round(cx) };
}

/**
 * Checks BOTH left and right sides of the stem tip for flags or horizontal/slanted beams,
 * and counts beam layers to distinguish eighth (1 beam) vs 16th (2 beams).
 */
function detectBeamOrFlagLevel(
  noStaff: Uint8Array,
  width: number,
  height: number,
  stemX: number,
  tipY: number,
  direction: 'up' | 'down' | null,
  lineGap: number
): { level: 0 | 1 | 2; score: number } {
  if (!direction || width <= 0 || height <= 0) return { level: 0, score: 0 };
  const tipYInt = Math.round(tipY);
  const stemXInt = Math.round(stemX);

  const shaftY0 = Math.max(
    0,
    direction === 'up'
      ? tipYInt + Math.max(3, Math.round(lineGap * 0.35))
      : tipYInt - Math.max(6, Math.round(lineGap * 1.15))
  );
  const shaftY1 = Math.min(
    height - 1,
    direction === 'up'
      ? tipYInt + Math.max(6, Math.round(lineGap * 1.15))
      : tipYInt - Math.max(3, Math.round(lineGap * 0.35))
  );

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
  const y0 = Math.max(0, direction === 'up' ? tipYInt - outerPad : tipYInt - Math.round(lineGap * 1.65));
  const y1 = Math.min(
    height - 1,
    direction === 'up' ? tipYInt + Math.round(lineGap * 1.65) : tipYInt + outerPad
  );
  if (y1 - y0 < 4) return { level: 0, score: 0 };

  const tipBandY0 =
    direction === 'up' ? y0 : Math.max(y0, tipYInt - Math.round(lineGap * 0.95));
  const tipBandY1 =
    direction === 'up' ? Math.min(y1, tipYInt + Math.round(lineGap * 0.95)) : y1;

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

  const score = Math.max(rightRatio, leftTipRatio);
  if (!rightHit && !leftHit) return { level: 0, score };

  const dirSign = rightHit && (!leftHit || rightRatio >= leftTipRatio) ? 1 : -1;
  const baseEdge = dirSign === 1 ? stemRightEdge : stemLeftEdge;
  const checkX = baseEdge + dirSign * Math.round(lineGap * 0.45);
  if (checkX >= 0 && checkX < width) {
    let transitions = 0;
    let inInk = false;
    for (let y = y0; y <= y1; y++) {
      const val = noStaff[y * width + checkX] === 1;
      if (val && !inInk) {
        transitions++;
        inInk = true;
      } else if (!val) {
        inInk = false;
      }
    }
    if (transitions >= 2 && score >= 0.22) return { level: 2, score };
  }

  return { level: 1, score };
}

function hasAugmentationDot(
  noStaff: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  lineGap: number,
  stemDirection: 'up' | 'down' | null
): boolean {
  // Augmentation dot sits right of the notehead AND right of any upward stem (stemX ≈ cx + 0.55*lineGap)
  const xStart = Math.round(cx + (stemDirection === 'up' ? lineGap * 0.88 : lineGap * 0.68));
  const xEnd = Math.round(cx + lineGap * 1.45);
  const yStart = Math.round(cy - lineGap * 0.42);
  const yEnd = Math.round(cy + lineGap * 0.35);

  const region = countRegionInk(noStaff, width, height, xStart, yStart, xEnd, yEnd);
  if (region.total === 0 || region.ink < 4) return false;
  const ratio = region.ink / region.total;
  if (ratio < 0.05 || ratio > 0.45) return false;

  // Ensure it's a compact dot (not a vertical stem or adjacent notehead extending far above/below)
  const above = countRegionInk(
    noStaff,
    width,
    height,
    xStart,
    yStart - Math.round(lineGap * 0.8),
    xEnd,
    yStart - 2
  );
  const below = countRegionInk(
    noStaff,
    width,
    height,
    xStart,
    yEnd + 2,
    xEnd,
    yEnd + Math.round(lineGap * 0.8)
  );
  const aboveR = above.total > 0 ? above.ink / above.total : 0;
  const belowR = below.total > 0 ? below.ink / below.total : 0;
  return aboveR < 0.12 && belowR < 0.12;
}

function detectLocalAccidental(
  noStaff: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  lineGap: number
): number | undefined {
  const accBox = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.6,
    cy - lineGap * 0.9,
    cx - lineGap * 0.75,
    cy + lineGap * 0.9
  );
  const ratio = accBox.total > 0 ? accBox.ink / accBox.total : 0;
  if (ratio < 0.18 || accBox.ink < 10) return undefined;

  // Distinguish sharp (#) vs flat (b) by upper-vs-lower asymmetry
  const upper = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.55,
    cy - lineGap * 0.85,
    cx - lineGap * 0.8,
    cy
  );
  const lower = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.55,
    cy,
    cx - lineGap * 0.8,
    cy + lineGap * 0.85
  );
  const uR = upper.total > 0 ? upper.ink / upper.total : 0;
  const lR = lower.total > 0 ? lower.ink / lower.total : 0;
  if (lR > uR * 1.5) return -1;
  return 1;
}

export function runClassicalOfflineOmr(
  buffer: Buffer,
  mimeType: string,
  options: {
    filename?: string;
    clefHint?: 'auto' | ClefType;
    autoQuantize?: boolean;
    includeDynamics?: boolean;
  } = {}
): OmrScoreResult {
  const decoded = decodeImageBuffer(buffer, mimeType);
  const img = normalizeResolution(decoded);
  const { bin: rawBin, otsuThreshold, usedAdaptive } = toGrayscaleAndAdaptiveBin(img);
  const { bin, angleDeg } = estimateAndCorrectSkew(rawBin, img.width, img.height);
  const systems = detectStaffSystems(bin, img.width, img.height);

  if (systems.length === 0) {
    throw new Error(
      'Es konnten keine 5-linigen Notensysteme erkannt werden. Bitte achte auf ausreichenden Kontrast und klare Notenlinien.'
    );
  }

  const noStaff = removeStaffLines(bin, img.width, img.height, systems);
  const firstSys = systems[0];
  const firstBars = detectBarlines(bin, img.width, firstSys);
  const firstBarAfterHeader =
    firstBars.find((bx) => bx > firstSys.leftX + firstSys.lineGap * 6) ?? firstSys.rightX;

  const headerInfo = analyzeStaffHeader(
    noStaff,
    img.width,
    img.height,
    firstSys,
    firstBarAfterHeader,
    true,
    options.clefHint ?? 'auto'
  );

  const measures: OmrMeasure[] = [];
  let measureCounter = 1;
  let totalDetectedNotes = 0;

  systems.forEach((sys, sysIdx) => {
    const barlines = detectBarlines(bin, img.width, sys);
    let headerSkipX = headerInfo.contentStartX;

    if (sysIdx > 0) {
      const firstBarSys =
        barlines.find((bx) => bx > sys.leftX + sys.lineGap * 4) ?? sys.rightX;
      const sysHeader = analyzeStaffHeader(
        noStaff,
        img.width,
        img.height,
        sys,
        firstBarSys,
        false,
        headerInfo.clef
      );
      headerSkipX = sysHeader.contentStartX;
    }

    const interiorBars = barlines.filter((bx) => bx > headerSkipX + sys.lineGap * 1.4);
    if (
      interiorBars.length === 0 ||
      interiorBars[interiorBars.length - 1] < sys.rightX - sys.lineGap * 1.5
    ) {
      interiorBars.push(sys.rightX);
    }

    let prevX = headerSkipX;
    for (const endX of interiorBars) {
      if (endX - prevX < sys.lineGap * 1.8) {
        prevX = endX;
        continue;
      }

      const candidates = detectNoteheadsInMeasure(
        noStaff,
        bin,
        img.width,
        img.height,
        sys,
        prevX,
        endX
      );

      const groupedNotes: OmrNote[] = [];
      const flagScores: number[] = [];
      let cIdx = 0;
      while (cIdx < candidates.length) {
        const primary = candidates[cIdx];
        const chordGroup = [primary];
        while (
          cIdx + 1 < candidates.length &&
          Math.abs(candidates[cIdx + 1].cx - primary.cx) < sys.lineGap * 0.45
        ) {
          cIdx++;
          chordGroup.push(candidates[cIdx]);
        }

        const stem = hasVerticalStem(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap
        );

        // Reject hollow candidates that sit on the same X as a filled notehead (beam/stem trap)
        if (primary.kind === 'hollow') {
          const sharesColumnWithFilled = candidates.some(
            (other) =>
              other.kind === 'filled' &&
              Math.abs(other.cx - primary.cx) < sys.lineGap * 1.15 &&
              Math.abs(other.cy - primary.cy) >= sys.lineGap * 0.8
          );
          if (sharesColumnWithFilled) {
            cIdx++;
            continue;
          }
        }

        // Reject false-positive hollow rings or text glyphs that lack a stem unless truly isolated whole note
        if (primary.kind === 'hollow' && !stem.hasStem) {
          if (candidates.length > 2 || primary.cy < sys.lines[0] - sys.lineGap * 1.2 || primary.cy > sys.lines[4] + sys.lineGap * 1.2) {
            cIdx++;
            continue;
          }
        }
        // Reject filled specks far outside the staff that have no stem
        if (primary.kind === 'filled' && !stem.hasStem) {
          cIdx++;
          continue;
        }
        // Reject lyric letters / chord symbols above or below staff whose stem does not reach back toward the staff
        if (
          primary.cy > sys.lines[4] + sys.lineGap * 1.15 &&
          !(stem.direction === 'up' && stem.tipY <= sys.lines[4] + 3)
        ) {
          cIdx++;
          continue;
        }
        if (
          primary.cy < sys.lines[0] - sys.lineGap * 1.15 &&
          !(stem.direction === 'down' && stem.tipY >= sys.lines[0] - 3)
        ) {
          cIdx++;
          continue;
        }

        const beamInfo = detectBeamOrFlagLevel(
          noStaff,
          img.width,
          img.height,
          stem.stemX,
          stem.tipY,
          stem.direction,
          sys.lineGap
        );
        const dotted = hasAugmentationDot(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap,
          stem.direction
        );
        const localAlter = detectLocalAccidental(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap
        );

        let noteType: NoteType = 'quarter';
        if (primary.kind === 'hollow') {
          noteType = stem.hasStem ? 'half' : 'whole';
        } else if (beamInfo.level === 2) {
          noteType = '16th';
        } else if (beamInfo.level === 1) {
          noteType = 'eighth';
        } else {
          noteType = 'quarter';
        }

        const primaryPos = Math.round((sys.lines[4] - primary.cy) / (sys.lineGap / 2));
        const primaryPitch = staffPosToPitch(
          primaryPos,
          headerInfo.clef,
          headerInfo.keyFifths,
          localAlter
        );

        const extraPitches = chordGroup.slice(1).map((cp) => {
          const pos = Math.round((sys.lines[4] - cp.cy) / (sys.lineGap / 2));
          return staffPosToPitch(pos, headerInfo.clef, headerInfo.keyFifths);
        });

        const dots = dotted ? 1 : 0;
        groupedNotes.push({
          id: `cv-m${measureCounter}-n${groupedNotes.length + 1}`,
          isRest: false,
          pitch: primaryPitch,
          chordPitches: extraPitches.length > 0 ? extraPitches : undefined,
          type: noteType,
          dots,
          durationBeats: noteTypeToBeats(noteType, dots),
        });
        flagScores.push(beamInfo.score);
        totalDetectedNotes++;
        cIdx++;
      }

      if (groupedNotes.length === 0) {
        groupedNotes.push({
          id: `cv-m${measureCounter}-rest`,
          isRest: true,
          type: 'whole',
          durationBeats: headerInfo.timeBeats,
        });
        flagScores.push(0);
      }

      // Music-theory-guided auto-quantization for borderline single-flag eighth notes
      if (options.autoQuantize !== false) {
        let sum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
        if (sum > headerInfo.timeBeats + 0.25) {
          // Promote quarter notes with the strongest subtle flag ink (>= 0.03) or right after a dotted note
          for (let q = 0; q < groupedNotes.length && sum > headerInfo.timeBeats + 0.25; q++) {
            const note = groupedNotes[q];
            if (note.type === 'quarter' && !note.dots && (flagScores[q] >= 0.03 || (q > 0 && groupedNotes[q - 1].dots))) {
              note.type = 'eighth';
              note.durationBeats = noteTypeToBeats('eighth', 0);
              sum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
            }
          }
        }
      }

      const beatSum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
      const isPickup =
        measures.length === 0 &&
        groupedNotes.some((n) => !n.isRest) &&
        beatSum > 0 &&
        beatSum < headerInfo.timeBeats - 0.01;
      const beatDiff = Math.abs(beatSum - headerInfo.timeBeats);
      const confidence = isPickup
        ? 96
        : beatDiff < 0.01
          ? 97
          : beatDiff <= 0.5
            ? 85
            : beatDiff <= 1.0
              ? 70
              : 54;

      measures.push({
        number: isPickup ? 0 : measureCounter,
        notes: groupedNotes,
        confidence,
        isPickup: isPickup || undefined,
        implicit: isPickup || undefined,
        noteHint: isPickup
          ? `Auftakt (${beatSum} / ${headerInfo.timeBeats} Schläge)`
          : beatDiff >= 0.01
            ? `Erkannte Schlagzahl ${beatSum} (erwartet ${headerInfo.timeBeats})`
            : undefined,
      });

      if (!isPickup) {
        measureCounter++;
      }
      prevX = endX;
    }
  });

  if (measures.length >= 2 && measures[0].isPickup) {
    const last = measures[measures.length - 1];
    const lastSum = last.notes.reduce((acc, n) => acc + n.durationBeats, 0);
    if (lastSum > 0 && lastSum < headerInfo.timeBeats - 0.01) {
      last.implicit = true;
      last.confidence = Math.max(last.confidence, 94);
      last.noteHint = `Schlusstakt zum Auftakt (${lastSum} / ${headerInfo.timeBeats} Schläge)`;
    }
  }

  const cleanTitle = deriveDefaultTitleFromFilename(options.filename);

  const scoreData = {
    title: cleanTitle,
    subtitle: '',
    composer: '',
    lyricist: '',
    arranger: '',
    copyright: '',
    tempoBpm: 112,
    keyFifths: headerInfo.keyFifths,
    timeBeats: headerInfo.timeBeats,
    timeBeatType: headerInfo.timeBeatType,
    clef: headerInfo.clef,
    measures,
  };

  const musicXml = buildMusicXml(scoreData);
  const avgGap =
    systems.reduce((sum, s) => sum + s.lineGap, 0) / Math.max(1, systems.length);

  return {
    ...scoreData,
    musicXml,
    sourceFilename: options.filename,
    diagnostics: [
      `100% lokale Bilderkennung ohne KI-Modelle (${img.width}×${img.height} px · ${
        usedAdaptive ? 'Sauvola-Lokaladaptiv' : `Otsu-Schwellwert ${otsuThreshold}/255`
      }${angleDeg !== 0 ? ` · Schräglagen-Korrektur ${angleDeg.toFixed(2)}°` : ''}).`,
      `${systems.length} Notensystem(e) erkannt (Ø ${avgGap.toFixed(1)} px Linienabstand · Taktart ${headerInfo.timeBeats}/${headerInfo.timeBeatType} · ${headerInfo.keyFifths} Vorzeichen).`,
      `${measures.length} Takte segmentiert, ${totalDetectedNotes} Notenereignisse klassifiziert.`,
    ],
  };
}
