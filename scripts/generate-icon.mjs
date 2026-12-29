import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function blendPixel(png, x, y, r, g, b, alpha) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height || alpha <= 0) return;
  const idx = (y * png.width + x) * 4;
  const a = Math.max(0, Math.min(1, alpha));
  const curA = png.data[idx + 3] / 255;
  const outA = a + curA * (1 - a);
  if (outA <= 0) return;
  png.data[idx] = clampByte((r * a + png.data[idx] * curA * (1 - a)) / outA);
  png.data[idx + 1] = clampByte((g * a + png.data[idx + 1] * curA * (1 - a)) / outA);
  png.data[idx + 2] = clampByte((b * a + png.data[idx + 2] * curA * (1 - a)) / outA);
  png.data[idx + 3] = clampByte(outA * 255);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawRoundedRectBg(png, size) {
  const pad = Math.round(size * 0.04);
  const radius = size * 0.22;
  const minC = pad;
  const maxC = size - pad - 1;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.max(minC + radius, Math.min(maxC - radius, x));
      const cy = Math.max(minC + radius, Math.min(maxC - radius, y));
      const d = Math.hypot(x - cx, y - cy);
      if (d > radius + 1) continue;
      const edgeAlpha = d <= radius - 0.5 ? 1 : Math.max(0, Math.min(1, radius + 0.5 - d));

      const grad = (x * 0.4 + y * 0.6) / size;
      const r = 29 + grad * 18;
      const g = 78 + grad * 36;
      const b = 216 - grad * 28;
      blendPixel(png, x, y, r, g, b, edgeAlpha);
    }
  }
}

function drawStaffAndBeamedNotes(png, size) {
  const staffLeft = size * 0.16;
  const staffRight = size * 0.84;
  const staffCenterY = size * 0.56;
  const lineGap = size * 0.068;
  const lineHalfThickness = Math.max(1.2, size * 0.011);

  for (let lineIdx = -2; lineIdx <= 2; lineIdx++) {
    const ly = staffCenterY + lineIdx * lineGap;
    for (let y = Math.floor(ly - lineHalfThickness - 2); y <= Math.ceil(ly + lineHalfThickness + 2); y++) {
      for (let x = Math.floor(staffLeft - 2); x <= Math.ceil(staffRight + 2); x++) {
        const d = distToSegment(x, y, staffLeft, ly, staffRight, ly);
        if (d <= lineHalfThickness + 0.8) {
          const a = Math.max(0, Math.min(1, lineHalfThickness + 0.8 - d)) * 0.45;
          blendPixel(png, x, y, 255, 255, 255, a);
        }
      }
    }
  }

  const drawFilledEllipse = (cx, cy, rx, ry, angleRad) => {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const bound = Math.ceil(Math.max(rx, ry) + 3);
    for (let y = Math.floor(cy - bound); y <= Math.ceil(cy + bound); y++) {
      for (let x = Math.floor(cx - bound); x <= Math.ceil(cx + bound); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const u = (dx * cos + dy * sin) / rx;
        const v = (-dx * sin + dy * cos) / ry;
        const dist = Math.hypot(u, v);
        if (dist <= 1.08) {
          const a = dist <= 0.92 ? 1 : Math.max(0, Math.min(1, (1.08 - dist) / 0.16));
          blendPixel(png, x, y, 255, 255, 255, a);
        }
      }
    }
  };

  const drawThickLine = (x1, y1, x2, y2, halfWidth) => {
    const minX = Math.floor(Math.min(x1, x2) - halfWidth - 2);
    const maxX = Math.ceil(Math.max(x1, x2) + halfWidth + 2);
    const minY = Math.floor(Math.min(y1, y2) - halfWidth - 2);
    const maxY = Math.ceil(Math.max(y1, y2) + halfWidth + 2);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = distToSegment(x, y, x1, y1, x2, y2);
        if (d <= halfWidth + 0.8) {
          const a = Math.max(0, Math.min(1, halfWidth + 0.8 - d));
          blendPixel(png, x, y, 255, 255, 255, a);
        }
      }
    }
  };

  const n1x = size * 0.34;
  const n1y = staffCenterY + lineGap * 0.95;
  const n2x = size * 0.65;
  const n2y = staffCenterY - lineGap * 0.05;

  const rx = size * 0.095;
  const ry = size * 0.068;
  drawFilledEllipse(n1x, n1y, rx, ry, -0.35);
  drawFilledEllipse(n2x, n2y, rx, ry, -0.35);

  const stemHalfW = Math.max(1.8, size * 0.022);
  const s1x = n1x + rx * 0.72;
  const s2x = n2x + rx * 0.72;
  const beamTop1Y = size * 0.27;
  const beamTop2Y = size * 0.21;

  drawThickLine(s1x, n1y - ry * 0.1, s1x, beamTop1Y, stemHalfW);
  drawThickLine(s2x, n2y - ry * 0.1, s2x, beamTop2Y, stemHalfW);
  drawThickLine(s1x - stemHalfW * 0.4, beamTop1Y, s2x + stemHalfW * 0.4, beamTop2Y, size * 0.036);
}

function buildFallbackPngBuffer(size) {
  const png = new PNG({ width: size, height: size });
  png.data.fill(0);
  drawRoundedRectBg(png, size);
  drawStaffAndBeamedNotes(png, size);
  return PNG.sync.write(png);
}

function buildMultiPngIco(images) {
  const headerSize = 6;
  const entrySize = 16;
  const dirSize = headerSize + entrySize * images.length;
  const totalBytes = dirSize + images.reduce((sum, img) => sum + img.png.length, 0);
  const out = Buffer.alloc(totalBytes);

  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(1, 2);
  out.writeUInt16LE(images.length, 4);

  let dataOffset = dirSize;
  images.forEach((img, idx) => {
    const entryOffset = headerSize + idx * entrySize;
    const dim = img.size >= 256 ? 0 : img.size;
    out.writeUInt8(dim, entryOffset);
    out.writeUInt8(dim, entryOffset + 1);
    out.writeUInt8(0, entryOffset + 2);
    out.writeUInt8(0, entryOffset + 3);
    out.writeUInt16LE(1, entryOffset + 4);
    out.writeUInt16LE(32, entryOffset + 6);
    out.writeUInt32LE(img.png.length, entryOffset + 8);
    out.writeUInt32LE(dataOffset, entryOffset + 12);
    img.png.copy(out, dataOffset);
    dataOffset += img.png.length;
  });

  return out;
}

const repoRoot = path.resolve(import.meta.dirname, '..');
const resourcesDir = path.join(repoRoot, 'src-tauri', 'icons');
const publicDir = path.join(repoRoot, 'public');
fs.mkdirSync(resourcesDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
const appVersion = String(pkgJson.version || '3.1.0').replace(/^v/i, '');

const svgPath = path.join(resourcesDir, 'icon.svg');
let renderSvgSize = null;

if (fs.existsSync(svgPath)) {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const rawIconSvg = fs.readFileSync(svgPath, 'utf-8');
    renderSvgSize = (size) => {
      const resvg = new Resvg(rawIconSvg, { fitTo: { mode: 'width', value: size } });
      return Buffer.from(resvg.render().asPng());
    };
  } catch (err) {
    console.warn('Resvg load failed, using procedural fallback:', err?.message || err);
  }
}

const getPng = (size) => (renderSvgSize ? renderSvgSize(size) : buildFallbackPngBuffer(size));

const png256 = getPng(256);
const icoSizes = [16, 32, 48, 64, 128, 256].map((size) => ({
  size,
  png: size === 256 ? png256 : getPng(size),
}));

const icoBuffer = buildMultiPngIco(icoSizes);

fs.writeFileSync(path.join(resourcesDir, 'icon.png'), png256);
fs.writeFileSync(path.join(resourcesDir, 'icon.ico'), icoBuffer);
fs.writeFileSync(path.join(publicDir, 'icon-256.png'), png256);
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer);

console.log(
  `Successfully generated src-tauri/icons/{icon.png,icon.ico} and public/{icon-256.png,favicon.ico} (v${appVersion})`
);
