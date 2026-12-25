import { PNG } from 'pngjs';
import { getSharedOcrWorker } from './sharedOcrWorker.ts';
import { normalizeOcrLanguage } from './tessdataResolver.ts';
import type {
  ChordSearchBand,
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedRest,
  GuidedStaffSystem,
  GuidedTimeSignature,
  LyricOcrLanguage,
  LyricRowBand,
  LyricSearchBand,
  LyricSyllabic,
} from '../types/omr.ts';
import {
  formatLyricDisplayText,
  formatLyricRawText,
  formatLyricRowLabel,
  getGrandStaffLowerSystemIds,
  getLyricNoteSlotsForSystem,
  normalizeLyricToken,
  resolveRowSyllabics,
  splitLyricTextIntoSyllables,
} from '../utils/lyricSyllableParser.ts';

const MAX_LYRIC_RESCUES_PER_ROW = 24;
const MAX_LYRIC_TOTAL_RESCUES = 100;

function getSystemAvgGap(sys: GuidedStaffSystem): number {
  const lh = Math.max(16, sys.leftBottomY - sys.leftTopY);
  const rh = Math.max(16, sys.rightBottomY - sys.rightTopY);
  return Math.max(6, (lh + rh) / 8);
}

function getSystemBottomAtX(sys: GuidedStaffSystem, x: number): number {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  return sys.leftBottomY + (sys.rightBottomY - sys.leftBottomY) * t;
}

function getSystemHeaderRightX(
  sys: GuidedStaffSystem,
  avgGap: number,
  clefs: GuidedClefItem[],
  keyBoxes: GuidedKeySignatureBox[],
  timeSignature?: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): number {
  let maxX = sys.leftX + avgGap * 2.4;
  for (const c of clefs) {
    if (c.systemId === sys.id) {
      maxX = Math.max(maxX, c.x + (c.width ?? avgGap * 2.2) + avgGap * 0.2);
    }
  }
  for (const kb of keyBoxes) {
    if (kb.systemId === sys.id && kb.fifths !== 0) {
      maxX = Math.max(maxX, kb.endX + avgGap * 0.2);
    }
  }
  const tsList = timeSignatures && timeSignatures.length > 0 ? timeSignatures : timeSignature ? [timeSignature] : [];
  for (const ts of tsList) {
    if (!ts.systemId || ts.systemId === sys.id) {
      maxX = Math.max(maxX, (ts.x ?? sys.leftX + avgGap * 4) + avgGap * 1.8);
    }
  }
  return maxX;
}

/**
 * Compute default search band + horizontal verse row subdivisions BELOW a staff using actual 2D text rows,
 * avoiding overlap with staff lines, ledger notes, downward stems/beams/slurs, or adjacent systems' chords.
 */
function detectBandAndRowsForSystem(
  bin: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  nextSys: GuidedStaffSystem | null,
  noteheads: GuidedNotehead[],
  rests: GuidedRest[],
  harmonies: GuidedHarmonyItem[],
  options: {
    clefs?: GuidedClefItem[];
    keyBoxes?: GuidedKeySignatureBox[];
    timeSignature?: GuidedTimeSignature;
    timeSignatures?: GuidedTimeSignature[];
    barlines?: GuidedBarline[];
    beams?: GuidedBeam[];
    arcs?: GuidedArc[];
    chordSearchBands?: Record<string, ChordSearchBand>;
    manualBand?: LyricSearchBand;
  } = {}
): { band: LyricSearchBand; clusters: LyricRowCluster[] } {
  const avgGap = getSystemAvgGap(sys);
  const bottomY = Math.max(sys.leftBottomY, sys.rightBottomY);
  const minAllowedTop = Math.min(height - 20, Math.round(bottomY + Math.max(7, avgGap * 1.3)));
  const xStart = Math.max(0, Math.floor(sys.leftX - avgGap * 0.4));
  const xEnd = Math.min(width - 1, Math.ceil(sys.rightX - 4));

  const manualBand = options.manualBand;
  let scanTop = minAllowedTop;
  let scanBottom = Math.min(height - 4, Math.round(scanTop + avgGap * 22.0));
  let isManualBounds = false;

  if (
    manualBand &&
    Number.isFinite(manualBand.topY) &&
    Number.isFinite(manualBand.bottomY) &&
    manualBand.bottomY > manualBand.topY + 6
  ) {
    scanTop = Math.max(0, Math.min(height - 10, Math.round(manualBand.topY)));
    scanBottom = Math.max(scanTop + 12, Math.min(height - 2, Math.round(manualBand.bottomY)));
    isManualBounds = true;
  } else if (nextSys) {
    const nextTop = Math.min(nextSys.leftTopY, nextSys.rightTopY);
    let upperBoundOfNext = Math.round(nextTop - avgGap * 1.9);

    const nextHarmonies = harmonies.filter((h) => h.systemId === nextSys.id);
    if (nextHarmonies.length > 0) {
      const minHy = Math.min(...nextHarmonies.map((h) => h.y));
      upperBoundOfNext = Math.min(upperBoundOfNext, Math.round(minHy - Math.max(4, avgGap * 0.5)));
    } else if (options.chordSearchBands?.[nextSys.id]) {
      const nextChordBand = options.chordSearchBands[nextSys.id];
      if (nextChordBand.topY > bottomY + avgGap * 2.5) {
        upperBoundOfNext = Math.min(upperBoundOfNext, Math.round(nextChordBand.topY - 2));
      }
    }
    scanBottom = Math.max(scanTop + 14, Math.min(height - 4, upperBoundOfNext));
  }

  let clusters: LyricRowCluster[] = [];
  if (xEnd > xStart + 10 && scanBottom > scanTop + 6) {
    const headerRightX = getSystemHeaderRightX(
      sys,
      avgGap,
      options.clefs ?? [],
      options.keyBoxes ?? [],
      options.timeSignature,
      options.timeSignatures
    );
    const comps = extractLyricComponents2D(
      bin,
      width,
      height,
      sys,
      xStart,
      xEnd,
      scanTop,
      scanBottom,
      avgGap,
      headerRightX,
      noteheads,
      rests,
      options.barlines ?? [],
      options.beams ?? [],
      options.arcs ?? []
    );
    clusters = groupIntoLyricRows(comps, avgGap);

    if (!isManualBounds && clusters.length > 0) {
      const sysNoteCount = noteheads.filter((n) => n.systemId === sys.id).length;
      const maxRowGlyphs = clusters.reduce((m, c) => Math.max(m, c.rawGlyphCount), 0);

      // Filter residual top note/ledger/stem/slur overlap fragments directly below bottomY
      while (clusters.length > 0) {
        const first = clusters[0];
        const distBelowStaff = first.yMid - bottomY;
        const looksLikeNoteResidual =
          (first.y0 < bottomY + avgGap * 1.65 &&
            first.tokens.length <= Math.max(3, Math.floor(sysNoteCount * 0.4))) ||
          (distBelowStaff < avgGap * 3.8 &&
            (first.rawGlyphCount < 4 ||
              (first.tokens.length <= 2 && first.rawGlyphCount < 6) ||
              (clusters.length >= 2 &&
                maxRowGlyphs >= 10 &&
                first.rawGlyphCount <= Math.max(6, Math.floor(maxRowGlyphs * 0.42)))) &&
            sysNoteCount >= 4);
        if (looksLikeNoteResidual) {
          clusters.shift();
        } else {
          break;
        }
      }

      // Filter residual slurs/arcs/chords hugging nextSys below the verse block
      if (nextSys && clusters.length >= 2) {
        const nextTop = Math.min(nextSys.leftTopY, nextSys.rightTopY);
        const nextHasHarmonies = harmonies.some((h) => h.systemId === nextSys.id);
        if (!nextHasHarmonies) {
          while (clusters.length >= 2) {
            const gaps: number[] = [];
            for (let i = 1; i < clusters.length; i++) {
              gaps.push(Math.max(0, clusters[i].y0 - clusters[i - 1].y1));
            }
            const sortedGaps = [...gaps].sort((a, b) => a - b);
            const medianGap = sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)] : avgGap;
            const last = clusters[clusters.length - 1];
            const prev = clusters[clusters.length - 2];
            const lastGap = last.y0 - prev.y1;
            const distToNext = nextTop - last.y1;
            const isNearNext = distToNext <= avgGap * 3.5;
            const isSparseOrDetached =
              last.tokens.length <= 2 || lastGap > Math.max(avgGap * 2.2, medianGap * 1.9);
            if (isNearNext && isSparseOrDetached) {
              clusters.pop();
            } else {
              break;
            }
          }
        }
      }
    }
  }

  const rowPadY = Math.max(3, Math.round(avgGap * 0.28));
  let finalTopY = isManualBounds
    ? scanTop
    : Math.min(height - 20, Math.round(bottomY + Math.max(8, avgGap * 1.35)));
  let finalBottomY = isManualBounds
    ? scanBottom
    : Math.min(height - 4, Math.max(finalTopY + 24, Math.round(bottomY + avgGap * 6.5)));

  let resolvedRows: LyricRowBand[] = [];
  if (manualBand?.rows && manualBand.rows.length > 0) {
    const existingRows = [...manualBand.rows]
      .sort((a, b) => (a.yTop + a.yBottom) / 2 - (b.yTop + b.yBottom) / 2)
      .map((r, idx) => {
        const rH = Math.max(14, r.yBottom - r.yTop);
        const clampedTop = Math.max(scanTop, Math.min(scanBottom - 10, Math.round(r.yTop)));
        const clampedBot = Math.max(clampedTop + 10, Math.min(scanBottom, Math.round(clampedTop + rH)));
        return {
          ...r,
          id: r.id || `lrow-${sys.id}-${idx + 1}`,
          systemId: sys.id,
          yTop: clampedTop,
          yBottom: clampedBot,
          verses: r.verses && r.verses.length > 0 ? r.verses : [idx + 1],
          repeats: r.repeats ?? [],
        };
      });

    const extraRows: LyricRowBand[] = [];
    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
      const c = clusters[cIdx];
      const cMid = (c.y0 + c.y1) / 2;
      const covered = existingRows.some((r) => cMid >= r.yTop - 3 && cMid <= r.yBottom + 3);
      if (!covered) {
        extraRows.push({
          id: `lrow-${sys.id}-auto-${c.y0}`,
          systemId: sys.id,
          yTop: Math.max(scanTop, c.y0 - rowPadY),
          yBottom: Math.min(scanBottom, c.y1 + rowPadY),
          verses: [existingRows.length + extraRows.length + 1],
          repeats: [],
        });
      }
    }
    resolvedRows = [...existingRows, ...extraRows].sort(
      (a, b) => (a.yTop + a.yBottom) / 2 - (b.yTop + b.yBottom) / 2
    );
  } else if (clusters.length > 0) {
    resolvedRows = clusters.map((c, idx) => ({
      id: `lrow-${sys.id}-${idx + 1}-${c.y0}`,
      systemId: sys.id,
      yTop: Math.max(scanTop, c.y0 - rowPadY),
      yBottom: Math.min(scanBottom, c.y1 + rowPadY),
      verses: [idx + 1],
      repeats: [],
    }));
    for (let i = 1; i < resolvedRows.length; i++) {
      if (resolvedRows[i].yTop < resolvedRows[i - 1].yBottom) {
        const mid = Math.round((resolvedRows[i - 1].yBottom + resolvedRows[i].yTop) / 2);
        resolvedRows[i - 1].yBottom = Math.max(resolvedRows[i - 1].yTop + 10, mid);
        resolvedRows[i].yTop = Math.min(resolvedRows[i].yBottom - 10, mid);
      }
    }
    if (!isManualBounds) {
      // Anchor search band tightly around detected lyric rows, never creeping up into notes!
      finalTopY = Math.max(minAllowedTop, resolvedRows[0].yTop - 2);
      finalBottomY = Math.min(
        height - 2,
        Math.max(
          finalTopY + 18,
          resolvedRows[resolvedRows.length - 1].yBottom + Math.max(4, Math.round(avgGap * 0.25))
        )
      );
    }
  } else if (!isManualBounds) {
    resolvedRows = [];
  }

  return {
    band: {
      topY: Math.round(finalTopY),
      bottomY: Math.round(Math.max(finalTopY + 14, finalBottomY)),
      rows: resolvedRows,
    },
    clusters,
  };
}

interface LyricCompBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  inkCount: number;
}

/**
 * Trace vertical stems extending downwards from the bottom staff line.
 */
function buildDownStemMask(
  bin: Uint8Array,
  width: number,
  height: number,
  bx0: number,
  bx1: number,
  by1: number,
  staffBottomLineY: number,
  avgGap: number
): Uint8Array {
  const wSpan = bx1 - bx0 + 1;
  const mask = new Uint8Array(wSpan);
  const probeTop = Math.max(0, Math.round(staffBottomLineY - avgGap * 0.35));
  const probeBottom = Math.min(height - 1, Math.min(by1, Math.round(staffBottomLineY + avgGap * 3.2)));

  for (let x = bx0; x <= bx1; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = probeTop; y <= probeBottom; y++) {
      if (bin[y * width + x] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        if (run >= avgGap * 0.85) break;
        run = 0;
      }
    }
    if (maxRun >= Math.max(6, avgGap * 0.95)) {
      mask[x - bx0] = 1;
    }
  }
  return mask;
}

function extractLyricComponents2D(
  bin: Uint8Array,
  width: number,
  height: number,
  sys: GuidedStaffSystem,
  bx0: number,
  bx1: number,
  by0: number,
  by1: number,
  avgGap: number,
  headerRightX: number,
  noteheads: GuidedNotehead[],
  rests: GuidedRest[],
  barlines: GuidedBarline[],
  beams: GuidedBeam[],
  arcs: GuidedArc[]
): LyricCompBox[] {
  const cw = bx1 - bx0 + 1;
  const ch = by1 - by0 + 1;
  if (cw <= 4 || ch <= 4) return [];

  const midBottomY = getSystemBottomAtX(sys, (bx0 + bx1) / 2);
  const stemColMask = buildDownStemMask(bin, width, height, bx0, bx1, by1, midBottomY, avgGap);

  const exclRects: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];

  // 1. Clef curl, key signature & time signature overhang below staff bottom
  if (headerRightX > bx0) {
    exclRects.push({
      x0: bx0,
      y0: by0,
      x1: headerRightX,
      y1: Math.min(by1, midBottomY + avgGap * 1.65),
    });
  }

  // 2. Barline tips at staff bottom
  for (const bl of barlines) {
    if (bl.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, bl.x);
    exclRects.push({
      x0: bl.x - 3,
      y0: sb - avgGap * 0.5,
      x1: bl.x + 3,
      y1: sb + avgGap * 0.85,
    });
  }

  // 3. Noteheads below/near staff bottom, ledger bars, and downward stems
  for (const nh of noteheads) {
    if (nh.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, nh.x);
    if (nh.y >= sb - avgGap * 0.6) {
      exclRects.push({
        x0: nh.x - avgGap * 1.05,
        y0: nh.y - avgGap * 0.9,
        x1: nh.x + avgGap * 1.05,
        y1: nh.y + avgGap * 0.95,
      });
      // Ledger horizontal bars at sb + k*avgGap
      for (let k = 1; k <= 3; k++) {
        const ledgerY = sb + k * avgGap;
        if (nh.y >= ledgerY - avgGap * 0.55) {
          exclRects.push({
            x0: nh.x - avgGap * 1.45,
            y0: ledgerY - 3,
            x1: nh.x + avgGap * 1.45,
            y1: ledgerY + 3,
          });
        }
      }
    }
    const isDownStem =
      nh.stemDirection === 'down' || (nh.voices && nh.voices.some((v) => v === 2 || v === 4));
    if (isDownStem && nh.y >= sb - avgGap * 2.2) {
      exclRects.push({
        x0: nh.x - avgGap * 0.85,
        y0: Math.max(by0, nh.y),
        x1: nh.x + avgGap * 0.5,
        y1: Math.min(sb + avgGap * 3.8, nh.y + avgGap * 3.6),
      });
    }
  }

  // 4. Rests below/near staff bottom
  for (const r of rests) {
    if (r.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, r.x);
    if (r.y >= sb - avgGap * 0.4) {
      exclRects.push({
        x0: r.x - avgGap * 0.85,
        y0: r.y - avgGap * 1.1,
        x1: r.x + avgGap * 0.85,
        y1: r.y + avgGap * 1.1,
      });
    }
  }

  // 5. Below-staff beams
  const belowBeams = beams.filter(
    (b) =>
      b.systemId === sys.id &&
      (b.startY >= getSystemBottomAtX(sys, b.startX) - avgGap * 0.4 ||
        b.endY >= getSystemBottomAtX(sys, b.endX) - avgGap * 0.4)
  );

  // 6. Below-staff or adjacent-above slurs/ties resolved from notehead positions
  const noteById = new Map(noteheads.map((nh) => [nh.id, nh]));
  const relevantArcGeoms = arcs
    .map((a) => {
      const n1 = noteById.get(a.startNoteId);
      const n2 = noteById.get(a.endNoteId);
      if (!n1 || !n2) return null;
      const startY = n1.y + (a.placement === 'below' ? avgGap * 0.6 : -avgGap * 0.6);
      const endY = n2.y + (a.placement === 'below' ? avgGap * 0.6 : -avgGap * 0.6);
      const dir = a.placement === 'below' ? 1 : -1;
      const arch = Math.max(avgGap * 0.7, a.archHeight || avgGap * 1.4) * dir;
      const minArcY = Math.min(startY, endY, (startY + endY) / 2 + arch);
      const maxArcY = Math.max(startY, endY, (startY + endY) / 2 + arch);
      if (maxArcY < by0 - 4 || minArcY > by1 + 4) return null;
      const isCurrentBelow = a.systemId === sys.id && (a.placement === 'below' || Math.max(n1.y, n2.y) >= midBottomY - avgGap);
      const isAdjacentAbove = a.systemId !== sys.id && a.placement === 'above';
      if (!isCurrentBelow && !isAdjacentAbove) return null;
      return { startX: n1.x, endX: n2.x, startY, endY, curveOffsetY: arch };
    })
    .filter((g): g is { startX: number; endX: number; startY: number; endY: number; curveOffsetY: number } => g !== null);

  const isMasked = (absX: number, absY: number): boolean => {
    const sbAtX = getSystemBottomAtX(sys, absX);
    if (
      absX - bx0 >= 0 &&
      absX - bx0 < stemColMask.length &&
      stemColMask[absX - bx0] === 1 &&
      absY <= sbAtX + avgGap * 2.9
    ) {
      return true;
    }
    for (const ex of exclRects) {
      if (absX >= ex.x0 && absX <= ex.x1 && absY >= ex.y0 && absY <= ex.y1) return true;
    }
    for (const bm of belowBeams) {
      const minX = Math.min(bm.startX, bm.endX) - 3;
      const maxX = Math.max(bm.startX, bm.endX) + 3;
      if (absX >= minX && absX <= maxX) {
        const span = Math.max(1, bm.endX - bm.startX);
        const t = Math.max(0, Math.min(1, (absX - bm.startX) / span));
        const beamY = bm.startY + (bm.endY - bm.startY) * t;
        if (Math.abs(absY - beamY) <= avgGap * 0.72) return true;
      }
    }
    for (const arc of relevantArcGeoms) {
      const minX = Math.min(arc.startX, arc.endX) - 3;
      const maxX = Math.max(arc.startX, arc.endX) + 3;
      if (absX >= minX && absX <= maxX) {
        const span = Math.max(1, arc.endX - arc.startX);
        const t = Math.max(0, Math.min(1, (absX - arc.startX) / span));
        const midY = (arc.startY + arc.endY) / 2 + arc.curveOffsetY;
        const omt = 1 - t;
        const arcY = omt * omt * arc.startY + 2 * omt * t * midY + t * t * arc.endY;
        if (Math.abs(absY - arcY) <= Math.max(4, avgGap * 0.48)) return true;
      }
    }
    return false;
  };

  const visited = new Uint8Array(cw * ch);
  const comps: LyricCompBox[] = [];
  const queueX = new Int32Array(cw * ch);
  const queueY = new Int32Array(cw * ch);

  for (let ly = 0; ly < ch; ly++) {
    const absY = by0 + ly;
    for (let lx = 0; lx < cw; lx++) {
      const idx = ly * cw + lx;
      if (visited[idx]) continue;
      const absX = bx0 + lx;
      if (bin[absY * width + absX] !== 1 || isMasked(absX, absY)) continue;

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
            if (bin[nay * width + nax] === 1 && !isMasked(nax, nay)) {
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
      if (inkCount < 2) continue;
      if (bh > Math.max(24, avgGap * 3.8) || bw > avgGap * 16.0) continue;
      if (minY <= by0 && maxY >= by1 && bh > avgGap * 2.5) continue;

      // Reject smooth thin curved slur/tie strokes spanning wide horizontal distances without character ink density
      const boxArea = bw * bh;
      const fillRatio = inkCount / Math.max(1, boxArea);
      if (bw >= avgGap * 2.3 && fillRatio < 0.14 && bh >= avgGap * 0.55) {
        continue;
      }

      comps.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, inkCount });
    }
  }

  return comps;
}

interface LyricSyllableToken {
  box: LyricCompBox;
  hasDashAfter: boolean;
  hasExtenderAfter: boolean;
}

interface LyricRowCluster {
  yMid: number;
  y0: number;
  y1: number;
  rawGlyphCount: number;
  glyphs: LyricCompBox[];
  dashes: LyricCompBox[];
  extenders: LyricCompBox[];
  tokens: LyricSyllableToken[];
}

function isHorizontalDashComp(c: LyricCompBox, avgGap: number): boolean {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return (
    bw >= 3 &&
    bw <= avgGap * 1.4 &&
    bh >= 1 &&
    bh <= Math.max(4, avgGap * 0.4) &&
    bw / bh >= 1.75
  );
}

function isHorizontalExtenderComp(c: LyricCompBox, avgGap: number): boolean {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return (
    bw > avgGap * 1.4 &&
    bh >= 1 &&
    bh <= Math.max(4, avgGap * 0.35) &&
    bw / bh >= 4.0
  );
}

/**
 * Only classify genuine tiny dots/punctuation (umlaut dots, i-dots, periods, commas) as diacritics,
 * NEVER full x-height lowercase letters like `o`, `e`, `n`, `u`, `r`, `a`, `z`.
 */
function isSmallDiacriticOrPunct(c: LyricCompBox, avgGap: number): boolean {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return (
    bw <= Math.max(5, avgGap * 0.4) &&
    bh <= Math.max(5, avgGap * 0.4) &&
    c.inkCount <= Math.max(14, Math.round(avgGap * 1.4))
  );
}

/**
 * Group extracted 2D components into horizontal verse rows (top-to-bottom),
 * preserving umlaut dots on letters and standalone hyphen dashes `-` between syllables.
 */
function groupIntoLyricRows(comps: LyricCompBox[], avgGap: number): LyricRowCluster[] {
  if (comps.length === 0) return [];

  const dashes: LyricCompBox[] = [];
  const extenders: LyricCompBox[] = [];
  const smallMarks: LyricCompBox[] = [];
  const bodyComps: LyricCompBox[] = [];

  for (const c of comps) {
    if (isHorizontalExtenderComp(c, avgGap)) {
      extenders.push(c);
    } else if (isHorizontalDashComp(c, avgGap)) {
      dashes.push(c);
    } else if (isSmallDiacriticOrPunct(c, avgGap)) {
      smallMarks.push(c);
    } else {
      bodyComps.push(c);
    }
  }

  if (bodyComps.length === 0) return [];

  const sortedBodies = [...bodyComps].sort(
    (a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2
  );

  interface RawRow {
    glyphs: LyricCompBox[];
    dashes: LyricCompBox[];
    extenders: LyricCompBox[];
    y0: number;
    y1: number;
    yMid: number;
  }

  const rawRows: RawRow[] = [];
  for (const c of sortedBodies) {
    const cMid = (c.y0 + c.y1) / 2;
    const cH = c.y1 - c.y0 + 1;
    let bestRow: RawRow | null = null;
    let bestScore = -1;

    for (const row of rawRows) {
      const overlap = Math.min(row.y1, c.y1) - Math.max(row.y0, c.y0);
      const minH = Math.max(1, Math.min(row.y1 - row.y0 + 1, cH));
      const midDist = Math.abs(row.yMid - cMid);
      const sameRow = overlap >= minH * 0.22 || midDist <= Math.max(5, avgGap * 0.65);
      if (sameRow) {
        const score = overlap - midDist * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestRow = row;
        }
      }
    }

    if (bestRow) {
      bestRow.glyphs.push(c);
      bestRow.y0 = Math.min(bestRow.y0, c.y0);
      bestRow.y1 = Math.max(bestRow.y1, c.y1);
      bestRow.yMid =
        bestRow.glyphs.reduce((sum, g) => sum + (g.y0 + g.y1) / 2, 0) /
        bestRow.glyphs.length;
    } else {
      rawRows.push({
        glyphs: [c],
        dashes: [],
        extenders: [],
        y0: c.y0,
        y1: c.y1,
        yMid: cMid,
      });
    }
  }

  rawRows.sort((a, b) => a.yMid - b.yMid);

  // Attach small marks (umlaut dots above, i-dots, commas/periods at baseline) to their row/glyph
  for (const m of smallMarks) {
    const mMidY = (m.y0 + m.y1) / 2;
    const mMidX = (m.x0 + m.x1) / 2;
    let bestRow: RawRow | null = null;
    let bestDist = avgGap * 1.1;

    for (const row of rawRows) {
      const topLimit = row.y0 - Math.max(6, avgGap * 0.65);
      const botLimit = row.y1 + Math.max(4, avgGap * 0.45);
      if (mMidY >= topLimit && mMidY <= botLimit) {
        const d = Math.abs(mMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (!bestRow) continue;

    const hostGlyph = bestRow.glyphs.find(
      (g) => mMidX >= g.x0 - 4 && mMidX <= g.x1 + 4
    );
    if (hostGlyph) {
      hostGlyph.x0 = Math.min(hostGlyph.x0, m.x0);
      hostGlyph.y0 = Math.min(hostGlyph.y0, m.y0);
      hostGlyph.x1 = Math.max(hostGlyph.x1, m.x1);
      hostGlyph.y1 = Math.max(hostGlyph.y1, m.y1);
      hostGlyph.inkCount += m.inkCount;
    } else {
      bestRow.glyphs.push(m);
    }
  }

  // Attach horizontal hyphens `-` and extenders `_` to the matching row
  for (const dash of dashes) {
    const dMidY = (dash.y0 + dash.y1) / 2;
    let bestRow: RawRow | null = null;
    let bestDist = avgGap * 0.9;
    for (const row of rawRows) {
      if (dMidY >= row.y0 - 2 && dMidY <= row.y1 + 2) {
        const d = Math.abs(dMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (bestRow) bestRow.dashes.push(dash);
  }

  for (const ext of extenders) {
    const eMidY = (ext.y0 + ext.y1) / 2;
    let bestRow: RawRow | null = null;
    let bestDist = avgGap * 0.9;
    for (const row of rawRows) {
      if (eMidY >= row.y0 - 2 && eMidY <= row.y1 + 4) {
        const d = Math.abs(eMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (bestRow) bestRow.extenders.push(ext);
  }

  const intraSyllableGap = Math.max(3, Math.round(avgGap * 0.42));
  const outRows: LyricRowCluster[] = [];

  for (const rr of rawRows) {
    const sortedX = [...rr.glyphs].sort((a, b) => a.x0 - b.x0);
    const mergedBoxes: LyricCompBox[] = [];
    let cur: LyricCompBox | null = null;

    for (const g of sortedX) {
      if (!cur) {
        cur = { ...g };
        continue;
      }
      // Never merge across an explicit `-` hyphen lying between `cur` and `g`
      const hasDashBetween = rr.dashes.some((d) => {
        const dm = (d.x0 + d.x1) / 2;
        return dm >= cur!.x1 - 1 && dm <= g.x0 + 1;
      });
      if (!hasDashBetween && g.x0 - cur.x1 <= intraSyllableGap) {
        cur.x0 = Math.min(cur.x0, g.x0);
        cur.y0 = Math.min(cur.y0, g.y0);
        cur.x1 = Math.max(cur.x1, g.x1);
        cur.y1 = Math.max(cur.y1, g.y1);
        cur.inkCount += g.inkCount;
      } else {
        mergedBoxes.push(cur);
        cur = { ...g };
      }
    }
    if (cur) mergedBoxes.push(cur);

    // Keep short lowercase x-height words (`nur`, `zur`, `mer`, `ne`, `o`, `er`, `es`) cleanly!
    const validBoxes = mergedBoxes.filter((b) => {
      const bw = b.x1 - b.x0 + 1;
      const bh = b.y1 - b.y0 + 1;
      if (b.inkCount < 5) return false;
      if (bw < Math.max(2, avgGap * 0.2) || bw > avgGap * 16.0) return false;
      if (bh < Math.max(4, avgGap * 0.34) || bh > avgGap * 3.2) return false;
      return true;
    });

    if (validBoxes.length === 0) continue;

    const tokens: LyricSyllableToken[] = validBoxes.map((box) => ({
      box,
      hasDashAfter: false,
      hasExtenderAfter: false,
    }));

    // Trailing-hyphen semantics only (matching MuseScore / inline `-`): mark ONLY `left.hasDashAfter = true`
    for (const dash of rr.dashes) {
      const dMidX = (dash.x0 + dash.x1) / 2;
      for (let i = 0; i < tokens.length; i++) {
        const left = tokens[i];
        const right = i + 1 < tokens.length ? tokens[i + 1] : null;
        if (right && dMidX >= left.box.x1 - 2 && dMidX <= right.box.x0 + 2) {
          left.hasDashAfter = true;
          break;
        }
        if (dash.x0 >= left.box.x1 - 2 && dash.x0 - left.box.x1 <= avgGap * 2.5) {
          left.hasDashAfter = true;
          break;
        }
      }
    }

    for (const ext of rr.extenders) {
      for (let i = 0; i < tokens.length; i++) {
        const left = tokens[i];
        const right = i + 1 < tokens.length ? tokens[i + 1] : null;
        const maxRight = right ? right.box.x0 + 4 : Infinity;
        if (ext.x0 >= left.box.x1 - 2 && ext.x0 - left.box.x1 <= avgGap * 1.5 && ext.x1 <= maxRight) {
          left.hasExtenderAfter = true;
          break;
        }
      }
    }

    outRows.push({
      yMid: rr.yMid,
      y0: Math.min(...validBoxes.map((t) => t.y0)),
      y1: Math.max(...validBoxes.map((t) => t.y1)),
      rawGlyphCount: rr.glyphs.length,
      glyphs: validBoxes,
      dashes: rr.dashes,
      extenders: rr.extenders,
      tokens,
    });
  }

  return outRows;
}

/**
 * Renders an isolated clean row (only pixels belonging to the row's glyphs, dashes & extenders)
 * onto a crisp white canvas at ~3x scale for high-accuracy PSM.SINGLE_LINE LSTM recognition.
 */
function renderCleanRowToPngBuffer(
  bin: Uint8Array,
  width: number,
  height: number,
  row: LyricRowCluster,
  avgGap: number
): { buffer: Buffer; rowX0: number; scale: number; pad: number } | null {
  const allBoxes = [...row.glyphs, ...row.dashes, ...row.extenders];
  if (allBoxes.length === 0) return null;
  const rx0 = Math.min(...allBoxes.map((b) => b.x0));
  const ry0 = Math.min(...allBoxes.map((b) => b.y0));
  const rx1 = Math.max(...allBoxes.map((b) => b.x1));
  const ry1 = Math.max(...allBoxes.map((b) => b.y1));

  const cw = rx1 - rx0 + 1;
  const ch = ry1 - ry0 + 1;
  if (cw <= 2 || ch <= 2) return null;

  const scale = Math.max(2, Math.min(4, Math.round(40 / Math.max(8, avgGap))));
  const pad = 16;
  const outW = (cw + pad * 2) * scale;
  const outH = (ch + pad * 2) * scale;
  const png = new PNG({ width: outW, height: outH });
  png.data.fill(255);

  // Copy pixels inside component bounding boxes belonging strictly to this row
  const rowMask = new Uint8Array(cw * ch);
  for (const b of allBoxes) {
    for (let ay = b.y0; ay <= b.y1; ay++) {
      if (ay < 0 || ay >= height) continue;
      for (let ax = b.x0; ax <= b.x1; ax++) {
        if (ax < 0 || ax >= width) continue;
        if (bin[ay * width + ax] === 1) {
          rowMask[(ay - ry0) * cw + (ax - rx0)] = 1;
        }
      }
    }
  }

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (rowMask[y * cw + x] === 1) {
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

  return { buffer: PNG.sync.write(png), rowX0: rx0, scale, pad };
}

function cropTokenToPngBuffer(
  bin: Uint8Array,
  width: number,
  height: number,
  box: LyricCompBox,
  pad = 14,
  scale = 3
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

function cleanSingleWordOcrArtifact(raw: string, box: LyricCompBox, avgGap: number): string {
  const trimmed = normalizeLyricToken(raw);
  const bw = box.x1 - box.x0 + 1;
  const bh = box.y1 - box.y0 + 1;
  // Common LSTM single-char misread for lowercase circular `o`
  if (/^[©@0°]$/.test(trimmed) && bw <= avgGap * 1.15 && bh <= avgGap * 1.05) {
    return 'o';
  }
  // Common LSTM trailing bracket noise for lowercase `l` at end of short German dialect words (e.g. `der]` -> `derl`)
  let out = trimmed
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/([A-Za-zÄÖÜäöüß])\]$/g, '$1l')
    .replace(/[«»„“"<>~^*`]/g, '')
    .trim();
  // Strip trailing stray punctuation other than `.`, `,`, `;`, `:`, `!`, `?`, `-`, `_`
  out = out.replace(/[^\wÄÖÜäöüß.,;:!?\-'’]+$/g, '');
  return out;
}

function isNonLyricNoiseToken(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  if (!/[A-Za-zÄÖÜäöüß]/.test(clean)) return true;
  if (/^(?:pp+|mp|mf|ff+|sfz?|fz|rfz?|cresc\.?|dim\.?|rit\.?|accel\.?|fine|dc|ds|al)$/i.test(clean)) {
    return true;
  }
  return false;
}

export interface DetectLyricsOptions {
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
  language?: LyricOcrLanguage;
  deadlineMs?: number;
}

/**
 * Fast CV-only pre-scan (no Tesseract OCR): detects the outer lyric search band AND subdivides it into text rows.
 */
export function detectLyricBandsAndRowsForSystems(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  options: DetectLyricsOptions = {}
): Record<string, LyricSearchBand> {
  if (systems.length === 0) return {};
  const ordered = [...systems].sort(
    (a, b) => (a.leftTopY + a.rightTopY) / 2 - (b.leftTopY + b.rightTopY) / 2
  );
  const noteheads = options.noteheads ?? [];
  const rests = options.rests ?? [];
  const harmonies = options.harmonies ?? [];
  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const resolvedSearchBands: Record<string, LyricSearchBand> = Object.create(null);
  const lowerGrandStaffIds = getGrandStaffLowerSystemIds(ordered);

  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    const sys = ordered[sIdx];
    if (!sys?.id || UNSAFE_KEYS.has(sys.id)) continue;
    const manualBand =
      options.searchBands && Object.prototype.hasOwnProperty.call(options.searchBands, sys.id)
        ? options.searchBands[sys.id]
        : undefined;
    if (sys.lyricsEnabled === false) continue;

    const nextSys = sIdx + 1 < ordered.length ? ordered[sIdx + 1] : null;
    const { band, clusters } = detectBandAndRowsForSystem(
      bin,
      width,
      height,
      sys,
      nextSys,
      noteheads,
      rests,
      harmonies,
      {
        clefs: options.clefs,
        keyBoxes: options.keyBoxes,
        timeSignature: options.timeSignature,
        timeSignatures: options.timeSignatures,
        barlines: options.barlines,
        beams: options.beams,
        arcs: options.arcs,
        chordSearchBands: options.chordSearchBands,
        manualBand,
      }
    );
    const isAutoLowerGrandStaff =
      sys.lyricsEnabled === undefined && lowerGrandStaffIds.has(sys.id) && !manualBand;
    if (isAutoLowerGrandStaff && clusters.length === 0 && (band.rows?.length ?? 0) === 0) {
      continue;
    }
    resolvedSearchBands[sys.id] = band;
  }

  return resolvedSearchBands;
}

export async function detectLyricsForSystems(
  bin: Uint8Array,
  width: number,
  height: number,
  systems: GuidedStaffSystem[],
  options: DetectLyricsOptions = {}
): Promise<{
  lyrics: GuidedLyricItem[];
  scannedClusters: number;
  verseCount: number;
  resolvedSearchBands: Record<string, LyricSearchBand>;
}> {
  if (systems.length === 0) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands: {},
    };
  }

  const safeLanguage = normalizeOcrLanguage(options.language);
  const deadlineMs = options.deadlineMs;
  const ordered = [...systems].sort(
    (a, b) => (a.leftTopY + a.rightTopY) / 2 - (b.leftTopY + b.rightTopY) / 2
  );

  const noteheads = options.noteheads ?? [];
  const rests = options.rests ?? [];
  const harmonies = options.harmonies ?? [];
  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const resolvedSearchBands: Record<string, LyricSearchBand> = Object.create(null);
  const clustersBySystem = new Map<string, LyricRowCluster[]>();
  const lowerGrandStaffIds = getGrandStaffLowerSystemIds(ordered);
  let totalClusters = 0;

  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    const sys = ordered[sIdx];
    if (!sys?.id || UNSAFE_KEYS.has(sys.id)) continue;
    const manualBand =
      options.searchBands && Object.prototype.hasOwnProperty.call(options.searchBands, sys.id)
        ? options.searchBands[sys.id]
        : undefined;
    if (sys.lyricsEnabled === false) continue;

    const nextSys = sIdx + 1 < ordered.length ? ordered[sIdx + 1] : null;
    const { band, clusters } = detectBandAndRowsForSystem(
      bin,
      width,
      height,
      sys,
      nextSys,
      noteheads,
      rests,
      harmonies,
      {
        clefs: options.clefs,
        keyBoxes: options.keyBoxes,
        timeSignature: options.timeSignature,
        timeSignatures: options.timeSignatures,
        barlines: options.barlines,
        beams: options.beams,
        arcs: options.arcs,
        chordSearchBands: options.chordSearchBands,
        manualBand,
      }
    );
    const isAutoLowerGrandStaff =
      sys.lyricsEnabled === undefined && lowerGrandStaffIds.has(sys.id) && !manualBand;
    if (isAutoLowerGrandStaff && clusters.length === 0 && (band.rows?.length ?? 0) === 0) {
      continue;
    }
    resolvedSearchBands[sys.id] = band;
    clustersBySystem.set(sys.id, clusters);
    totalClusters += clusters.length;
  }

  if (totalClusters === 0 || (deadlineMs !== undefined && Date.now() >= deadlineMs)) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands,
    };
  }

  const worker = await getSharedOcrWorker(safeLanguage, { logTag: 'lyric-ocr' });
  if (!worker) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands,
    };
  }

  const tesseract = await import('tesseract.js');
  // Do NOT restrict LSTM with tessedit_char_whitelist; explicitly clear any whitelist from prior OCR stages.
  await worker.configure({
    tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_LINE),
    preserve_interword_spaces: '0',
    tessedit_char_whitelist: '',
  });
  const lyrics: GuidedLyricItem[] = [];
  let scannedClusters = 0;
  let totalRescues = 0;
  let maxVerseSeen = 0;

  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    if (deadlineMs !== undefined && Date.now() >= deadlineMs) break;
    const sys = ordered[sIdx];
    const avgGap = getSystemAvgGap(sys);
    const band = resolvedSearchBands[sys.id];
    const clusters = clustersBySystem.get(sys.id) ?? [];
    if (!band || band.bottomY <= band.topY + 6 || clusters.length === 0) continue;

    const slots = getLyricNoteSlotsForSystem(sys.id, noteheads, avgGap);
    const bandRows = band.rows ?? [];

    let autoVerseCursor = 1;
    for (let rIdx = 0; rIdx < clusters.length; rIdx++) {
      if (deadlineMs !== undefined && Date.now() >= deadlineMs) break;
      const row = clusters[rIdx];
      let rowRescues = 0;
      const matchedBandRow =
        bandRows.find((rb) => row.yMid >= rb.yTop - 4 && row.yMid <= rb.yBottom + 4) ??
        bandRows[rIdx];

      const rowId = matchedBandRow?.id ?? `lrow-${sys.id}-${rIdx + 1}`;
      let rowVerses =
        matchedBandRow?.verses && matchedBandRow.verses.length > 0
          ? [...matchedBandRow.verses]
          : [autoVerseCursor];
      const rowRepeats = matchedBandRow?.repeats ? [...matchedBandRow.repeats] : [];
      let rowVerse = rowVerses[0] ?? autoVerseCursor;
      const rowItems: GuidedLyricItem[] = [];

      // Pass 1: Full-line LSTM recognition on clean component-isolated row image
      interface MappedLineWord {
        text: string;
        conf: number;
        x0: number;
        x1: number;
      }
      interface LineSyllableCandidate {
        text: string;
        hasTrailingDash: boolean;
        extend: boolean;
        conf: number;
        x0: number;
        x1: number;
        y0: number;
        y1: number;
        tokIdx: number | null;
      }

      const lineWords: MappedLineWord[] = [];
      const lineRender = renderCleanRowToPngBuffer(bin, width, height, row, avgGap);
      if (lineRender) {
        try {
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_LINE),
            preserve_interword_spaces: '0',
            tessedit_char_whitelist: '',
          });
          const remainingMs =
            deadlineMs !== undefined ? Math.max(1500, Math.min(8000, deadlineMs - Date.now())) : 8000;
          const lineRes = await worker.recognize(
            lineRender.buffer,
            {},
            { blocks: true },
            remainingMs
          );
          for (const blk of lineRes.data.blocks ?? []) {
            for (const par of blk.paragraphs ?? []) {
              for (const ln of par.lines ?? []) {
                for (const w of ln.words ?? []) {
                  const wText = normalizeLyricToken(w.text ?? '');
                  if (!wText || !w.bbox) continue;
                  lineWords.push({
                    text: wText,
                    conf: Number(w.confidence ?? 0),
                    x0: Math.round(w.bbox.x0 / lineRender.scale - lineRender.pad + lineRender.rowX0),
                    x1: Math.round(w.bbox.x1 / lineRender.scale - lineRender.pad + lineRender.rowX0),
                  });
                }
              }
            }
          }
        } catch {
          // Fallback to per-token word OCR below
        }
      }

      lineWords.sort((a, b) => a.x0 - b.x0);

      // Mark dash hints detected directly by standalone `-` line OCR words
      for (const lw of lineWords) {
        if (/^-+$/.test(lw.text)) {
          const wMidX = (lw.x0 + lw.x1) / 2;
          for (let ti = 0; ti < row.tokens.length; ti++) {
            const left = row.tokens[ti];
            const right = ti + 1 < row.tokens.length ? row.tokens[ti + 1] : null;
            if (
              wMidX >= left.box.x1 - 3 &&
              (!right || wMidX <= right.box.x0 + 3) &&
              lw.x0 - left.box.x1 <= avgGap * 2.5
            ) {
              left.hasDashAfter = true;
              break;
            }
          }
        }
      }

      // Split each OCR line word on whitespace & hyphens (keeping punctuation attached)
      // and assign each resulting syllable AT MOST ONCE to an overlapping CV token (1:1 left-to-right).
      const usedTokenIndices = new Set<number>();
      const candidates: LineSyllableCandidate[] = [];

      const nonDashLineWords = lineWords.filter((lw) => !/^-+$/.test(lw.text));
      for (const lw of nonDashLineWords) {
        const parts = splitLyricTextIntoSyllables(lw.text);
        if (parts.length === 0) continue;

        const overlappingTokIdxs: number[] = [];
        for (let ti = 0; ti < row.tokens.length; ti++) {
          if (usedTokenIndices.has(ti)) continue;
          const tok = row.tokens[ti];
          const overlap = Math.min(lw.x1, tok.box.x1 + 2) - Math.max(lw.x0, tok.box.x0 - 2);
          if (overlap >= Math.min(4, (tok.box.x1 - tok.box.x0 + 1) * 0.35)) {
            overlappingTokIdxs.push(ti);
          }
        }

        const totalChars = Math.max(
          1,
          parts.reduce((acc, p) => acc + Math.max(1, p.text.length), 0)
        );
        const wordSpan = Math.max(parts.length * 8, lw.x1 - lw.x0);
        let cursorX = lw.x0;

        // Compute proportional fallback spans inside [lw.x0, lw.x1]
        const partSpans = parts.map((p) => {
          const share = Math.max(1, p.text.length) / totalChars;
          const pw = Math.max(6, wordSpan * share);
          const x0 = Math.round(cursorX);
          const x1 = Math.round(cursorX + pw);
          cursorX += pw;
          return { x0, x1 };
        });

        if (parts.length === overlappingTokIdxs.length) {
          // Exact 1:1 correspondence: keep exact CV token positions & attach split syllable once each
          for (let pi = 0; pi < parts.length; pi++) {
            const ti = overlappingTokIdxs[pi];
            const tok = row.tokens[ti];
            usedTokenIndices.add(ti);
            candidates.push({
              text: parts[pi].text,
              hasTrailingDash: parts[pi].hasTrailingDash || tok.hasDashAfter,
              extend: parts[pi].extend || tok.hasExtenderAfter,
              conf: lw.conf,
              x0: tok.box.x0,
              x1: tok.box.x1,
              y0: tok.box.y0,
              y1: tok.box.y1,
              tokIdx: ti,
            });
          }
        } else if (overlappingTokIdxs.length > 0) {
          // Monotonic 1:1 assignment: match each syllable at most once to the closest remaining token
          let tokCursor = 0;
          for (let pi = 0; pi < parts.length; pi++) {
            const remainingParts = parts.length - pi - 1;
            const maxTokCursor = overlappingTokIdxs.length - remainingParts;
            let chosenCursor = -1;

            if (tokCursor < overlappingTokIdxs.length) {
              const partMid = (partSpans[pi].x0 + partSpans[pi].x1) / 2;
              const upperBound = Math.max(tokCursor + 1, maxTokCursor);
              let bestDist = Infinity;
              for (let c = tokCursor; c < upperBound; c++) {
                const t = row.tokens[overlappingTokIdxs[c]];
                const tMid = (t.box.x0 + t.box.x1) / 2;
                const d = Math.abs(tMid - partMid);
                if (d < bestDist) {
                  bestDist = d;
                  chosenCursor = c;
                }
              }
            }

            if (chosenCursor >= 0) {
              const ti = overlappingTokIdxs[chosenCursor];
              const tok = row.tokens[ti];
              usedTokenIndices.add(ti);
              tokCursor = chosenCursor + 1;
              candidates.push({
                text: parts[pi].text,
                hasTrailingDash: parts[pi].hasTrailingDash || tok.hasDashAfter,
                extend: parts[pi].extend || tok.hasExtenderAfter,
                conf: lw.conf,
                x0: tok.box.x0,
                x1: tok.box.x1,
                y0: tok.box.y0,
                y1: tok.box.y1,
                tokIdx: ti,
              });
            } else {
              // Extra syllable read by line OCR without a separate CV token: keep proportional span once
              candidates.push({
                text: parts[pi].text,
                hasTrailingDash: parts[pi].hasTrailingDash,
                extend: parts[pi].extend,
                conf: lw.conf,
                x0: partSpans[pi].x0,
                x1: partSpans[pi].x1,
                y0: row.y0,
                y1: row.y1,
                tokIdx: null,
              });
            }
          }
        } else {
          // No overlapping CV token: emit each split part once at its proportional line X position
          for (let pi = 0; pi < parts.length; pi++) {
            candidates.push({
              text: parts[pi].text,
              hasTrailingDash: parts[pi].hasTrailingDash,
              extend: parts[pi].extend,
              conf: lw.conf,
              x0: partSpans[pi].x0,
              x1: partSpans[pi].x1,
              y0: row.y0,
              y1: row.y1,
              tokIdx: null,
            });
          }
        }
      }

      // Pass 2a: Rescue OCR (PSM.SINGLE_WORD) for CV tokens that received NO syllable from Pass 1
      for (let tIdx = 0; tIdx < row.tokens.length; tIdx++) {
        if (usedTokenIndices.has(tIdx)) continue;
        if (
          rowRescues >= MAX_LYRIC_RESCUES_PER_ROW ||
          totalRescues >= MAX_LYRIC_TOTAL_RESCUES ||
          (deadlineMs !== undefined && Date.now() >= deadlineMs)
        ) {
          break;
        }
        const tok = row.tokens[tIdx];
        scannedClusters++;
        rowRescues++;
        totalRescues++;
        try {
          const bh = tok.box.y1 - tok.box.y0 + 1;
          const rescueScale = Math.max(2, Math.min(4, Math.round(42 / Math.max(6, bh))));
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
            preserve_interword_spaces: '0',
            tessedit_char_whitelist: '',
          });
          const wordPng = cropTokenToPngBuffer(bin, width, height, tok.box, 14, rescueScale);
          const remainingMs =
            deadlineMs !== undefined ? Math.max(1500, Math.min(5000, deadlineMs - Date.now())) : 5000;
          const wordRes = await worker.recognize(wordPng, undefined, undefined, remainingMs);
          const wordConf = Number(wordRes.data.confidence ?? 0);
          const cleaned = cleanSingleWordOcrArtifact(
            wordRes.data.text ?? '',
            tok.box,
            avgGap
          );
          const parts = splitLyricTextIntoSyllables(cleaned);
          const firstPart = parts[0];
          const usable =
            Boolean(firstPart) &&
            (/^\d+[.):]$/.test(firstPart.text) || !isNonLyricNoiseToken(firstPart.text));
          if (usable && wordConf >= 18) {
            usedTokenIndices.add(tIdx);
            candidates.push({
              text: firstPart.text,
              hasTrailingDash: firstPart.hasTrailingDash || tok.hasDashAfter,
              extend: firstPart.extend || tok.hasExtenderAfter,
              conf: wordConf,
              x0: tok.box.x0,
              x1: tok.box.x1,
              y0: tok.box.y0,
              y1: tok.box.y1,
              tokIdx: tIdx,
            });
          }
        } catch {
          // Ignore single token rescue failure
        }
      }

      // Pass 2b: Rescue OCR for low-confidence Pass 1 candidates that map to a clean single CV token
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        scannedClusters++;
        const cleanedLineText = cleanSingleWordOcrArtifact(
          cand.text,
          { x0: cand.x0, y0: cand.y0, x1: cand.x1, y1: cand.y1, inkCount: 0 },
          avgGap
        );
        cand.text = cleanedLineText;
        const needsRescue =
          cand.tokIdx !== null &&
          (!cand.text ||
            cand.conf < 52 ||
            (!/^\d+[.):]$/.test(cand.text) && isNonLyricNoiseToken(cand.text)));
        if (!needsRescue || cand.tokIdx === null) continue;
        if (
          rowRescues >= MAX_LYRIC_RESCUES_PER_ROW ||
          totalRescues >= MAX_LYRIC_TOTAL_RESCUES ||
          (deadlineMs !== undefined && Date.now() >= deadlineMs)
        ) {
          continue;
        }
        rowRescues++;
        totalRescues++;
        try {
          const tok = row.tokens[cand.tokIdx];
          const bh = tok.box.y1 - tok.box.y0 + 1;
          const rescueScale = Math.max(2, Math.min(4, Math.round(42 / Math.max(6, bh))));
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
            preserve_interword_spaces: '0',
            tessedit_char_whitelist: '',
          });
          const wordPng = cropTokenToPngBuffer(bin, width, height, tok.box, 14, rescueScale);
          const remainingMs =
            deadlineMs !== undefined ? Math.max(1500, Math.min(5000, deadlineMs - Date.now())) : 5000;
          const wordRes = await worker.recognize(wordPng, undefined, undefined, remainingMs);
          const wordConf = Number(wordRes.data.confidence ?? 0);
          const wordCleaned = cleanSingleWordOcrArtifact(wordRes.data.text ?? '', tok.box, avgGap);
          const wordParts = splitLyricTextIntoSyllables(wordCleaned);
          const firstWordPart = wordParts[0];
          const lineUsable =
            Boolean(cand.text) &&
            (/^\d+[.):]$/.test(cand.text) || !isNonLyricNoiseToken(cand.text));
          const wordUsable =
            Boolean(firstWordPart) &&
            (/^\d+[.):]$/.test(firstWordPart.text) || !isNonLyricNoiseToken(firstWordPart.text));
          if (wordUsable && (!lineUsable || wordConf >= cand.conf)) {
            cand.text = firstWordPart.text;
            cand.hasTrailingDash = cand.hasTrailingDash || firstWordPart.hasTrailingDash || tok.hasDashAfter;
            cand.extend = cand.extend || firstWordPart.extend || tok.hasExtenderAfter;
            cand.conf = wordConf;
          }
        } catch {
          // Keep Pass 1 syllable
        }
      }

      // Sort strictly left-to-right and build final unique LyricItems for this row
      candidates.sort((a, b) => a.x0 - b.x0);
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        let text = cand.text.trim();
        if (!text || cand.conf < 18) continue;

        // Detect leading standalone verse number like "1." / "2." / "3)"
        const verseTagMatch = text.match(/^(\d+)[.):]$/);
        if (rowItems.length === 0 && ci <= 1 && verseTagMatch) {
          const vNum = Number.parseInt(verseTagMatch[1], 10);
          if (Number.isFinite(vNum) && vNum >= 1 && vNum <= 16) {
            rowVerse = vNum;
            rowVerses = [vNum];
            continue;
          }
        }

        // Or verse prefix directly attached to first syllable ("2.grünst" / "2. grünst")
        if (rowItems.length === 0 && ci <= 1) {
          const attachedVerse = text.match(/^(\d+)[.):]\s*(.+)$/);
          if (attachedVerse) {
            const vNum = Number.parseInt(attachedVerse[1], 10);
            if (Number.isFinite(vNum) && vNum >= 1 && vNum <= 16) {
              rowVerse = vNum;
              rowVerses = [vNum];
              text = attachedVerse[2].trim();
            }
          }
        }

        const hasTrailingDash = cand.hasTrailingDash || text.endsWith('-');
        const hasExtender = cand.extend || text.endsWith('_');
        const coreText = text.replace(/^[-_]+/, '').replace(/[-_]+$/, '').trim();
        if (isNonLyricNoiseToken(coreText)) continue;

        const syllabic: LyricSyllabic = hasTrailingDash ? 'begin' : 'single';
        rowItems.push({
          id: `lyr-${sys.id}-v${rowVerse}-${rIdx}-${ci}-${cand.x0}`,
          systemId: sys.id,
          rowId,
          verse: rowVerse,
          verses: rowVerses,
          repeats: rowRepeats.length > 0 ? rowRepeats : undefined,
          rowLabel: formatLyricRowLabel(rowVerses, rowRepeats, matchedBandRow?.label),
          x: cand.x0,
          y: cand.y0,
          width: Math.max(12, cand.x1 - cand.x0),
          height: Math.max(12, cand.y1 - cand.y0),
          rawText: formatLyricRawText(coreText, syllabic, hasExtender),
          displayText: formatLyricDisplayText(coreText, syllabic, hasExtender),
          syllabic,
          text: coreText,
          extend: hasExtender || undefined,
          anchorNoteId: undefined,
          confidence: Math.round(cand.conf),
          source: 'ocr',
        });
      }

      // Assign notehead slots strictly 1:1 left-to-right (each note slot receives at most one syllable per row)
      if (rowItems.length > 0 && slots.length > 0) {
        rowItems.sort((a, b) => a.x - b.x);
        const usedSlotIndices = new Set<number>();
        let minSlotIdx = 0;
        for (const item of rowItems) {
          const cx = item.x + item.width / 2;
          let bestIdx = -1;
          let bestDist = avgGap * 6.0;
          for (let si = minSlotIdx; si < slots.length; si++) {
            if (usedSlotIndices.has(si)) continue;
            const d = Math.abs(slots[si].x - cx);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = si;
            }
          }
          // Fallback check slightly earlier unused slots only if nothing forward matched
          if (bestIdx < 0) {
            for (let si = 0; si < minSlotIdx; si++) {
              if (usedSlotIndices.has(si)) continue;
              const d = Math.abs(slots[si].x - cx);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = si;
              }
            }
          }
          if (bestIdx >= 0) {
            usedSlotIndices.add(bestIdx);
            item.anchorNoteId = slots[bestIdx].anchorNoteId;
            if (bestIdx >= minSlotIdx) minSlotIdx = bestIdx + 1;
          }
        }
      }

      if (rowItems.length > 0) {
        const avgRowConf =
          rowItems.reduce((s, it) => s + (it.confidence ?? 0), 0) / rowItems.length;
        const maxWordLen = Math.max(...rowItems.map((it) => it.text.length));
        const bottomY = Math.max(sys.leftBottomY, sys.rightBottomY);
        const isTopNoiseRow =
          row.yMid < bottomY + avgGap * 3.6 &&
          rowItems.length <= 3 &&
          maxWordLen <= 2 &&
          avgRowConf < 65;
        if (isTopNoiseRow) {
          if (band.rows) {
            band.rows = band.rows.filter((rb) => rb.id !== rowId);
            if (band.rows.length > 0) {
              band.topY = Math.max(band.topY, band.rows[0].yTop - 2);
            }
          }
          continue;
        }
        if (matchedBandRow && matchedBandRow.verses.length <= 1) {
          matchedBandRow.verses = rowVerses;
        }
        const rowLabel = formatLyricRowLabel(rowVerses, rowRepeats, matchedBandRow?.label);
        const resolved = resolveRowSyllabics(rowItems);
        for (const item of resolved) {
          item.verse = rowVerse;
          item.verses = rowVerses;
          item.repeats = rowRepeats.length > 0 ? rowRepeats : undefined;
          item.rowLabel = rowLabel;
          lyrics.push(item);
        }
        if (rowVerse > maxVerseSeen) maxVerseSeen = rowVerse;
        autoVerseCursor = Math.max(autoVerseCursor + 1, rowVerse + 1);
      }
    }
  }

  return {
    lyrics,
    scannedClusters,
    verseCount: maxVerseSeen,
    resolvedSearchBands,
  };
}
