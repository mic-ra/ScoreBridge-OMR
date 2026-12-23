import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runClassicalOfflineOmr } from '../omr/classicalOmr.ts';
import {
  getOrCreateGuidedCachedSession,
  initGuidedOmrSession,
  runGuidedStepDetection,
} from '../omr/guidedClassicalOmr.ts';
import { detectInstrumentNamesForSystems } from '../omr/instrumentNameOcr.ts';
import { detectChordSymbolsForSystems } from '../omr/chordSymbolOcr.ts';
import { detectLyricsForSystems } from '../omr/lyricOcr.ts';
import { terminateSharedOcrWorkers } from '../omr/sharedOcrWorker.ts';
import { getLocalTessdataAvailability, normalizeOcrLanguage } from '../omr/tessdataResolver.ts';
import { buildFinalScoreFromGuided } from '../utils/guidedScoreBuilder.ts';
import type { ClefType, GuidedOmrSessionState, LyricOcrLanguage, UiLanguage } from '../types/omr.ts';

const execFileAsync = promisify(execFile);

const MAX_INPUT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_MUSICXML_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_RUNTIME_CONFIG_BYTES = 16 * 1024; // 16 KB
const MAX_MANIFEST_BYTES = 64 * 1024; // 64 KB
const MAX_IMAGE_DIM_PX = 12000;
const MAX_IMAGE_PIXELS = 40_000_000;
const STALE_OUT_DIR_MS = 5 * 60 * 1000; // 5 Minuten
const DEFAULT_DPI = 300;
const OCR_BUDGET_MS = 55_000;

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.pdf']);
const ALLOWED_CLEF_HINTS = new Set<ClefType | 'auto'>(['auto', 'treble', 'bass', 'alto']);
const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

interface RuntimeConfig {
  nodePath?: string;
  popplerPath?: string;
  tessdataDir?: string;
  tempRoot?: string;
  defaultLyricLang?: LyricOcrLanguage;
  uiLanguage?: UiLanguage;
}

interface CliOptions {
  check: boolean;
  cleanup: string;
  setUiLang: UiLanguage | '';
  input: string;
  clef: ClefType | 'auto';
  dpi: number;
  page: number;
  quantize: boolean;
  dynamics: boolean;
  ocr: boolean;
  lyricLang: LyricOcrLanguage;
}

function normalizeUiLanguage(raw: unknown): UiLanguage {
  return raw === 'de' ? 'de' : 'en';
}

function getScriptDir(): string {
  if (process.argv[1]) {
    try {
      return path.dirname(path.resolve(process.argv[1]));
    } catch {
      // Fallback below
    }
  }
  return process.cwd();
}

function writeJsonAndExit(payload: Record<string, unknown>, exitCode: number): never {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
  process.exit(exitCode);
}

function clampDpi(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(600, Math.max(72, Math.round(num)));
}

function clampPage(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.min(9999, Math.max(1, Math.round(num)));
}

function isSafeAbsoluteOrLocalPath(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('-')) return false;
  if (/(?:^|[\\/])\.\.(?:$|[\\/])/.test(trimmed)) return false;
  return true;
}

function isInsideDir(targetPath: string, baseDir: string): boolean {
  const normTarget = path.resolve(targetPath).replace(/\\/g, '/').toLowerCase();
  const normBase = path.resolve(baseDir).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return normTarget === normBase || normTarget.startsWith(`${normBase}/`);
}

function isAllowedBinaryPath(candidate: string, scriptDir: string): boolean {
  if (!isSafeAbsoluteOrLocalPath(candidate)) return false;
  const normLower = path.resolve(candidate).replace(/\\/g, '/').toLowerCase();
  // Explicitly reject untrusted download/temp folders
  if (/\/(downloads|temp|tmp)\//.test(normLower)) return false;

  const allowedRoots: string[] = [scriptDir];
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      allowedRoots.push(path.join(process.env.LOCALAPPDATA, 'Programs'));
      allowedRoots.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages'));
      allowedRoots.push(path.join(process.env.LOCALAPPDATA, 'ScoreBridgeOMR'));
    }
    if (process.env.ProgramFiles) allowedRoots.push(process.env.ProgramFiles);
    if (process.env['ProgramFiles(x86)']) allowedRoots.push(process.env['ProgramFiles(x86)']);
    allowedRoots.push('C:\\Program Files');
    allowedRoots.push('C:\\Program Files (x86)');
  } else {
    allowedRoots.push('/usr', '/opt', '/bin', '/sbin');
  }

  return allowedRoots.some((root) => isInsideDir(candidate, root));
}

function resolvePrivateTempRoot(scriptDir: string, runtimeCfg: RuntimeConfig): string {
  const candidates: string[] = [];
  if (runtimeCfg.tempRoot && isSafeAbsoluteOrLocalPath(runtimeCfg.tempRoot)) {
    const normLower = path.resolve(runtimeCfg.tempRoot).replace(/\\/g, '/').toLowerCase();
    if (!/\/downloads\//.test(normLower)) {
      candidates.push(path.resolve(runtimeCfg.tempRoot));
    }
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'ScoreBridgeOMR', 'tmp'));
  } else {
    candidates.push(path.join(os.tmpdir(), 'scorebridge-omr-tmp'));
  }
  candidates.push(path.join(scriptDir, 'tmp'));

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try {
        fs.chmodSync(dir, 0o700);
      } catch {
        // Windows ACLs handle user scoping.
      }
      const stat = fs.lstatSync(dir);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        return dir;
      }
    } catch {
      // Try next candidate
    }
  }
  return os.tmpdir();
}

function loadRuntimeConfig(scriptDir: string): RuntimeConfig {
  const cfgPath = path.join(scriptDir, 'runtime-config.json');
  try {
    const stat = fs.lstatSync(cfgPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_RUNTIME_CONFIG_BYTES) {
      return {};
    }
    const parsed = JSON.parse(
      fs.readFileSync(cfgPath, 'utf-8').replace(/^\uFEFF/, '')
    ) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cfg: RuntimeConfig = {};
    if (isSafeAbsoluteOrLocalPath(parsed.nodePath) && isAllowedBinaryPath(parsed.nodePath, scriptDir)) {
      cfg.nodePath = parsed.nodePath.trim();
    }
    if (
      isSafeAbsoluteOrLocalPath(parsed.popplerPath) &&
      isAllowedBinaryPath(parsed.popplerPath, scriptDir)
    ) {
      cfg.popplerPath = parsed.popplerPath.trim();
    }
    if (isSafeAbsoluteOrLocalPath(parsed.tessdataDir)) {
      cfg.tessdataDir = parsed.tessdataDir.trim();
    }
    if (isSafeAbsoluteOrLocalPath(parsed.tempRoot)) {
      cfg.tempRoot = parsed.tempRoot.trim();
    }
    if (parsed.defaultLyricLang !== undefined) {
      cfg.defaultLyricLang = normalizeOcrLanguage(parsed.defaultLyricLang);
    }
    if (parsed.uiLanguage !== undefined) {
      cfg.uiLanguage = normalizeUiLanguage(parsed.uiLanguage);
    }
    return cfg;
  } catch {
    return {};
  }
}

function saveRuntimeUiLanguage(scriptDir: string, nextLang: UiLanguage): void {
  const cfgPath = path.join(scriptDir, 'runtime-config.json');
  const existing: Record<string, unknown> = {};
  try {
    const stat = fs.lstatSync(cfgPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error('runtime-config.json is not a regular file.');
    }
    if (stat.size > MAX_RUNTIME_CONFIG_BYTES) {
      throw new Error('runtime-config.json exceeds size limit.');
    }
    const parsed = JSON.parse(
      fs.readFileSync(cfgPath, 'utf-8').replace(/^\uFEFF/, '')
    ) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        existing[k] = v;
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err;
    }
  }
  existing.uiLanguage = nextLang;
  const serialized = `${JSON.stringify(existing, null, 2)}\n`;
  if (Buffer.byteLength(serialized, 'utf-8') > MAX_RUNTIME_CONFIG_BYTES) {
    throw new Error('runtime-config.json exceeds size limit.');
  }
  const tmpPath = path.join(
    scriptDir,
    `runtime-config.${crypto.randomBytes(6).toString('hex')}.tmp`
  );
  try {
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
    fs.renameSync(tmpPath, cfgPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

function parseCliArgs(argv: string[], runtimeCfg: RuntimeConfig): CliOptions {
  const opts: CliOptions = {
    check: false,
    cleanup: '',
    setUiLang: '',
    input: '',
    clef: 'auto',
    dpi: DEFAULT_DPI,
    page: 1,
    quantize: true,
    dynamics: true,
    ocr: true,
    lyricLang: runtimeCfg.defaultLyricLang ?? 'deu+eng',
  };

  for (const arg of argv) {
    if (arg === '--check') {
      opts.check = true;
    } else if (arg.startsWith('--cleanup=')) {
      const val = arg.slice('--cleanup='.length);
      if (val.length <= 4096) opts.cleanup = val;
    } else if (arg.startsWith('--set-ui-lang=')) {
      const val = arg.slice('--set-ui-lang='.length).trim().toLowerCase();
      if (val !== 'en' && val !== 'de') {
        throw new Error('Invalid UI language (allowed: en, de).');
      }
      opts.setUiLang = val;
    } else if (arg.startsWith('--input=')) {
      const val = arg.slice('--input='.length);
      if (val.length > 4096) {
        throw new Error('Dateipfad ist zu lang (max. 4096 Zeichen).');
      }
      opts.input = val;
    } else if (arg.startsWith('--clef=')) {
      const value = arg.slice('--clef='.length);
      opts.clef = ALLOWED_CLEF_HINTS.has(value as ClefType | 'auto')
        ? (value as ClefType | 'auto')
        : 'auto';
    } else if (arg.startsWith('--dpi=')) {
      opts.dpi = clampDpi(arg.slice('--dpi='.length), DEFAULT_DPI);
    } else if (arg.startsWith('--page=')) {
      opts.page = clampPage(arg.slice('--page='.length));
    } else if (arg.startsWith('--quantize=')) {
      opts.quantize = arg.slice('--quantize='.length) === 'true';
    } else if (arg.startsWith('--dynamics=')) {
      opts.dynamics = arg.slice('--dynamics='.length) === 'true';
    } else if (arg.startsWith('--ocr=')) {
      opts.ocr = arg.slice('--ocr='.length) !== 'false';
    } else if (arg.startsWith('--lyric-lang=')) {
      opts.lyricLang = normalizeOcrLanguage(arg.slice('--lyric-lang='.length));
    }
  }
  return opts;
}

function isRegularFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

function isValidPopplerExe(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase();
  return (base === 'pdftoppm' || base === 'pdftoppm.exe') && isRegularFile(filePath);
}

function resolvePopplerBinary(scriptDir: string, runtimeCfg: RuntimeConfig): string | null {
  const candidates: string[] = [];
  const pushFromDir = (dir?: string) => {
    if (!dir || !isSafeAbsoluteOrLocalPath(dir)) return;
    candidates.push(path.join(dir, 'pdftoppm.exe'));
    candidates.push(path.join(dir, 'pdftoppm'));
    candidates.push(path.join(dir, 'bin', 'pdftoppm.exe'));
    candidates.push(path.join(dir, 'bin', 'pdftoppm'));
    candidates.push(path.join(dir, 'Library', 'bin', 'pdftoppm.exe'));
  };

  if (runtimeCfg.popplerPath) {
    if (isValidPopplerExe(runtimeCfg.popplerPath)) {
      return runtimeCfg.popplerPath;
    }
    pushFromDir(runtimeCfg.popplerPath);
  }

  if (
    process.env.SCOREBRIDGE_POPPLER_DIR &&
    isAllowedBinaryPath(process.env.SCOREBRIDGE_POPPLER_DIR, scriptDir)
  ) {
    pushFromDir(process.env.SCOREBRIDGE_POPPLER_DIR);
  }
  pushFromDir(path.join(scriptDir, 'poppler'));

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      pushFromDir(path.join(localAppData, 'Programs', 'poppler'));
      pushFromDir(path.join(localAppData, 'poppler'));
      const wingetRoot = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
      try {
        for (const pkg of fs.readdirSync(wingetRoot)) {
          if (!/^oschwartz10612\.Poppler/i.test(pkg)) continue;
          const pkgPath = path.join(wingetRoot, pkg);
          pushFromDir(pkgPath);
          try {
            for (const sub of fs.readdirSync(pkgPath)) {
              if (/^poppler-/i.test(sub)) {
                pushFromDir(path.join(pkgPath, sub));
              }
            }
          } catch {
            // Ignore unreadable subdirectory
          }
        }
      } catch {
        // WinGet directory may not exist
      }
    }
    pushFromDir('C:\\Program Files\\poppler');
  }

  for (const candidate of candidates) {
    if (isValidPopplerExe(candidate)) return candidate;
  }

  return 'pdftoppm';
}

function getMinimalPopplerEnv(): NodeJS.ProcessEnv {
  if (process.platform === 'win32') {
    return {
      PATH: process.env.PATH ?? '',
      SystemRoot: process.env.SystemRoot ?? 'C:\\Windows',
      WINDIR: process.env.WINDIR ?? 'C:\\Windows',
      TEMP: process.env.TEMP ?? '',
      TMP: process.env.TMP ?? '',
      LOCALAPPDATA: process.env.LOCALAPPDATA ?? '',
    };
  }
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
  };
}

function makePrivateTempDir(tempRoot: string, prefix: string): string {
  const dir = fs.mkdtempSync(path.join(tempRoot, prefix));
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // On Windows, user ACLs restrict access.
  }
  return dir;
}

function cleanupStaleOutputDirs(tempRoot: string): void {
  const roots = tempRoot === os.tmpdir() ? [tempRoot] : [tempRoot, os.tmpdir()];
  const myUid = typeof process.getuid === 'function' ? process.getuid() : null;
  const now = Date.now();
  for (const root of roots) {
    try {
      for (const entry of fs.readdirSync(root)) {
        if (!/^scorebridge-out-[A-Za-z0-9]{6,}$/.test(entry)) continue;
        const fullPath = path.join(root, entry);
        try {
          const stat = fs.lstatSync(fullPath);
          if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
          if (myUid !== null && stat.uid !== myUid) continue;
          if (now - stat.mtimeMs > STALE_OUT_DIR_MS) {
            fs.rmSync(fullPath, { recursive: true, force: true });
          }
        } catch {
          // Ignore active or inaccessible directories
        }
      }
    } catch {
      // Best-effort cleanup
    }
  }
}

function cleanupSingleOutputXml(xmlPath: string, tempRoot: string): boolean {
  if (!isSafeAbsoluteOrLocalPath(xmlPath)) return false;
  const resolvedXml = path.resolve(xmlPath);
  const outDir = path.dirname(resolvedXml);
  if (path.basename(resolvedXml).toLowerCase() !== 'score.musicxml') return false;
  if (!/^scorebridge-out-[A-Za-z0-9]{6,}$/.test(path.basename(outDir))) return false;
  const allowedParent = isInsideDir(outDir, tempRoot) || isInsideDir(outDir, os.tmpdir());
  if (!allowedParent) return false;
  try {
    const stat = fs.lstatSync(outDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    const myUid = typeof process.getuid === 'function' ? process.getuid() : null;
    if (myUid !== null && stat.uid !== myUid) return false;
    fs.rmSync(outDir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

function assertMagicBytes(filePath: string, ext: string): void {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, header, 0, 8, 0);
    if (ext === '.pdf') {
      const isPdf =
        bytesRead >= 5 &&
        header[0] === 0x25 && // %
        header[1] === 0x50 && // P
        header[2] === 0x44 && // D
        header[3] === 0x46 && // F
        header[4] === 0x2d; // -
      if (!isPdf) {
        throw new Error('Ungültiger Dateiinhalt: Datei ist keine gültige PDF-Datei (%PDF- Signatur fehlt).');
      }
    } else if (ext === '.png') {
      const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      const isPng = bytesRead >= 8 && pngSig.every((b, idx) => header[idx] === b);
      if (!isPng) {
        throw new Error('Ungültiger Dateiinhalt: Datei ist keine gültige PNG-Datei.');
      }
    } else if (ext === '.jpg' || ext === '.jpeg') {
      const isJpeg =
        bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      if (!isJpeg) {
        throw new Error('Ungültiger Dateiinhalt: Datei ist keine gültige JPEG-Datei.');
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}

function assertSafeRasterPngDimensions(buffer: Buffer): void {
  if (buffer.length < 24 || buffer.length > MAX_INPUT_FILE_BYTES) {
    throw new Error('Gerasterte Bilddatei liegt außerhalb des erlaubten Größenlimits.');
  }
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!pngSig.every((b, idx) => buffer[idx] === b)) {
    throw new Error('Gerasterte PDF-Ausgabe ist kein gültiges PNG.');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (
    width === 0 ||
    height === 0 ||
    width > MAX_IMAGE_DIM_PX ||
    height > MAX_IMAGE_DIM_PX ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new Error(`Gerastertes PDF überschreitet zulässige Abmessungen (${width}×${height} px).`);
  }
}

function verifyManifestSha256(scriptDir: string): {
  checked: boolean;
  ok: boolean;
  files: number;
  mismatches: string[];
} {
  const manifestPath = path.join(scriptDir, 'manifest.sha256');
  try {
    const stat = fs.lstatSync(manifestPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_MANIFEST_BYTES) {
      return { checked: false, ok: true, files: 0, mismatches: [] };
    }
    const lines = fs
      .readFileSync(manifestPath, 'utf-8')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    const mismatches: string[] = [];
    let checkedFiles = 0;
    for (const line of lines) {
      const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
      if (!m) continue;
      const expected = m[1].toLowerCase();
      const rel = m[2].trim();
      if (!isSafeAbsoluteOrLocalPath(rel) || path.isAbsolute(rel)) continue;
      const fullPath = path.resolve(scriptDir, rel);
      if (!isInsideDir(fullPath, scriptDir)) continue;
      checkedFiles++;
      try {
        const fileBuf = fs.readFileSync(fullPath);
        const actual = crypto.createHash('sha256').update(fileBuf).digest('hex').toLowerCase();
        if (actual !== expected) mismatches.push(rel);
      } catch {
        mismatches.push(rel);
      }
    }
    return {
      checked: checkedFiles > 0,
      ok: mismatches.length === 0,
      files: checkedFiles,
      mismatches,
    };
  } catch {
    return { checked: false, ok: true, files: 0, mismatches: [] };
  }
}

function validateLocalInputFile(rawPath: string): { realPath: string; ext: string } {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new Error('Keine Eingabedatei übergeben (--input=...).');
  }
  if (/[\u0000-\u001F\u007F]/.test(rawPath)) {
    throw new Error('Dateipfad enthält unzulässige Steuerzeichen.');
  }
  if (rawPath.trim().startsWith('-')) {
    throw new Error('Dateipfad darf nicht mit "-" beginnen.');
  }
  const resolved = path.resolve(rawPath.trim());
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Dateityp ${ext || '(ohne Endung)'} ist nicht erlaubt.`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error('Lokale Eingabedatei nicht gefunden.');
  }
  const realPath = fs.realpathSync(resolved);
  const realExt = path.extname(realPath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(realExt)) {
    throw new Error(`Aufgelöster Dateityp ${realExt || '(ohne Endung)'} ist nicht erlaubt.`);
  }
  const stat = fs.statSync(realPath);
  if (!stat.isFile()) {
    throw new Error('Der angegebene Pfad ist keine reguläre Datei.');
  }
  if (stat.size <= 0 || stat.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Dateigröße liegt außerhalb des erlaubten Bereichs (max. 50 MB).');
  }
  assertMagicBytes(realPath, realExt);
  return { realPath, ext: realExt };
}

function writePrivateMusicXml(
  musicXml: string,
  tempRoot: string
): { outDir: string; outFile: string } {
  if (
    typeof musicXml !== 'string' ||
    musicXml.length === 0 ||
    Buffer.byteLength(musicXml, 'utf-8') > MAX_MUSICXML_BYTES ||
    (!musicXml.includes('<score-partwise') && !musicXml.includes('<score-timewise'))
  ) {
    throw new Error('Erzeugte MusicXML-Ausgabe ist ungültig oder zu groß (max. 20 MB).');
  }
  if (/<!ENTITY\b/i.test(musicXml) || /<!DOCTYPE[^>]*\[/i.test(musicXml)) {
    throw new Error('MusicXML enthält unzulässige XML-Entity- oder DTD-Deklarationen.');
  }
  const outDir = makePrivateTempDir(tempRoot, 'scorebridge-out-');
  const outFile = path.join(outDir, 'score.musicxml');
  fs.writeFileSync(outFile, musicXml, { encoding: 'utf-8', mode: 0o600 });
  return { outDir, outFile };
}

async function runGuidedOfflinePipelineWithOcr(
  buffer: Buffer,
  mimeType: string,
  filename: string,
  opts: CliOptions
): Promise<{
  title: string;
  musicXml: string;
  ocrUsed: boolean;
  ocrBudgetExceeded: boolean;
  timingsMs: Record<string, number>;
}> {
  const tStart = Date.now();
  const timingsMs: Record<string, number> = {};
  const init: GuidedOmrSessionState = initGuidedOmrSession(buffer, mimeType, filename, {
    skipPreviewDataUrl: true,
  });
  timingsMs.init = Date.now() - tStart;
  if (!init.systems || init.systems.length === 0) {
    const fallback = runClassicalOfflineOmr(buffer, mimeType, {
      filename,
      clefHint: opts.clef,
      autoQuantize: opts.quantize,
      includeDynamics: opts.dynamics,
    });
    return {
      title: fallback.title || filename,
      musicXml: fallback.musicXml,
      ocrUsed: false,
      ocrBudgetExceeded: false,
      timingsMs,
    };
  }

  let systems = init.systems;
  let barlines = init.barlines;
  let clefs = init.clefs;
  let keyFifths = init.keyFifths;
  let keyBoxes = init.keyBoxes;
  let timeSignature = init.timeSignature;
  let timeSignatures = init.timeSignatures ?? [];
  let noteheads = init.noteheads;
  let beams = init.beams ?? [];
  let rests = init.rests;
  let arcs = init.arcs ?? [];

  const runStep = (targetStep: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11) => {
    const patch = runGuidedStepDetection({
      sessionId: init.sessionId,
      targetStep,
      systems,
      barlines,
      noteheads,
      beams,
      rests,
      arcs,
      clefs,
      keyFifths,
      keyBoxes,
      timeSignature,
      timeSignatures,
    });
    if (patch.systems) systems = patch.systems;
    if (patch.barlines) barlines = patch.barlines;
    if (patch.clefs) clefs = patch.clefs;
    if (patch.keyFifths !== undefined) keyFifths = patch.keyFifths;
    if (patch.keyBoxes) keyBoxes = patch.keyBoxes;
    if (patch.timeSignature) timeSignature = patch.timeSignature;
    if (patch.timeSignatures) timeSignatures = patch.timeSignatures;
    if (patch.noteheads) noteheads = patch.noteheads;
    if (patch.beams) beams = patch.beams;
    if (patch.rests) rests = patch.rests;
    if (patch.arcs) arcs = patch.arcs;
  };

  const tCv = Date.now();
  for (const step of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const) {
    runStep(step);
  }
  timingsMs.cvSteps = Date.now() - tCv;

  if (opts.clef !== 'auto' && clefs.length > 0) {
    clefs = clefs.map((c) => ({ ...c, clef: opts.clef as ClefType }));
  }

  let harmonies = init.harmonies ?? [];
  let lyrics = init.lyrics ?? [];
  let ocrUsed = false;
  let ocrBudgetExceeded = false;

  const tessAvail = getLocalTessdataAvailability();
  if (opts.ocr && (tessAvail.deu || tessAvail.eng)) {
    const ocrDeadlineMs = Date.now() + OCR_BUDGET_MS;
    const cached = getOrCreateGuidedCachedSession({ sessionId: init.sessionId });

    const tInstr = Date.now();
    try {
      systems = await detectInstrumentNamesForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        { language: opts.lyricLang, deadlineMs: ocrDeadlineMs }
      );
      ocrUsed = true;
    } catch {
      // Optional instrument OCR failure must not break score import
    }
    timingsMs.instrumentOcr = Date.now() - tInstr;

    let chordSearchBands: Record<string, { topY: number; bottomY: number }> | undefined;
    const tChord = Date.now();
    if (Date.now() < ocrDeadlineMs) {
      try {
        const chordRes = await detectChordSymbolsForSystems(
          cached.bin,
          cached.width,
          cached.height,
          systems,
          {
            clefs,
            keyBoxes,
            timeSignature,
            timeSignatures,
            noteheads,
            rests,
            language: opts.lyricLang,
            deadlineMs: ocrDeadlineMs,
          }
        );
        harmonies = chordRes.harmonies;
        chordSearchBands = chordRes.resolvedSearchBands;
        ocrUsed = true;
      } catch {
        // Optional chord OCR failure must not break score import
      }
    } else {
      ocrBudgetExceeded = true;
    }
    timingsMs.chordOcr = Date.now() - tChord;

    const tLyric = Date.now();
    if (Date.now() < ocrDeadlineMs) {
      try {
        const lyricRes = await detectLyricsForSystems(
          cached.bin,
          cached.width,
          cached.height,
          systems,
          {
            clefs,
            keyBoxes,
            timeSignature,
            timeSignatures,
            barlines,
            noteheads,
            beams,
            rests,
            arcs,
            harmonies,
            chordSearchBands,
            language: opts.lyricLang,
            deadlineMs: ocrDeadlineMs,
          }
        );
        lyrics = lyricRes.lyrics;
        ocrUsed = true;
      } catch {
        // Optional lyric OCR failure must not break score import
      }
    } else {
      ocrBudgetExceeded = true;
    }
    timingsMs.lyricOcr = Date.now() - tLyric;
    if (Date.now() >= ocrDeadlineMs) {
      ocrBudgetExceeded = true;
    }
  }

  const tBuild = Date.now();
  const score = buildFinalScoreFromGuided({
    filename,
    systems,
    barlines,
    noteheads,
    rests,
    arcs,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
    harmonies,
    lyrics,
  });
  timingsMs.build = Date.now() - tBuild;
  timingsMs.total = Date.now() - tStart;

  return {
    title: score.title || filename,
    musicXml: score.musicXml,
    ocrUsed,
    ocrBudgetExceeded,
    timingsMs,
  };
}

async function main(): Promise<void> {
  const scriptDir = getScriptDir();
  process.env.SCOREBRIDGE_PLUGIN_DIR = scriptDir;

  const runtimeCfg = loadRuntimeConfig(scriptDir);
  if (runtimeCfg.tessdataDir && !process.env.SCOREBRIDGE_TESSDATA_DIR) {
    process.env.SCOREBRIDGE_TESSDATA_DIR = runtimeCfg.tessdataDir;
  }
  const tempRoot = resolvePrivateTempRoot(scriptDir, runtimeCfg);

  cleanupStaleOutputDirs(tempRoot);

  let tmpPdfDir = '';
  let outDir = '';
  try {
    const opts = parseCliArgs(process.argv.slice(2), runtimeCfg);

    if (opts.cleanup) {
      const removed = cleanupSingleOutputXml(opts.cleanup, tempRoot);
      writeJsonAndExit({ ok: true, mode: 'cleanup', removed }, 0);
    }

    if (opts.setUiLang) {
      saveRuntimeUiLanguage(scriptDir, opts.setUiLang);
      writeJsonAndExit({ ok: true, mode: 'set-ui-lang', uiLanguage: opts.setUiLang }, 0);
    }

    const popplerBin = resolvePopplerBinary(scriptDir, runtimeCfg);

    if (opts.check) {
      let popplerAvailable = false;
      if (popplerBin) {
        try {
          await execFileAsync(popplerBin, ['-v'], {
            timeout: 5000,
            maxBuffer: 512 * 1024,
            windowsHide: true,
            env: getMinimalPopplerEnv(),
          });
          popplerAvailable = true;
        } catch {
          popplerAvailable = false;
        }
      }
      const tessdata = getLocalTessdataAvailability(runtimeCfg.tessdataDir);
      const integrity = verifyManifestSha256(scriptDir);
      writeJsonAndExit(
        {
          ok: integrity.ok,
          mode: 'check',
          nodeVersion: process.version,
          pluginDir: scriptDir,
          tempDir: tempRoot,
          popplerPath: popplerBin,
          popplerAvailable,
          uiLanguage: runtimeCfg.uiLanguage ?? 'en',
          tessdata: { deu: tessdata.deu, eng: tessdata.eng },
          integrity,
        },
        integrity.ok ? 0 : 1
      );
    }

    const { realPath, ext } = validateLocalInputFile(opts.input);
    const filename = path.basename(realPath);

    let buffer: Buffer;
    let mimeType = 'image/png';
    if (ext === '.pdf') {
      if (!popplerBin) {
        throw new Error('Poppler (pdftoppm) wurde nicht gefunden.');
      }
      tmpPdfDir = makePrivateTempDir(tempRoot, 'scorebridge-pdf-');
      const tmpPrefix = path.join(tmpPdfDir, 'page');
      const tmpPdfPng = `${tmpPrefix}.png`;
      await execFileAsync(
        popplerBin,
        [
          '-png',
          '-r',
          String(opts.dpi),
          '-f',
          String(opts.page),
          '-l',
          String(opts.page),
          '-singlefile',
          realPath,
          tmpPrefix,
        ],
        {
          timeout: 30000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          env: getMinimalPopplerEnv(),
        }
      );
      const pngStat = fs.statSync(tmpPdfPng);
      if (!pngStat.isFile() || pngStat.size > MAX_INPUT_FILE_BYTES) {
        throw new Error('Gerasterte PDF-Seite überschreitet das Größenlimit.');
      }
      buffer = fs.readFileSync(tmpPdfPng);
      assertSafeRasterPngDimensions(buffer);
      mimeType = 'image/png';
    } else {
      mimeType = MIME_MAP[ext] || 'image/png';
      buffer = fs.readFileSync(realPath);
    }

    let result: {
      title: string;
      musicXml: string;
      ocrUsed: boolean;
      ocrBudgetExceeded?: boolean;
      timingsMs?: Record<string, number>;
      engine: string;
    };
    if (opts.ocr) {
      const guided = await runGuidedOfflinePipelineWithOcr(buffer, mimeType, filename, opts);
      result = { ...guided, engine: 'guided-offline-ocr' };
    } else {
      const fast = runClassicalOfflineOmr(buffer, mimeType, {
        filename,
        clefHint: opts.clef,
        autoQuantize: opts.quantize,
        includeDynamics: opts.dynamics,
      });
      result = {
        title: fast.title || filename,
        musicXml: fast.musicXml,
        ocrUsed: false,
        engine: 'classical-cv-fast',
      };
    }

    const written = writePrivateMusicXml(result.musicXml, tempRoot);
    outDir = written.outDir;

    await terminateSharedOcrWorkers(1500);
    if (tmpPdfDir) {
      try {
        fs.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
      tmpPdfDir = '';
    }

    writeJsonAndExit(
      {
        ok: true,
        title: result.title,
        outputXmlPath: written.outFile,
        tempDir: tempRoot,
        ocrUsed: result.ocrUsed,
        ...(result.ocrBudgetExceeded ? { ocrBudgetExceeded: true } : {}),
        ...(result.timingsMs ? { timingsMs: result.timingsMs } : {}),
        lyricLang: opts.lyricLang,
        engine: result.engine,
      },
      0
    );
  } catch (err) {
    await terminateSharedOcrWorkers(1000);
    if (outDir) {
      try {
        fs.rmSync(outDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
    }
    if (tmpPdfDir) {
      try {
        fs.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
      tmpPdfDir = '';
    }
    writeJsonAndExit(
      { ok: false, error: err instanceof Error ? err.message : 'Verarbeitungsfehler.' },
      1
    );
  } finally {
    await terminateSharedOcrWorkers(500);
    if (tmpPdfDir) {
      try {
        fs.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

void main();
