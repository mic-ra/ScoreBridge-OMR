import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';
import { Resvg } from '@resvg/resvg-js';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BENCHMARK_DIR = path.join(REPO_ROOT, 'benchmarks', 'baseline');
const FIXTURES_DIR = path.join(BENCHMARK_DIR, 'fixtures');
const BINS_DIR = path.join(BENCHMARK_DIR, 'bins');
const SNAPSHOTS_DIR = path.join(BENCHMARK_DIR, 'snapshots');
const MANIFEST_PATH = path.join(BENCHMARK_DIR, 'manifest.json');
const TIMINGS_PATH = path.join(BENCHMARK_DIR, 'timings.json');

const ARGS = new Set(process.argv.slice(2));
const VERIFY_ONLY = ARGS.has('--verify');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function mulMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function arcToSvgCommands(cx, cy, rx, ry, rotationRad, startAngle, endAngle, anticlockwise, moveFirst) {
  if (rx <= 0 || ry <= 0) return '';
  let delta = endAngle - startAngle;
  if (!anticlockwise) {
    while (delta < 0) delta += Math.PI * 2;
    if (delta > Math.PI * 2) delta = delta % (Math.PI * 2) || Math.PI * 2;
  } else {
    while (delta > 0) delta -= Math.PI * 2;
    if (delta < -Math.PI * 2) delta = -(Math.abs(delta) % (Math.PI * 2) || Math.PI * 2);
  }
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);
  const pt = (ang) => {
    const lx = rx * Math.cos(ang);
    const ly = ry * Math.sin(ang);
    return [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];
  };
  const rotDeg = (rotationRad * 180) / Math.PI;
  const [sx, sy] = pt(startAngle);
  let out = `${moveFirst ? 'M' : 'L'} ${sx.toFixed(3)} ${sy.toFixed(3)} `;
  if (Math.abs(delta) >= Math.PI * 2 - 1e-4) {
    const mid = startAngle + Math.PI;
    const [mx, my] = pt(mid);
    const [ex, ey] = pt(startAngle + (anticlockwise ? -Math.PI * 1.999 : Math.PI * 1.999));
    const sweep = anticlockwise ? 0 : 1;
    out += `A ${rx.toFixed(3)} ${ry.toFixed(3)} ${rotDeg.toFixed(3)} 0 ${sweep} ${mx.toFixed(3)} ${my.toFixed(3)} `;
    out += `A ${rx.toFixed(3)} ${ry.toFixed(3)} ${rotDeg.toFixed(3)} 0 ${sweep} ${ex.toFixed(3)} ${ey.toFixed(3)} Z `;
    return out;
  }
  const [ex, ey] = pt(endAngle);
  const largeArc = Math.abs(delta) > Math.PI ? 1 : 0;
  const sweep = delta >= 0 ? 1 : 0;
  out += `A ${rx.toFixed(3)} ${ry.toFixed(3)} ${rotDeg.toFixed(3)} ${largeArc} ${sweep} ${ex.toFixed(3)} ${ey.toFixed(3)} `;
  return out;
}

class SvgPath2D {
  constructor(init) {
    this._d = typeof init === 'string' ? init : init instanceof SvgPath2D ? init._d : '';
    this._hasMove = this._d.length > 0;
  }
  moveTo(x, y) {
    this._d += `M ${x.toFixed(3)} ${y.toFixed(3)} `;
    this._hasMove = true;
  }
  lineTo(x, y) {
    this._d += `${this._hasMove ? 'L' : 'M'} ${x.toFixed(3)} ${y.toFixed(3)} `;
    this._hasMove = true;
  }
  bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
    this._d += `C ${cp1x.toFixed(3)} ${cp1y.toFixed(3)} ${cp2x.toFixed(3)} ${cp2y.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)} `;
    this._hasMove = true;
  }
  quadraticCurveTo(cpx, cpy, x, y) {
    this._d += `Q ${cpx.toFixed(3)} ${cpy.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)} `;
    this._hasMove = true;
  }
  rect(x, y, w, h) {
    this._d += `M ${x.toFixed(3)} ${y.toFixed(3)} h ${w.toFixed(3)} v ${h.toFixed(3)} h ${(-w).toFixed(3)} Z `;
    this._hasMove = true;
  }
  arc(x, y, r, startAngle, endAngle, anticlockwise = false) {
    this._d += arcToSvgCommands(x, y, r, r, 0, startAngle, endAngle, anticlockwise, !this._hasMove);
    this._hasMove = true;
  }
  ellipse(x, y, rx, ry, rotation, startAngle, endAngle, anticlockwise = false) {
    this._d += arcToSvgCommands(
      x,
      y,
      rx,
      ry,
      rotation,
      startAngle,
      endAngle,
      anticlockwise,
      !this._hasMove
    );
    this._hasMove = true;
  }
  closePath() {
    this._d += 'Z ';
  }
  addPath(other) {
    if (other instanceof SvgPath2D && other._d) {
      this._d += other._d;
      this._hasMove = true;
    }
  }
}

function parseCanvasFont(fontStr) {
  const raw = String(fontStr || '12px sans-serif');
  const bold = /\bbold\b/i.test(raw) ? 'bold' : 'normal';
  const italic = /\bitalic\b/i.test(raw) ? 'italic' : 'normal';
  const sizeMatch = raw.match(/(\d+(?:\.\d+)?)px/i);
  const fontSize = sizeMatch ? Number(sizeMatch[1]) : 12;
  const familyMatch = raw.replace(/\b(bold|italic|normal)\b/gi, '').replace(/\d+(?:\.\d+)?px/i, '').trim();
  const fontFamily = familyMatch || 'sans-serif';
  return { fontWeight: bold, fontStyle: italic, fontSize, fontFamily };
}

function createSvgCanvas(width, height) {
  const elements = [];
  const stack = [];
  let currentPath = new SvgPath2D();
  let state = {
    matrix: [1, 0, 0, 1, 0, 0],
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    globalAlpha: 1,
    fillRule: 'nonzero',
    font: '10px sans-serif',
    textAlign: 'left',
  };

  const matrixAttr = (m = state.matrix) =>
    `matrix(${m[0].toFixed(5)} ${m[1].toFixed(5)} ${m[2].toFixed(5)} ${m[3].toFixed(5)} ${m[4].toFixed(3)} ${m[5].toFixed(3)})`;

  const canvas = {
    width,
    height,
    getContext() {
      return ctx;
    },
    toSvg() {
      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">\n${elements.join('\n')}\n</svg>`;
    },
    toPngBuffer() {
      const resvg = new Resvg(canvas.toSvg(), {
        fitTo: { mode: 'width', value: canvas.width },
        font: { loadSystemFonts: true },
      });
      return Buffer.from(resvg.render().asPng());
    },
    toDataURL() {
      return `data:image/png;base64,${canvas.toPngBuffer().toString('base64')}`;
    },
  };

  const ctx = {
    canvas,
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = typeof v === 'string' ? v : '#000000'; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = typeof v === 'string' ? v : '#000000'; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = Number(v) || 1; },
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = v || 'butt'; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = v || 'miter'; },
    get miterLimit() { return state.miterLimit; },
    set miterLimit(v) { state.miterLimit = Number(v) || 10; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = Number.isFinite(Number(v)) ? Number(v) : 1; },
    get fillRule() { return state.fillRule; },
    set fillRule(v) { state.fillRule = v || 'nonzero'; },
    get font() { return state.font; },
    set font(v) { state.font = v || '10px sans-serif'; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v || 'left'; },
    get mozCurrentTransform() { return [...state.matrix]; },
    set mozCurrentTransform(m) { if (Array.isArray(m) && m.length === 6) state.matrix = [...m]; },
    globalCompositeOperation: 'source-over',
    lineDashOffset: 0,
    filter: 'none',

    save() {
      stack.push({ ...state, matrix: [...state.matrix] });
    },
    restore() {
      const prev = stack.pop();
      if (prev) state = prev;
    },
    translate(x, y) {
      state.matrix = mulMatrix(state.matrix, [1, 0, 0, 1, x, y]);
    },
    rotate(rad) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      state.matrix = mulMatrix(state.matrix, [c, s, -s, c, 0, 0]);
    },
    scale(sx, sy) {
      state.matrix = mulMatrix(state.matrix, [sx, 0, 0, sy, 0, 0]);
    },
    transform(a, b, c, d, e, f) {
      state.matrix = mulMatrix(state.matrix, [a, b, c, d, e, f]);
    },
    setTransform(a, b, c, d, e, f) {
      if (typeof a === 'object' && a !== null) {
        state.matrix = [a.a, a.b, a.c, a.d, a.e, a.f];
      } else {
        state.matrix = [a, b, c, d, e, f];
      }
    },
    resetTransform() {
      state.matrix = [1, 0, 0, 1, 0, 0];
    },
    getTransform() {
      const [a, b, c, d, e, f] = state.matrix;
      return { a, b, c, d, e, f };
    },
    setLineDash() {},
    getLineDash() { return []; },

    beginPath() {
      currentPath = new SvgPath2D();
    },
    moveTo(x, y) { currentPath.moveTo(x, y); },
    lineTo(x, y) { currentPath.lineTo(x, y); },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { currentPath.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y); },
    quadraticCurveTo(cpx, cpy, x, y) { currentPath.quadraticCurveTo(cpx, cpy, x, y); },
    rect(x, y, w, h) { currentPath.rect(x, y, w, h); },
    arc(x, y, r, s, e, ac) { currentPath.arc(x, y, r, s, e, ac); },
    ellipse(x, y, rx, ry, rot, s, e, ac) { currentPath.ellipse(x, y, rx, ry, rot, s, e, ac); },
    closePath() { currentPath.closePath(); },
    clip() {},

    fill(pathOrRule, maybeRule) {
      const p = pathOrRule instanceof SvgPath2D ? pathOrRule : currentPath;
      const rule =
        typeof pathOrRule === 'string'
          ? pathOrRule
          : typeof maybeRule === 'string'
            ? maybeRule
            : state.fillRule;
      if (!p._d) return;
      elements.push(
        `<path d="${p._d.trim()}" fill="${escapeXml(state.fillStyle)}" fill-opacity="${state.globalAlpha}" fill-rule="${rule === 'evenodd' ? 'evenodd' : 'nonzero'}" stroke="none" transform="${matrixAttr()}"/>`
      );
    },
    stroke(pathArg) {
      const p = pathArg instanceof SvgPath2D ? pathArg : currentPath;
      if (!p._d) return;
      elements.push(
        `<path d="${p._d.trim()}" fill="none" stroke="${escapeXml(state.strokeStyle)}" stroke-opacity="${state.globalAlpha}" stroke-width="${state.lineWidth}" stroke-linecap="${state.lineCap}" stroke-linejoin="${state.lineJoin}" transform="${matrixAttr()}"/>`
      );
    },
    fillRect(x, y, w, h) {
      elements.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${escapeXml(state.fillStyle)}" fill-opacity="${state.globalAlpha}" transform="${matrixAttr()}"/>`
      );
    },
    strokeRect(x, y, w, h) {
      elements.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${escapeXml(state.strokeStyle)}" stroke-width="${state.lineWidth}" transform="${matrixAttr()}"/>`
      );
    },
    clearRect(x, y, w, h) {
      elements.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff" transform="${matrixAttr()}"/>`);
    },
    fillText(text, x, y) {
      const { fontWeight, fontStyle, fontSize, fontFamily } = parseCanvasFont(state.font);
      const anchor = state.textAlign === 'center' ? 'middle' : state.textAlign === 'right' ? 'end' : 'start';
      elements.push(
        `<text x="${x}" y="${y}" fill="${escapeXml(state.fillStyle)}" fill-opacity="${state.globalAlpha}" font-family="${escapeXml(fontFamily)}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" text-anchor="${anchor}" transform="${matrixAttr()}">${escapeXml(text)}</text>`
      );
    },
    strokeText() {},
    measureText(text) {
      const { fontSize } = parseCanvasFont(state.font);
      return { width: String(text).length * fontSize * 0.55 };
    },
  };

  return canvas;
}

/**
 * Builds a deterministic 2-page PDF (A4 595x842 pt) with vector music notation
 * representing multi-staff choral/piano scores (staves, barlines, clefs, key/time
 * signatures, noteheads, stacked chords, ledger lines, beams, augmentation dots,
 * rests, ties/slurs, local accidentals, and lyric rows).
 */
function buildRepresentativeMultiPagePdf() {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const toPdfY = (yTopDown) => PAGE_H - yTopDown;

  function drawStaff(ops, x, topY, width, gap = 6.0) {
    ops.push('0.07 0.09 0.15 RG 0.8 w');
    for (let i = 0; i < 5; i++) {
      const y = toPdfY(topY + i * gap);
      ops.push(`${x.toFixed(2)} ${y.toFixed(2)} m ${(x + width).toFixed(2)} ${y.toFixed(2)} l S`);
    }
    // Left barline
    ops.push(`${x.toFixed(2)} ${toPdfY(topY).toFixed(2)} m ${x.toFixed(2)} ${toPdfY(topY + 4 * gap).toFixed(2)} l S`);
  }

  function drawVectorTrebleClef(ops, x, topY, gap = 6.0) {
    const cx = x + 10;
    const gLineY = toPdfY(topY + 3 * gap);
    ops.push('0.07 0.09 0.15 RG 0.07 0.09 0.15 rg 1.35 w');
    // Vertical spine + curl
    ops.push(`${(cx + 1).toFixed(2)} ${toPdfY(topY - 6).toFixed(2)} m ${(cx + 1).toFixed(2)} ${toPdfY(topY + 5.2 * gap).toFixed(2)} l S`);
    // Upper loop
    ops.push(
      `${(cx + 1).toFixed(2)} ${toPdfY(topY - 6).toFixed(2)} m ` +
      `${(cx + 7).toFixed(2)} ${toPdfY(topY - 2).toFixed(2)} ${(cx + 7).toFixed(2)} ${toPdfY(topY + 1.2 * gap).toFixed(2)} ${(cx - 3).toFixed(2)} ${toPdfY(topY + 2.2 * gap).toFixed(2)} c S`
    );
    // Lower G-scroll
    ops.push(
      `${(cx - 3).toFixed(2)} ${toPdfY(topY + 2.2 * gap).toFixed(2)} m ` +
      `${(cx - 8).toFixed(2)} ${toPdfY(topY + 3.2 * gap).toFixed(2)} ${(cx + 8).toFixed(2)} ${toPdfY(topY + 4.3 * gap).toFixed(2)} ${(cx + 5).toFixed(2)} ${(gLineY - 2).toFixed(2)} c ` +
      `${(cx + 2).toFixed(2)} ${(gLineY + 5).toFixed(2)} ${(cx - 3).toFixed(2)} ${(gLineY + 2).toFixed(2)} ${(cx + 1).toFixed(2)} ${(gLineY - 1).toFixed(2)} c S`
    );
  }

  function drawVectorBassClef(ops, x, topY, gap = 6.0) {
    const cx = x + 9;
    const fLineY = toPdfY(topY + gap);
    ops.push('0.07 0.09 0.15 RG 0.07 0.09 0.15 rg 1.5 w');
    // Main C-curve
    ops.push(
      `${(cx - 2).toFixed(2)} ${(fLineY + 2).toFixed(2)} m ` +
      `${(cx + 7).toFixed(2)} ${(fLineY + 7).toFixed(2)} ${(cx + 9).toFixed(2)} ${(fLineY - 8).toFixed(2)} ${(cx - 3).toFixed(2)} ${(fLineY - 14).toFixed(2)} c S`
    );
    // Ball + two dots straddling F line
    drawCircleFill(ops, cx - 1, topY + gap, 2.2);
    drawCircleFill(ops, cx + 10, topY + 0.5 * gap, 1.3);
    drawCircleFill(ops, cx + 10, topY + 1.5 * gap, 1.3);
  }

  function drawSharp(ops, cx, cyTopDown, scale = 1.0) {
    const dx = 2.6 * scale;
    const h = 7.2 * scale;
    ops.push('0.07 0.09 0.15 RG 0.9 w');
    ops.push(`${(cx - 1.5 * scale).toFixed(2)} ${toPdfY(cyTopDown - h).toFixed(2)} m ${(cx - 1.5 * scale).toFixed(2)} ${toPdfY(cyTopDown + h).toFixed(2)} l S`);
    ops.push(`${(cx + 1.5 * scale).toFixed(2)} ${toPdfY(cyTopDown - h).toFixed(2)} m ${(cx + 1.5 * scale).toFixed(2)} ${toPdfY(cyTopDown + h).toFixed(2)} l S`);
    ops.push('1.6 w');
    ops.push(`${(cx - dx - 1).toFixed(2)} ${toPdfY(cyTopDown - 1.6 * scale).toFixed(2)} m ${(cx + dx + 1).toFixed(2)} ${toPdfY(cyTopDown - 2.6 * scale).toFixed(2)} l S`);
    ops.push(`${(cx - dx - 1).toFixed(2)} ${toPdfY(cyTopDown + 2.6 * scale).toFixed(2)} m ${(cx + dx + 1).toFixed(2)} ${toPdfY(cyTopDown + 1.6 * scale).toFixed(2)} l S`);
  }

  function drawNatural(ops, cx, cyTopDown, scale = 1.0) {
    ops.push('0.07 0.09 0.15 RG 0.85 w');
    ops.push(`${(cx - 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown - 7 * scale).toFixed(2)} m ${(cx - 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown + 3.5 * scale).toFixed(2)} l S`);
    ops.push(`${(cx + 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown - 3.5 * scale).toFixed(2)} m ${(cx + 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown + 7 * scale).toFixed(2)} l S`);
    ops.push('1.5 w');
    ops.push(`${(cx - 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown - 2 * scale).toFixed(2)} m ${(cx + 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown - 2.8 * scale).toFixed(2)} l S`);
    ops.push(`${(cx - 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown + 2.8 * scale).toFixed(2)} m ${(cx + 1.7 * scale).toFixed(2)} ${toPdfY(cyTopDown + 2 * scale).toFixed(2)} l S`);
  }

  function drawCircleFill(ops, cx, cyTopDown, r) {
    const k = 0.5523 * r;
    const cy = toPdfY(cyTopDown);
    ops.push('0.07 0.09 0.15 rg');
    ops.push(
      `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ` +
      `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
      `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
      `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
      `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c f`
    );
  }

  function drawNotehead(ops, cx, cyTopDown, hollow = false, rx = 3.7, ry = 2.6) {
    const cy = toPdfY(cyTopDown);
    const cos = Math.cos(-0.28);
    const sin = Math.sin(-0.28);
    const k = 0.5523;
    const tx = (lx, ly) => (cx + lx * cos - ly * sin).toFixed(2);
    const ty = (lx, ly) => (cy + lx * sin + ly * cos).toFixed(2);
    const path =
      `${tx(rx, 0)} ${ty(rx, 0)} m ` +
      `${tx(rx, ry * k)} ${ty(rx, ry * k)} ${tx(rx * k, ry)} ${ty(rx * k, ry)} ${tx(0, ry)} ${ty(0, ry)} c ` +
      `${tx(-rx * k, ry)} ${ty(-rx * k, ry)} ${tx(-rx, ry * k)} ${ty(-rx, ry * k)} ${tx(-rx, 0)} ${ty(-rx, 0)} c ` +
      `${tx(-rx, -ry * k)} ${ty(-rx, -ry * k)} ${tx(-rx * k, -ry)} ${ty(-rx * k, -ry)} ${tx(0, -ry)} ${ty(0, -ry)} c ` +
      `${tx(rx * k, -ry)} ${ty(rx * k, -ry)} ${tx(rx, -ry * k)} ${ty(rx, -ry * k)} ${tx(rx, 0)} ${ty(rx, 0)} c`;
    if (hollow) {
      ops.push('0.07 0.09 0.15 RG 1.25 w');
      ops.push(`${path} S`);
    } else {
      ops.push('0.07 0.09 0.15 rg');
      ops.push(`${path} f`);
    }
  }

  function drawQuarterRest(ops, x, topY, gap = 6.0) {
    const y0 = topY + gap * 0.6;
    ops.push('0.07 0.09 0.15 RG 1.35 w');
    ops.push(
      `${(x - 1.5).toFixed(2)} ${toPdfY(y0).toFixed(2)} m ` +
      `${(x + 2.5).toFixed(2)} ${toPdfY(y0 + gap * 0.7).toFixed(2)} l ` +
      `${(x - 2.2).toFixed(2)} ${toPdfY(y0 + gap * 1.4).toFixed(2)} l ` +
      `${(x + 2.2).toFixed(2)} ${toPdfY(y0 + gap * 2.1).toFixed(2)} l ` +
      `${(x - 1.0).toFixed(2)} ${toPdfY(y0 + gap * 2.7).toFixed(2)} l S`
    );
  }

  function drawHalfRest(ops, x, topY, gap = 6.0) {
    const rectBottomTopDown = topY + 2 * gap;
    const h = gap * 0.48;
    ops.push('0.07 0.09 0.15 rg');
    ops.push(`${(x - 3.6).toFixed(2)} ${toPdfY(rectBottomTopDown).toFixed(2)} 7.2 ${h.toFixed(2)} re f`);
  }

  function drawSlur(ops, x1, y1TopDown, x2, y2TopDown, arch = -10) {
    const mx = (x1 + x2) / 2;
    const my = (y1TopDown + y2TopDown) / 2 + arch;
    ops.push('0.07 0.09 0.15 RG 1.1 w');
    ops.push(
      `${x1.toFixed(2)} ${toPdfY(y1TopDown).toFixed(2)} m ` +
      `${(x1 + (mx - x1) * 0.5).toFixed(2)} ${toPdfY(my).toFixed(2)} ` +
      `${(x2 - (x2 - mx) * 0.5).toFixed(2)} ${toPdfY(my).toFixed(2)} ` +
      `${x2.toFixed(2)} ${toPdfY(y2TopDown).toFixed(2)} c S`
    );
  }

  function drawTimeSig(ops, x, topY, numStr, denStr, gap = 6.0) {
    ops.push('0.07 0.09 0.15 rg');
    ops.push(`BT /F2 13 Tf ${x.toFixed(2)} ${toPdfY(topY + gap * 1.8).toFixed(2)} Td (${numStr}) Tj ET`);
    ops.push(`BT /F2 13 Tf ${x.toFixed(2)} ${toPdfY(topY + gap * 3.8).toFixed(2)} Td (${denStr}) Tj ET`);
  }

  function drawBarline(ops, x, topY, bottomY, width = 0.85) {
    ops.push(`0.07 0.09 0.15 RG ${width.toFixed(2)} w`);
    ops.push(`${x.toFixed(2)} ${toPdfY(topY).toFixed(2)} m ${x.toFixed(2)} ${toPdfY(bottomY).toFixed(2)} l S`);
  }

  function drawStaffMusic(ops, staffSpec) {
    const {
      x,
      topY,
      width,
      clef,
      keySharps,
      timeNum,
      timeDen,
      gap = 6.0,
      lyrics = [],
    } = staffSpec;

    drawStaff(ops, x, topY, width, gap);
    if (clef === 'bass') {
      drawVectorBassClef(ops, x + 4, topY, gap);
    } else {
      drawVectorTrebleClef(ops, x + 4, topY, gap);
    }

    let cursorX = x + 28;
    for (const step of keySharps) {
      drawSharp(ops, cursorX, topY + 4 * gap - step * (gap / 2), 0.9);
      cursorX += 7;
    }
    drawTimeSig(ops, cursorX + 2, topY, timeNum, timeDen, gap);
    cursorX += 20;

    const usableW = x + width - cursorX - 10;
    const measureW = usableW / 4;
    const noteY = (pos) => topY + 4 * gap - pos * (gap / 2);

    // Measure 1: stacked chord half-note + quarter + quarter with sharp & dot
    {
      const m0 = cursorX;
      const nx1 = m0 + 16;
      // Stacked chord (pos 1 & 3, hollow)
      drawNotehead(ops, nx1, noteY(1), true);
      drawNotehead(ops, nx1, noteY(3), true);
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      ops.push(`${(nx1 + 3.4).toFixed(2)} ${toPdfY(noteY(1)).toFixed(2)} m ${(nx1 + 3.4).toFixed(2)} ${toPdfY(noteY(3) - 18).toFixed(2)} l S`);

      // Local sharp + dotted quarter
      const nx2 = m0 + measureW * 0.48;
      drawSharp(ops, nx2 - 9, noteY(4), 0.85);
      drawNotehead(ops, nx2, noteY(4), false);
      drawCircleFill(ops, nx2 + 6.5, noteY(4) - 1, 1.3);
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      ops.push(`${(nx2 - 3.3).toFixed(2)} ${toPdfY(noteY(4)).toFixed(2)} m ${(nx2 - 3.3).toFixed(2)} ${toPdfY(noteY(4) + 18).toFixed(2)} l S`);

      // Eighth note with ledger line C4 (pos -2)
      const nx3 = m0 + measureW * 0.78;
      ops.push('0.07 0.09 0.15 RG 0.85 w');
      ops.push(`${(nx3 - 8.5).toFixed(2)} ${toPdfY(noteY(-2)).toFixed(2)} m ${(nx3 + 8.5).toFixed(2)} ${toPdfY(noteY(-2)).toFixed(2)} l S`);
      drawNotehead(ops, nx3, noteY(-2), false);
      ops.push('0.95 w');
      ops.push(`${(nx3 + 3.3).toFixed(2)} ${toPdfY(noteY(-2)).toFixed(2)} m ${(nx3 + 3.3).toFixed(2)} ${toPdfY(noteY(-2) - 18).toFixed(2)} l S`);
      drawBarline(ops, m0 + measureW, topY, topY + 4 * gap);
    }

    // Measure 2: 4 beamed eighth notes + slur
    {
      const m1 = cursorX + measureW;
      const positions = [2, 3, 4, 5];
      const xs = positions.map((_, idx) => m1 + 14 + idx * ((measureW - 24) / 3));
      const stemTopY = topY - 12;
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      positions.forEach((p, idx) => {
        const nx = xs[idx];
        const ny = noteY(p);
        drawNotehead(ops, nx, ny, false);
        ops.push(`${(nx + 3.3).toFixed(2)} ${toPdfY(ny).toFixed(2)} m ${(nx + 3.3).toFixed(2)} ${toPdfY(stemTopY).toFixed(2)} l S`);
      });
      // Thick beam (filled rect so span stays solid & crisp)
      ops.push('0.07 0.09 0.15 rg');
      ops.push(`${(xs[0] + 2.8).toFixed(2)} ${toPdfY(stemTopY + 1.5).toFixed(2)} ${(xs[3] - xs[0] + 1.1).toFixed(2)} 3.0 re f`);
      drawSlur(ops, xs[0], noteY(2) + 6, xs[3], noteY(5) + 6, 9);
      drawBarline(ops, m1 + measureW, topY, topY + 4 * gap);
    }

    // Measure 3: quarter + quarter rest + local natural on high A5 (pos 10 with ledger line)
    {
      const m2 = cursorX + measureW * 2;
      const nx1 = m2 + 16;
      drawNotehead(ops, nx1, noteY(3), false);
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      ops.push(`${(nx1 + 3.3).toFixed(2)} ${toPdfY(noteY(3)).toFixed(2)} m ${(nx1 + 3.3).toFixed(2)} ${toPdfY(noteY(3) - 18).toFixed(2)} l S`);

      drawQuarterRest(ops, m2 + measureW * 0.44, topY, gap);

      const nx2 = m2 + measureW * 0.72;
      drawNatural(ops, nx2 - 10, noteY(10), 0.85);
      ops.push('0.07 0.09 0.15 RG 0.85 w');
      ops.push(`${(nx2 - 8.5).toFixed(2)} ${toPdfY(noteY(10)).toFixed(2)} m ${(nx2 + 8.5).toFixed(2)} ${toPdfY(noteY(10)).toFixed(2)} l S`);
      drawNotehead(ops, nx2, noteY(10), false);
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      ops.push(`${(nx2 - 3.3).toFixed(2)} ${toPdfY(noteY(10)).toFixed(2)} m ${(nx2 - 3.3).toFixed(2)} ${toPdfY(noteY(10) + 18).toFixed(2)} l S`);
      drawBarline(ops, m2 + measureW, topY, topY + 4 * gap);
    }

    // Measure 4: half note + half rest + final double barline
    {
      const m3 = cursorX + measureW * 3;
      const nx1 = m3 + 18;
      drawNotehead(ops, nx1, noteY(2), true);
      ops.push('0.07 0.09 0.15 RG 0.95 w');
      ops.push(`${(nx1 + 3.3).toFixed(2)} ${toPdfY(noteY(2)).toFixed(2)} m ${(nx1 + 3.3).toFixed(2)} ${toPdfY(noteY(2) - 18).toFixed(2)} l S`);

      drawHalfRest(ops, m3 + measureW * 0.62, topY, gap);
      drawBarline(ops, m3 + measureW - 3.5, topY, topY + 4 * gap, 0.85);
      drawBarline(ops, m3 + measureW, topY, topY + 4 * gap, 1.8);
    }

    if (lyrics.length > 0) {
      ops.push('0.07 0.09 0.15 rg');
      lyrics.forEach((syl, idx) => {
        const lx = cursorX + 12 + idx * ((usableW - 24) / lyrics.length);
        ops.push(`BT /F1 9.5 Tf ${lx.toFixed(2)} ${toPdfY(topY + 4 * gap + 19).toFixed(2)} Td (${syl}) Tj ET`);
      });
    }
  }

  function buildPageStream(pageIndex) {
    const ops = [];
    ops.push('0.07 0.09 0.15 rg');
    if (pageIndex === 0) {
      ops.push(`BT /F2 17 Tf 190 ${toPdfY(44).toFixed(2)} Td (Choral Suite in G Major - Page 1) Tj ET`);
      ops.push(`BT /F1 10 Tf 42 ${toPdfY(64).toFixed(2)} Td (Moderato) Tj ET`);
      // System 1: Grand-staff pair (Treble + Bass)
      drawStaffMusic(ops, {
        x: 42,
        topY: 110,
        width: 510,
        clef: 'treble',
        keySharps: [8],
        timeNum: '4',
        timeDen: '4',
        lyrics: ['Freu-', 'de,', 'schö-', 'ner', 'Göt-', 'ter-', 'fun-', 'ken'],
      });
      drawStaffMusic(ops, {
        x: 42,
        topY: 185,
        width: 510,
        clef: 'bass',
        keySharps: [6],
        timeNum: '4',
        timeDen: '4',
      });
      drawBarline(ops, 42, 110, 185 + 24, 1.2);
      // System 2: Second Grand-staff pair
      drawStaffMusic(ops, {
        x: 42,
        topY: 310,
        width: 510,
        clef: 'treble',
        keySharps: [8],
        timeNum: '4',
        timeDen: '4',
        lyrics: ['Toch-', 'ter', 'aus', 'E-', 'ly-', 'si-', 'um,', 'wir'],
      });
      drawStaffMusic(ops, {
        x: 42,
        topY: 385,
        width: 510,
        clef: 'bass',
        keySharps: [6],
        timeNum: '4',
        timeDen: '4',
      });
      drawBarline(ops, 42, 310, 385 + 24, 1.2);
    } else {
      ops.push(`BT /F2 15 Tf 210 ${toPdfY(44).toFixed(2)} Td (Choral Suite - Page 2) Tj ET`);
      drawStaffMusic(ops, {
        x: 42,
        topY: 110,
        width: 510,
        clef: 'treble',
        keySharps: [8],
        timeNum: '3',
        timeDen: '4',
        lyrics: ['be-', 'tre-', 'ten', 'feu-', 'er-', 'trun-', 'ken'],
      });
      drawStaffMusic(ops, {
        x: 42,
        topY: 220,
        width: 510,
        clef: 'treble',
        keySharps: [8],
        timeNum: '3',
        timeDen: '4',
        lyrics: ['Him-', 'mels-', 'li-', 'che,', 'dein', 'Hei-', 'lig-', 'tum'],
      });
    }
    return ops.join('\n');
  }

  const p1Stream = buildPageStream(0);
  const p2Stream = buildPageStream(1);

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 7 0 R >> endobj\n',
    '4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >> endobj\n',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    '6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n',
    `7 0 obj << /Length ${Buffer.byteLength(p1Stream, 'latin1')} >> stream\n${p1Stream}\nendstream endobj\n`,
    `8 0 obj << /Length ${Buffer.byteLength(p2Stream, 'latin1')} >> stream\n${p2Stream}\nendstream endobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}

async function rasterizeRepresentativePdfPages() {
  const previousPath2D = globalThis.Path2D;
  globalThis.Path2D = SvgPath2D;
  try {
    const pdfBytes = buildRepresentativeMultiPagePdf();
    const doc = await pdfjsLib.getDocument({
      data: pdfBytes,
      disableWorker: true,
      verbosity: 0,
    }).promise;

    const scale300Dpi = 300 / 72;
    const pages = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: scale300Dpi });
      const width = Math.round(viewport.width);
      const height = Math.round(viewport.height);
      const canvas = createSvgCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      pages.push({
        id: `pdf-choral-300dpi-p${pageNum}`,
        filename: `choral_300dpi_page_${pageNum}.png`,
        sourceKind: 'pdf-300dpi',
        pageNumber: pageNum,
        pageCount: doc.numPages,
        rawWidth: width,
        rawHeight: height,
        pngBuffer: canvas.toPngBuffer(),
      });
    }
    return pages;
  } finally {
    globalThis.Path2D = previousPath2D;
  }
}

async function loadTypeScriptOmrModules() {
  const cacheParent = path.join(REPO_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheParent, 'sb-omr-bench-'));
  const entryPath = path.join(tmpDir, 'omr-entry.ts');
  const bundlePath = path.join(tmpDir, 'omr-bundle.mjs');

  fs.writeFileSync(
    entryPath,
    [
      `export { initGuidedOmrSession, getOrCreateGuidedCachedSession, runGuidedStepDetection } from ${JSON.stringify(path.join(REPO_ROOT, 'src/omr/guidedClassicalOmr.ts'))};`,
      `export { detectLyricBandsAndRowsForSystems } from ${JSON.stringify(path.join(REPO_ROOT, 'src/omr/lyricOcr.ts'))};`,
      `export { runClassicalOfflineOmr } from ${JSON.stringify(path.join(REPO_ROOT, 'src/omr/classicalOmr.ts'))};`,
      `export { SAMPLE_SHEETS } from ${JSON.stringify(path.join(REPO_ROOT, 'src/utils/sampleSheets.ts'))};`,
    ].join('\n'),
    'utf-8'
  );

  await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    outfile: bundlePath,
    logLevel: 'silent',
  });

  const mod = await import(pathToFileURL(bundlePath).href);
  return {
    mod,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

function renderSampleSheetsInNode(sampleSheets) {
  const prevDocument = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') {
        throw new Error(`Unsupported mock DOM tag: ${tag}`);
      }
      return createSvgCanvas(1, 1);
    },
  };
  try {
    return sampleSheets.map((sheet) => {
      const dataUrl = sheet.renderToPngDataUrl();
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const pngBuffer = Buffer.from(b64, 'base64');
      return {
        id: sheet.id === 'ode' ? 'ode-an-die-freude' : sheet.id === 'menuett' ? 'menuett-g-dur' : sheet.id,
        filename: sheet.filename,
        sourceKind: 'sample-sheet',
        pngBuffer,
      };
    });
  } finally {
    globalThis.document = prevDocument;
  }
}

function jsonBytes(value) {
  return Buffer.byteLength(JSON.stringify(value), 'utf-8');
}

function sha256Json(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function runFixturePipeline(mod, fixture) {
  const stepTimings = {};
  const stepPayloads = {};

  const timed = (stepKey, fn) => {
    const t0 = performance.now();
    const res = fn();
    const durationMs = Number((performance.now() - t0).toFixed(3));
    stepTimings[stepKey] = durationMs;
    return res;
  };

  // 1. Preprocessing + Staff Systems ("staves")
  const initState = timed('staves', () =>
    mod.initGuidedOmrSession(fixture.pngBuffer, 'image/png', fixture.filename, {
      skipPreviewDataUrl: true,
    })
  );
  const cached = mod.getOrCreateGuidedCachedSession({ sessionId: initState.sessionId });
  const binGz = zlib.gzipSync(Buffer.from(cached.bin));

  let state = {
    ...initState,
    beams: initState.beams ?? [],
    rests: initState.rests ?? [],
    arcs: initState.arcs ?? [],
    ledgerLines: initState.ledgerLines ?? [],
    beamSpans: initState.beamSpans ?? [],
  };

  const stavesOut = {
    imageWidth: state.imageWidth,
    imageHeight: state.imageHeight,
    preprocessingInfo: state.preprocessingInfo,
    systems: state.systems,
  };
  stepPayloads.staves = { bytes: jsonBytes(stavesOut), count: state.systems.length, sha256: sha256Json(stavesOut) };

  const runStep = (targetStep) =>
    mod.runGuidedStepDetection({
      sessionId: state.sessionId,
      targetStep,
      systems: state.systems,
      barlines: state.barlines,
      noteheads: state.noteheads,
      beams: state.beams,
      rests: state.rests,
      arcs: state.arcs,
      clefs: state.clefs,
      keyFifths: state.keyFifths,
      keyBoxes: state.keyBoxes,
      timeSignature: state.timeSignature,
      timeSignatures: state.timeSignatures,
      ledgerLines: state.ledgerLines,
      beamSpans: state.beamSpans,
    });

  // 2. Barlines (omrStep 2)
  const barlinesPatch = timed('barlines', () => runStep(2));
  state = { ...state, ...barlinesPatch };
  stepPayloads.barlines = {
    bytes: jsonBytes(state.barlines),
    count: state.barlines.length,
    sha256: sha256Json(state.barlines),
  };

  // 3. Clefs (omrStep 3)
  const clefsPatch = timed('clefs', () => runStep(3));
  state = { ...state, ...clefsPatch };
  stepPayloads.clefs = {
    bytes: jsonBytes(state.clefs),
    count: state.clefs.length,
    sha256: sha256Json(state.clefs),
  };

  // 4. Key signatures (omrStep 4)
  const keyPatch = timed('keyBoxes', () => runStep(4));
  state = { ...state, ...keyPatch };
  const keyBoxesOut = { keyFifths: state.keyFifths, keyBoxes: state.keyBoxes };
  stepPayloads.keyBoxes = {
    bytes: jsonBytes(keyBoxesOut),
    count: state.keyBoxes.length,
    sha256: sha256Json(keyBoxesOut),
  };

  // 5. Time signatures (omrStep 5)
  const tsPatch = timed('timeSignatures', () => runStep(5));
  state = { ...state, ...tsPatch };
  const timeSigOut = { timeSignature: state.timeSignature, timeSignatures: state.timeSignatures ?? [] };
  stepPayloads.timeSignatures = {
    bytes: jsonBytes(timeSigOut),
    count: (state.timeSignatures ?? []).length,
    sha256: sha256Json(timeSigOut),
  };

  // 6. Noteheads + Ledger Lines + Beam Spans (omrStep 6)
  const nhPatch = timed('noteheads', () => runStep(6));
  state = { ...state, ...nhPatch };
  const step6Noteheads = structuredClone(state.noteheads);
  const step6LedgerLines = structuredClone(state.ledgerLines ?? []);
  const step6BeamSpans = structuredClone(state.beamSpans ?? []);
  stepTimings.ledgerLines = 0; // Produced in Step 6 pass alongside noteheads
  stepTimings.beamSpans = 0;   // Produced in Step 6 pass alongside noteheads
  stepPayloads.noteheads = {
    bytes: jsonBytes(step6Noteheads),
    count: step6Noteheads.length,
    sha256: sha256Json(step6Noteheads),
  };
  stepPayloads.ledgerLines = {
    bytes: jsonBytes(step6LedgerLines),
    count: step6LedgerLines.length,
    sha256: sha256Json(step6LedgerLines),
  };
  stepPayloads.beamSpans = {
    bytes: jsonBytes(step6BeamSpans),
    count: step6BeamSpans.length,
    sha256: sha256Json(step6BeamSpans),
  };

  // 7. Fills, Stems, Beams (omrStep 7) + Augmentation Dots (omrStep 8)
  const stemsPatch = timed('beams', () => runStep(7));
  state = { ...state, ...stemsPatch };
  const step7Noteheads = structuredClone(state.noteheads);
  const step7BeamSpans = structuredClone(state.beamSpans ?? []);
  const step7Beams = structuredClone(state.beams ?? []);

  const dotsPatch = timed('dots', () => runStep(8));
  state = { ...state, ...dotsPatch };
  const step8Noteheads = structuredClone(state.noteheads);

  const beamsOut = {
    beams: step7Beams,
    beamSpans: step7BeamSpans,
    noteheadsAfterStems: step7Noteheads,
    noteheadsAfterDots: step8Noteheads,
  };
  stepPayloads.beams = {
    bytes: jsonBytes(beamsOut),
    count: step7Beams.length,
    sha256: sha256Json(beamsOut),
  };

  // 8. Rests + Rest Dots (omrStep 9)
  const restsPatch = timed('rests', () => runStep(9));
  state = { ...state, ...restsPatch };
  stepPayloads.rests = {
    bytes: jsonBytes(state.rests),
    count: state.rests.length,
    sha256: sha256Json(state.rests),
  };

  // 9. Ties & Slurs (omrStep 10)
  const arcsPatch = timed('arcs', () => runStep(10));
  state = { ...state, ...arcsPatch };
  stepPayloads.arcs = {
    bytes: jsonBytes(state.arcs ?? []),
    count: (state.arcs ?? []).length,
    sha256: sha256Json(state.arcs ?? []),
  };

  // 10. Local Accidentals (omrStep 11)
  const accPatch = timed('accidentals', () => runStep(11));
  state = { ...state, ...accPatch };
  stepPayloads.accidentals = {
    bytes: jsonBytes(state.noteheads),
    count: state.noteheads.filter((n) => n.localAccidental !== 'none').length,
    sha256: sha256Json(state.noteheads),
  };

  // 11. Lyric Search Bands & Rows (Step 14 CV pre-scan)
  const lyricBands = timed('lyric-bands', () =>
    mod.detectLyricBandsAndRowsForSystems(cached.bin, cached.width, cached.height, state.systems, {
      clefs: state.clefs,
      keyBoxes: state.keyBoxes,
      timeSignature: state.timeSignature,
      timeSignatures: state.timeSignatures,
      barlines: state.barlines,
      noteheads: state.noteheads,
      beams: state.beams,
      rests: state.rests,
      arcs: state.arcs,
    })
  );
  // Normalize Object.create(null) to plain sorted object for deterministic serialization
  const plainLyricBands = {};
  for (const key of Object.keys(lyricBands).sort()) {
    plainLyricBands[key] = lyricBands[key];
  }
  stepPayloads['lyric-bands'] = {
    bytes: jsonBytes(plainLyricBands),
    count: Object.keys(plainLyricBands).length,
    sha256: sha256Json(plainLyricBands),
  };

  // 12. Single-shot Classical Offline OMR baseline (for Increment 5 consolidation)
  let classicalSingleShot = null;
  const tClassical0 = performance.now();
  try {
    const res = mod.runClassicalOfflineOmr(fixture.pngBuffer, 'image/png', {
      filename: fixture.filename,
    });
    const { musicXml: _musicXml, ...restResult } = res;
    classicalSingleShot = {
      ok: true,
      musicXmlBytes: Buffer.byteLength(_musicXml, 'utf-8'),
      musicXmlSha256: crypto.createHash('sha256').update(_musicXml).digest('hex'),
      result: restResult,
    };
  } catch (err) {
    classicalSingleShot = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  stepTimings.classicalSingleShot = Number((performance.now() - tClassical0).toFixed(3));
  stepPayloads.classicalSingleShot = {
    bytes: jsonBytes(classicalSingleShot),
    count: classicalSingleShot.ok ? classicalSingleShot.result.measures.length : 0,
    sha256: sha256Json(classicalSingleShot),
  };

  const snapshot = {
    fixtureId: fixture.id,
    filename: fixture.filename,
    sourceKind: fixture.sourceKind,
    inputPngSha256: crypto.createHash('sha256').update(fixture.pngBuffer).digest('hex'),
    inputPngBytes: fixture.pngBuffer.length,
    normalizedBinSha256: crypto.createHash('sha256').update(cached.bin).digest('hex'),
    steps: {
      staves: stavesOut,
      barlines: state.barlines,
      clefs: state.clefs,
      keyBoxes: keyBoxesOut,
      timeSignatures: timeSigOut,
      noteheads: step6Noteheads,
      ledgerLines: step6LedgerLines,
      beamSpans: step6BeamSpans,
      beams: beamsOut,
      rests: state.rests,
      arcs: state.arcs ?? [],
      accidentals: state.noteheads,
      'lyric-bands': plainLyricBands,
      classicalSingleShot,
    },
  };

  const totalDurationMs = Number(
    Object.values(stepTimings).reduce((acc, v) => acc + v, 0).toFixed(3)
  );

  return {
    snapshot,
    binGz,
    rawBin: cached.bin,
    metrics: {
      fixtureId: fixture.id,
      filename: fixture.filename,
      sourceKind: fixture.sourceKind,
      imageWidth: state.imageWidth,
      imageHeight: state.imageHeight,
      totalDurationMs,
      stepTimingsMs: stepTimings,
      stepPayloads,
      snapshotSha256: sha256Json(snapshot),
    },
  };
}

async function main() {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf-8'));
  const { mod, cleanup } = await loadTypeScriptOmrModules();

  try {
    const sampleFixtures = renderSampleSheetsInNode(mod.SAMPLE_SHEETS);
    const pdfFixtures = await rasterizeRepresentativePdfPages();
    const allFixtures = [...sampleFixtures, ...pdfFixtures];

    if (!VERIFY_ONLY) {
      fs.mkdirSync(FIXTURES_DIR, { recursive: true });
      fs.mkdirSync(BINS_DIR, { recursive: true });
      fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
    }

    const fixtureMetrics = [];
    const failures = [];

    for (const fixture of allFixtures) {
      const run = runFixturePipeline(mod, fixture);
      fixtureMetrics.push(run.metrics);

      const fixturePngPath = path.join(FIXTURES_DIR, `${fixture.id}.png`);
      const binGzPath = path.join(BINS_DIR, `${fixture.id}.bin.gz`);
      const snapshotPath = path.join(SNAPSHOTS_DIR, `${fixture.id}.json`);

      if (VERIFY_ONLY) {
        if (!fs.existsSync(snapshotPath) || !fs.existsSync(binGzPath)) {
          failures.push(`Missing baseline snapshot/bin for ${fixture.id}`);
          continue;
        }
        const expectedSnapshot = fs.readFileSync(snapshotPath, 'utf-8');
        const actualSnapshot = JSON.stringify(run.snapshot, null, 2) + '\n';
        if (actualSnapshot !== expectedSnapshot) {
          failures.push(`Snapshot mismatch for ${fixture.id}`);
        }
        const expectedBin = zlib.gunzipSync(fs.readFileSync(binGzPath));
        if (expectedBin.length !== run.rawBin.length || Buffer.compare(expectedBin, Buffer.from(run.rawBin)) !== 0) {
          failures.push(`Binary raster mismatch for ${fixture.id}`);
        }
      } else {
        fs.writeFileSync(fixturePngPath, fixture.pngBuffer);
        fs.writeFileSync(binGzPath, run.binGz);
        fs.writeFileSync(snapshotPath, JSON.stringify(run.snapshot, null, 2) + '\n', 'utf-8');
      }
    }

    if (VERIFY_ONLY) {
      if (failures.length > 0) {
        console.error('Golden-master verification FAILED:\n - ' + failures.join('\n - '));
        process.exit(1);
      }
      console.log(`Golden-master verification PASSED across ${allFixtures.length} fixtures (100% deterministic parity).`);
    } else {
      const deterministicManifest = {
        baselineVersion: String(pkgJson.version || '2.5.1'),
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        fixtures: fixtureMetrics.map((m) => ({
          fixtureId: m.fixtureId,
          filename: m.filename,
          sourceKind: m.sourceKind,
          imageWidth: m.imageWidth,
          imageHeight: m.imageHeight,
          snapshotSha256: m.snapshotSha256,
          stepPayloads: m.stepPayloads,
        })),
      };
      const timingsReport = {
        baselineVersion: String(pkgJson.version || '2.5.1'),
        capturedAt: new Date().toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        fixtures: fixtureMetrics.map((m) => ({
          fixtureId: m.fixtureId,
          totalDurationMs: m.totalDurationMs,
          stepTimingsMs: m.stepTimingsMs,
        })),
      };
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(deterministicManifest, null, 2) + '\n', 'utf-8');
      fs.writeFileSync(TIMINGS_PATH, JSON.stringify(timingsReport, null, 2) + '\n', 'utf-8');
      console.log(`Captured golden-master snapshots in ${path.relative(REPO_ROOT, BENCHMARK_DIR)}/`);
    }

    // Print concise summary table
    console.log('\nFixture Summary:');
    for (const m of fixtureMetrics) {
      const counts = Object.entries(m.stepPayloads)
        .map(([k, v]) => `${k}=${v.count}(${v.bytes}B/${m.stepTimingsMs[k]}ms)`)
        .join(', ');
      console.log(`- ${m.fixtureId} [${m.imageWidth}x${m.imageHeight}, total=${m.totalDurationMs}ms]: ${counts}`);
    }
  } finally {
    cleanup();
  }
}

await main();
