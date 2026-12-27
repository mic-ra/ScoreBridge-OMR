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

function encodePngBufferToBmp24(pngBuffer) {
  const png = PNG.sync.read(pngBuffer);
  const { width, height, data } = png;
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowStride * height;
  const fileSize = 54 + pixelDataSize;
  const bmp = Buffer.alloc(fileSize);

  // BITMAPFILEHEADER (14 bytes)
  bmp.write('BM', 0, 'ascii');
  bmp.writeUInt32LE(fileSize, 2);
  bmp.writeUInt32LE(0, 6);
  bmp.writeUInt32LE(54, 10);

  // BITMAPINFOHEADER (40 bytes)
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(0, 30);
  bmp.writeUInt32LE(pixelDataSize, 34);
  bmp.writeInt32LE(2835, 38);
  bmp.writeInt32LE(2835, 42);
  bmp.writeUInt32LE(0, 46);
  bmp.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const dstRowOffset = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcY * width + x) * 4;
      const dstIdx = dstRowOffset + x * 3;
      const alpha = data[srcIdx + 3] / 255;
      // Composite onto #060a1f background so no transparent black fringes appear
      const r = Math.round(data[srcIdx] * alpha + 6 * (1 - alpha));
      const g = Math.round(data[srcIdx + 1] * alpha + 10 * (1 - alpha));
      const b = Math.round(data[srcIdx + 2] * alpha + 31 * (1 - alpha));
      bmp[dstIdx] = b;
      bmp[dstIdx + 1] = g;
      bmp[dstIdx + 2] = r;
    }
  }

  return bmp;
}

function buildPortableSplashSvg(appVersion) {
  const cleanVer = String(appVersion || '2.5.0').trim().replace(/^v/i, '');
  const versionText = `v${cleanVer} (portable)`;
  const logoSvg = `<svg viewBox="0 0 725 725" width="64" height="64" x="32" y="34">
    <path fill="#ffff00" d="M 130,0 C 58.498993,0 0,58.498993 0,130 v 31.1875 H 60.000003 V 130 c 0,-39.298877 30.70112,-69.999997 69.999997,-69.999997 h 31.1875 V 0 Z M 563.8125,0 V 60.000003 H 595 c 39.29888,0 70,30.70112 70,69.999997 v 31.1875 h 60 V 130 C 725,58.498993 666.50101,0 595,0 Z M 0,563.8125 V 595 c 0,71.50101 58.498993,130 130,130 h 31.1875 V 665 H 130 C 90.701123,665 60.000003,634.29888 60.000003,595 v -31.1875 z m 665,0 V 595 c 0,39.29888 -30.70112,70 -70,70 h -31.1875 v 60 H 595 c 71.50101,0 130,-58.49899 130,-130 v -31.1875 z" />
    <g transform="translate(-76.153687,-76.153687)">
      <path fill="#0ceefe" d="m 477.72986,465.93689 -82.07226,77.99024 c -0.002,0.002 -0.004,0.0137 -0.004,0.0137 v 28.05991 a 8.2154514,8.2154514 112.5 0 1 -2.40625,5.8092 l -0.19178,0.19178 c -11.9354,11.9354 -15.25612,8.79378 -14.69999,-7.97876 0.29039,-8.75823 -1.07185,-17.29877 -4.26253,-25.21497 -14.5669,-36.14104 -61.79551,-46.49121 -105.48437,-23.11914 -43.68853,23.3719 -69.87067,72.76402 -52.72656,107.75586 10.75605,21.9535 29.13733,40.0747 49.06836,48.83789 41.52687,18.06343 90.3876,8.72027 128.15039,-13.9961 73.55206,-53.86138 84.80731,-120.99934 84.63281,-198.34375 -4e-5,-0.01 -9.1e-4,-0.009 -0.004,-0.006 z" />
      <rect fill="#0ceefe" stroke="#ff0000" stroke-width="0.711795" width="113.23007" height="105.94585" x="545.80267" y="779.25739" rx="0.0063759699" transform="matrix(0.72490238,-0.68885161,0,1,0,0)" />
      <path fill="#0ceefe" d="m 395.65564,216.10291 v 152.63281 l 82.07422,-77.99023 c 57.22995,-54.84807 98.44339,-48.34874 130.8919,-21.74476 30.10356,24.68139 28.62056,36.10281 3.25849,36.10218 -33.13708,0 -60,26.86292 -60,60 0,33.13708 26.86292,60 60,60 33.13708,0 60,-26.86292 60,-60 -0.003,-1.11661 -0.0366,-2.23294 -0.10156,-3.34766 0,-76.48877 -131.568,-290.207393 -276.12305,-145.65234 z" />
    </g>
  </svg>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="460" height="200" viewBox="0 0 460 200">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050824"/>
      <stop offset="60%" stop-color="#091130"/>
      <stop offset="100%" stop-color="#070d23"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0ceefe"/>
      <stop offset="70%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#ffff00"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="460" height="200" fill="url(#bgGrad)"/>
  <rect x="0.5" y="0.5" width="459" height="199" fill="none" stroke="#334155" stroke-width="1"/>
  ${logoSvg}
  <text x="114" y="64" fill="#0ceefe" font-family="Segoe UI, Arial, Liberation Sans, DejaVu Sans, sans-serif" font-size="24" font-weight="700">ScoreBridge OMR</text>
  <text x="114" y="88" fill="#94a3b8" font-family="Segoe UI, Arial, Liberation Sans, DejaVu Sans, sans-serif" font-size="14" font-weight="600">${versionText}</text>
  <text x="32" y="142" fill="#e2e8f0" font-family="Segoe UI, Arial, Liberation Sans, DejaVu Sans, sans-serif" font-size="13">Unpacking portable runtime &amp; tuning the staff lines...</text>
  <rect x="32" y="158" width="396" height="6" rx="3" fill="#1e293b"/>
  <rect x="32" y="158" width="140" height="6" rx="3" fill="url(#accentBar)"/>
</svg>`;
}

const repoRoot = path.resolve(import.meta.dirname, '..');
const resourcesDir = path.join(repoRoot, 'electron-resources');
const publicDir = path.join(repoRoot, 'public');
fs.mkdirSync(resourcesDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
const appVersion = String(pkgJson.version || '2.5.0').replace(/^v/i, '');

const svgPath = path.join(resourcesDir, 'icon.svg');
let renderSvgSize = null;
let ResvgClass = null;

if (fs.existsSync(svgPath)) {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    ResvgClass = Resvg;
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

// Generate 24-bit BMP splash banner for electron-builder portable SFX extraction
let portableSplashPngBuffer;
if (ResvgClass) {
  const splashSvg = buildPortableSplashSvg(appVersion);
  const resvg = new ResvgClass(splashSvg, {
    fitTo: { mode: 'width', value: 460 },
    font: { loadSystemFonts: true },
  });
  portableSplashPngBuffer = Buffer.from(resvg.render().asPng());
} else {
  const fallbackSplash = new PNG({ width: 460, height: 200 });
  for (let i = 0; i < fallbackSplash.data.length; i += 4) {
    fallbackSplash.data[i] = 6;
    fallbackSplash.data[i + 1] = 10;
    fallbackSplash.data[i + 2] = 31;
    fallbackSplash.data[i + 3] = 255;
  }
  portableSplashPngBuffer = PNG.sync.write(fallbackSplash);
}
fs.writeFileSync(
  path.join(resourcesDir, 'portable-splash.bmp'),
  encodePngBufferToBmp24(portableSplashPngBuffer)
);

console.log(
  `Successfully generated icon.png, icon.ico, and portable-splash.bmp (v${appVersion})`
);
