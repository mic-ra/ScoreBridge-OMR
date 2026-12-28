import express from 'express';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOmrRuntime } from './src/omr/omrRuntime.ts';
import { detectInstrumentNamesForSystems } from './src/omr/instrumentNameOcr.ts';
import { detectChordSymbolsForSystems } from './src/omr/chordSymbolOcr.ts';
import { detectLyricsForSystems } from './src/omr/lyricOcr.ts';
import { getLocalTessdataAvailability } from './src/omr/tessdataResolver.ts';
import {
  checkGitHubUpdates,
  FIXED_GITHUB_REPO,
  GitHubUpdateCheckError,
} from './src/utils/githubUpdateChecker.ts';
import { stripPdfPageSuffix } from './src/utils/musicXmlBuilder.ts';
import type {
  ChordNotationMode,
  ClefType,
  GuidedStepId,
  UiLanguage,
} from './src/types/omr.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLI_ARGS = process.argv.slice(2);
const IS_CHECK_MODE = CLI_ARGS.includes('--check');
const IS_DESKTOP_MODE =
  CLI_ARGS.includes('--desktop') || process.env.SCOREBRIDGE_STANDALONE === '1';
const IS_ELECTRON = process.env.SCOREBRIDGE_ELECTRON === '1';
const IS_PORTABLE_RUNTIME = process.env.SCOREBRIDGE_PORTABLE === '1';
const IS_AUTO_EXIT =
  CLI_ARGS.includes('--auto-exit') || process.env.SCOREBRIDGE_AUTO_EXIT === '1';

function parseCliPort(): number | null {
  const portArg = CLI_ARGS.find((a) => a.startsWith('--port='));
  if (!portArg) return null;
  const parsed = Number(portArg.slice('--port='.length));
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) return null;
  return parsed;
}

function resolveAppDir(): string {
  if (process.env.SCOREBRIDGE_APP_DIR?.trim()) {
    return path.resolve(process.env.SCOREBRIDGE_APP_DIR.trim());
  }
  if (fs.existsSync(path.join(__dirname, 'dist', 'index.html'))) {
    return __dirname;
  }
  const parentDir = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(parentDir, 'dist', 'index.html'))) {
    return parentDir;
  }
  return __dirname;
}

const APP_DIR = resolveAppDir();
const omrRuntime = createOmrRuntime({ appDir: APP_DIR, moduleDir: __dirname });

function resolveAppBuildVersion(): string {
  for (const candidate of [path.join(APP_DIR, 'package.json'), path.join(__dirname, 'package.json')]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const pkg = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as { version?: unknown };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        return pkg.version.trim().replace(/^v/i, '');
      }
    } catch {
      // Fallback below
    }
  }
  return '2.5.1';
}

const APP_BUILD_VERSION = resolveAppBuildVersion();

function resolveDataDir(): string {
  if (process.env.SCOREBRIDGE_DATA_DIR?.trim()) {
    return path.resolve(process.env.SCOREBRIDGE_DATA_DIR.trim());
  }
  if (IS_DESKTOP_MODE || IS_CHECK_MODE) {
    if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
      return path.join(process.env.LOCALAPPDATA, 'ScoreBridgeOMR', 'data');
    }
    return path.join(os.homedir(), '.scorebridge-omr');
  }
  return __dirname;
}

const DATA_DIR = resolveDataDir();
const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
const RUNTIME_CONFIG_PATH = path.join(DATA_DIR, 'runtime-config.json');
const SESSION_FILE_PATH = path.join(DATA_DIR, 'desktop-session.json');

interface RuntimeDesktopConfig {
  uiLanguage: UiLanguage;
  musescorePath?: string;
  tessdataDir?: string;
  autoCheckUpdates: boolean;
}

function ensurePrivateDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  }
  try {
    fs.chmodSync(dirPath, 0o700);
  } catch {
    // Windows ACLs scope user directories under LOCALAPPDATA
  }
}

function writePrivateFileAtomic(filePath: string, content: string): void {
  ensurePrivateDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on filesystems without POSIX mode bits
  }
}

const ALLOWED_MUSESCORE_EXES = new Set([
  'musescore4.exe',
  'musescore3.exe',
  'musescore.exe',
  'musescore studio 4.exe',
  'mscore.exe',
  'mscore',
  'musescore',
  'musescore4',
]);

function isSafeMuseScoreExecutable(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (/[\x00-\x1f\x7f"&|;<>`${}\[\]\r\n]/.test(trimmed)) return false;
  if (!path.isAbsolute(trimmed)) return false;
  const normalized = trimmed.replace(/\\/g, '/').toLowerCase();
  if (/(?:^|\/)(downloads|temp|tmp)(?:\/|$)/i.test(normalized)) return false;
  const baseName = path.basename(trimmed).toLowerCase();
  if (!ALLOWED_MUSESCORE_EXES.has(baseName)) return false;
  try {
    const lstat = fs.lstatSync(trimmed);
    if (lstat.isSymbolicLink()) return false;
    const stat = fs.statSync(trimmed);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

function findAutoDetectedMuseScorePath(): string | null {
  const candidates: string[] = [];
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || '';
    candidates.push(
      path.join(pf, 'MuseScore 4', 'bin', 'MuseScore4.exe'),
      path.join(pf, 'MuseScore Studio 4', 'bin', 'MuseScore4.exe'),
      path.join(pf86, 'MuseScore 4', 'bin', 'MuseScore4.exe'),
      path.join(pf, 'MuseScore 3', 'bin', 'MuseScore3.exe'),
      path.join(pf86, 'MuseScore 3', 'bin', 'MuseScore3.exe')
    );
    if (local) {
      candidates.push(path.join(local, 'Programs', 'MuseScore 4', 'bin', 'MuseScore4.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/MuseScore 4.app/Contents/MacOS/mscore',
      '/Applications/MuseScore 3.app/Contents/MacOS/mscore'
    );
  } else {
    candidates.push('/usr/bin/mscore', '/usr/bin/musescore', '/usr/local/bin/mscore', '/snap/bin/musescore');
  }

  for (const candidate of candidates) {
    if (isSafeMuseScoreExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function readRuntimeConfig(): RuntimeDesktopConfig {
  const config: RuntimeDesktopConfig = { uiLanguage: 'en', autoCheckUpdates: true };
  const candidateFiles = [RUNTIME_CONFIG_PATH];
  const appFallback = path.join(APP_DIR, 'runtime-config.json');
  if (appFallback !== RUNTIME_CONFIG_PATH) {
    candidateFiles.push(appFallback);
  }

  for (const cfgFile of candidateFiles) {
    if (!fs.existsSync(cfgFile)) continue;
    try {
      const raw = fs.readFileSync(cfgFile, 'utf-8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.uiLanguage === 'de' || parsed.uiLanguage === 'en') {
        config.uiLanguage = parsed.uiLanguage;
      }
      if (isSafeMuseScoreExecutable(parsed.musescorePath)) {
        config.musescorePath = parsed.musescorePath.trim();
      }
      if (typeof parsed.tessdataDir === 'string' && parsed.tessdataDir.trim()) {
        const candidateTessDir = path.resolve(parsed.tessdataDir.trim());
        if (!/[\x00-\x1f\x7f]/.test(candidateTessDir)) {
          try {
            const st = fs.lstatSync(candidateTessDir);
            if (!st.isSymbolicLink() && st.isDirectory()) {
              config.tessdataDir = candidateTessDir;
            }
          } catch {
            // Ignore missing or unreadable custom tessdataDir
          }
        }
      }
      if (typeof parsed.autoCheckUpdates === 'boolean') {
        config.autoCheckUpdates = parsed.autoCheckUpdates;
      }
      break;
    } catch {
      // Try next fallback
    }
  }
  return config;
}

function writeRuntimeConfig(next: RuntimeDesktopConfig): void {
  const existing = readRuntimeConfig();
  const payload: RuntimeDesktopConfig = {
    uiLanguage: next.uiLanguage === 'de' ? 'de' : 'en',
    autoCheckUpdates: next.autoCheckUpdates !== false,
    ...(next.musescorePath && isSafeMuseScoreExecutable(next.musescorePath)
      ? { musescorePath: next.musescorePath.trim() }
      : {}),
    ...(existing.tessdataDir ? { tessdataDir: existing.tessdataDir } : {}),
  };
  writePrivateFileAtomic(RUNTIME_CONFIG_PATH, JSON.stringify(payload, null, 2) + '\n');
}

function resolveMuseScoreTarget(): { path: string | null; source: 'configured' | 'auto-detected' | null } {
  const cfg = readRuntimeConfig();
  if (cfg.musescorePath && isSafeMuseScoreExecutable(cfg.musescorePath)) {
    return { path: cfg.musescorePath, source: 'configured' };
  }
  const auto = findAutoDetectedMuseScorePath();
  if (auto) {
    return { path: auto, source: 'auto-detected' };
  }
  return { path: null, source: null };
}

function verifyDesktopIntegrityManifest(): {
  checked: boolean;
  ok: boolean;
  files: number;
  mismatches: string[];
} {
  const manifestPath = path.join(APP_DIR, 'manifest.sha256');
  if (!fs.existsSync(manifestPath)) {
    return { checked: false, ok: true, files: 0, mismatches: [] };
  }
  try {
    const raw = fs.readFileSync(manifestPath, 'utf-8').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const mismatches: string[] = [];
    let files = 0;
    for (const line of lines) {
      const m = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
      if (!m) continue;
      const expected = m[1].toLowerCase();
      const relPath = m[2].trim();
      const targetPath = path.resolve(APP_DIR, relPath);
      if (!targetPath.startsWith(APP_DIR + path.sep) || !fs.existsSync(targetPath)) {
        mismatches.push(relPath);
        files++;
        continue;
      }
      const actual = crypto.createHash('sha256').update(fs.readFileSync(targetPath)).digest('hex');
      if (actual !== expected) {
        mismatches.push(relPath);
      }
      files++;
    }
    return { checked: true, ok: mismatches.length === 0, files, mismatches };
  } catch {
    return { checked: true, ok: false, files: 0, mismatches: ['manifest.sha256'] };
  }
}

function sanitizeMusicXmlPayload(rawXml: unknown): string {
  if (typeof rawXml !== 'string') {
    throw new Error('MusicXML-Inhalt fehlt.');
  }
  const byteLen = Buffer.byteLength(rawXml, 'utf-8');
  if (byteLen === 0 || byteLen > 20 * 1024 * 1024) {
    throw new Error('MusicXML-Inhalt ist leer oder überschreitet 20 MB.');
  }
  if (/<!ENTITY\b/i.test(rawXml) || /<!DOCTYPE\b[^>]*\[/i.test(rawXml)) {
    throw new Error('Unzulässige XML-Entity-Deklarationen blockiert.');
  }
  if (!rawXml.includes('<score-partwise') && !rawXml.includes('<score-timewise')) {
    throw new Error('Ungültiges MusicXML-Format.');
  }
  return rawXml.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

function sanitizeExportStem(rawTitle: unknown): string {
  if (typeof rawTitle !== 'string' || !rawTitle.trim()) return 'scorebridge-partitur';
  const cleaned = rawTitle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9äöüß_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'scorebridge-partitur';
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const MAX_DECODED_IMAGE_BYTES = 20 * 1024 * 1024;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeDisplayFilename(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Strip internal PDF page suffix like " (S. 1/1)" BEFORE path.basename so "/" cannot truncate to "1)"
  const withoutPageSuffix = stripPdfPageSuffix(trimmed);
  const base = path.basename(withoutPageSuffix.split(/[\\/]/).pop() ?? withoutPageSuffix).trim();
  return base ? base.slice(0, 200) : undefined;
}

function decodeValidatedImageBase64(fileBase64: unknown, mimeType: unknown): {
  buffer: Buffer;
  mimeType: string;
} {
  if (typeof fileBase64 !== 'string' || typeof mimeType !== 'string') {
    throw new Error('Bitte lade zuerst ein Notenblatt-Bild oder PDF hoch.');
  }
  const normalizedMime = mimeType.trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    throw new Error('Im Offline-Modus werden nur gerasterte PNG- oder JPEG-Bilder akzeptiert.');
  }
  const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_DECODED_IMAGE_BYTES) {
    throw new Error('Bilddaten sind leer oder überschreiten das Limit von 20 MB.');
  }
  return { buffer, mimeType: normalizedMime };
}

function resolveValidatedFallbackImage(body: { fileBase64?: unknown; mimeType?: unknown }): {
  fileBase64?: string;
  mimeType?: string;
} {
  if (typeof body.fileBase64 !== 'string' || !body.fileBase64.trim()) {
    return {};
  }
  const validated = decodeValidatedImageBase64(body.fileBase64, body.mimeType);
  return {
    fileBase64: validated.buffer.toString('base64'),
    mimeType: validated.mimeType,
  };
}

async function startServer() {
  if (IS_CHECK_MODE) {
    const runtimeCfg = readRuntimeConfig();
    const tessAvail = getLocalTessdataAvailability(runtimeCfg.tessdataDir);
    const distHtml = path.join(APP_DIR, 'dist', 'index.html');
    const msTarget = resolveMuseScoreTarget();
    const integrity = verifyDesktopIntegrityManifest();
    const payload = {
      ok: fs.existsSync(distHtml) && integrity.ok,
      mode: 'desktop-check',
      nodeVersion: process.version,
      appDir: APP_DIR,
      dataDir: DATA_DIR,
      distReady: fs.existsSync(distHtml),
      uiLanguage: runtimeCfg.uiLanguage,
      musescorePath: msTarget.path,
      tessdata: { deu: tessAvail.deu, eng: tessAvail.eng },
      integrity,
    };
    process.stdout.write(JSON.stringify(payload) + '\n');
    process.exit(payload.ok ? 0 : 1);
  }

  ensurePrivateDir(DATA_DIR);

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (IS_DESKTOP_MODE) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:*; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
      );
      const host = String(req.headers.host || '');
      if (host && !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)) {
        res.status(403).json({ error: 'Ungültiger Host-Header.' });
        return;
      }
      const origin = req.headers.origin;
      const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (req.path.startsWith('/api/') && secFetchSite === 'cross-site') {
        res.status(403).json({ error: 'Cross-Site-Zugriff im lokalen Desktop-Modus blockiert.' });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (
          secFetchSite === 'cross-site' ||
          (origin && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(origin))
        ) {
          res.status(403).json({ error: 'Cross-Origin-Zugriff im lokalen Desktop-Modus blockiert.' });
          return;
        }
      }
    }
    next();
  });
  app.use(express.json({ limit: '30mb' }));

  let lastHeartbeatAt = 0;
  let seenClientHeartbeat = false;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'offline-guided-desktop' });
  });

  app.get('/api/desktop/status', (_req, res) => {
    const cfg = readRuntimeConfig();
    const tessAvail = getLocalTessdataAvailability(cfg.tessdataDir);
    const msTarget = resolveMuseScoreTarget();
    res.json({
      standalone: IS_DESKTOP_MODE,
      runtime: IS_ELECTRON ? 'electron' : IS_DESKTOP_MODE ? 'desktop' : 'web',
      portable: IS_PORTABLE_RUNTIME,
      platform: process.platform,
      appVersion: APP_BUILD_VERSION,
      uiLanguage: cfg.uiLanguage,
      configuredMuseScorePath: cfg.musescorePath ?? null,
      musescoreDetectedPath: msTarget.path,
      musescoreSource: msTarget.source,
      githubRepo: FIXED_GITHUB_REPO,
      autoCheckUpdates: cfg.autoCheckUpdates,
      exportsDir: EXPORTS_DIR,
      tessdata: { deu: tessAvail.deu, eng: tessAvail.eng },
    });
  });

  app.post('/api/desktop/heartbeat', (_req, res) => {
    lastHeartbeatAt = Date.now();
    seenClientHeartbeat = true;
    res.json({ ok: true });
  });

  app.post('/api/desktop/settings', (req, res) => {
    try {
      const body = req.body as {
        uiLanguage?: unknown;
        musescorePath?: unknown;
        autoCheckUpdates?: unknown;
      };
      const current = readRuntimeConfig();
      const nextLang: UiLanguage =
        body.uiLanguage === 'de' ? 'de' : body.uiLanguage === 'en' ? 'en' : current.uiLanguage;

      let nextMsPath = current.musescorePath;
      if (body.musescorePath !== undefined) {
        if (body.musescorePath === null || String(body.musescorePath).trim() === '') {
          nextMsPath = undefined;
        } else if (isSafeMuseScoreExecutable(body.musescorePath)) {
          nextMsPath = String(body.musescorePath).trim();
        } else {
          res.status(400).json({
            error:
              'Ungültiger MuseScore-Pfad. Bitte den vollständigen Pfad zur ausführbaren MuseScore-Datei angeben (z. B. C:\\Program Files\\MuseScore 4\\bin\\MuseScore4.exe).',
          });
          return;
        }
      }

      let nextAutoCheck = current.autoCheckUpdates;
      if (body.autoCheckUpdates !== undefined) {
        if (typeof body.autoCheckUpdates !== 'boolean') {
          res.status(400).json({
            error: 'Ungültiger Wert für automatische Update-Prüfung (boolean erwartet).',
          });
          return;
        }
        nextAutoCheck = body.autoCheckUpdates;
      }

      writeRuntimeConfig({
        uiLanguage: nextLang,
        musescorePath: nextMsPath,
        autoCheckUpdates: nextAutoCheck,
      });

      const msTarget = resolveMuseScoreTarget();
      res.json({
        ok: true,
        uiLanguage: nextLang,
        configuredMuseScorePath: nextMsPath ?? null,
        musescoreDetectedPath: msTarget.path,
        musescoreSource: msTarget.source,
        autoCheckUpdates: nextAutoCheck,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Einstellungen konnten nicht gespeichert werden.',
      });
    }
  });

  app.post('/api/desktop/check-updates', async (_req, res) => {
    try {
      const result = await checkGitHubUpdates({
        repoSlug: FIXED_GITHUB_REPO,
        currentVersion: APP_BUILD_VERSION,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof GitHubUpdateCheckError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Update check failed unexpectedly.',
        code: 'UPSTREAM',
      });
    }
  });

  app.post('/api/desktop/open-in-musescore', (req, res) => {
    try {
      const body = req.body as { musicXml?: unknown; title?: unknown };
      const cleanXml = sanitizeMusicXmlPayload(body.musicXml);
      const stem = sanitizeExportStem(body.title);
      const filename = `${stem}-${crypto.randomBytes(3).toString('hex')}.musicxml`;
      ensurePrivateDir(EXPORTS_DIR);
      const targetPath = path.resolve(EXPORTS_DIR, filename);
      if (!targetPath.startsWith(EXPORTS_DIR + path.sep)) {
        res.status(400).json({ error: 'Ungültiger Export-Dateipfad.' });
        return;
      }
      writePrivateFileAtomic(targetPath, cleanXml);

      const msTarget = resolveMuseScoreTarget();
      if (!msTarget.path) {
        res.json({
          ok: true,
          openedInMuseScore: false,
          filePath: targetPath,
          musescorePath: null,
          message:
            'MusicXML wurde lokal gespeichert, aber MuseScore wurde auf diesem System nicht automatisch gefunden. Du kannst den Pfad in den Einstellungen festlegen oder .musicxml direkt herunterladen.',
        });
        return;
      }

      const child = spawn(msTarget.path, [targetPath], {
        shell: false,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.on('error', (spawnErr) => {
        console.warn('[musescore] Fehler beim Starten:', spawnErr);
      });
      child.unref();

      res.json({
        ok: true,
        openedInMuseScore: true,
        filePath: targetPath,
        musescorePath: msTarget.path,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'MusicXML konnte nicht für MuseScore vorbereitet werden.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/recognize', async (req, res) => {
    try {
      const {
        fileBase64,
        mimeType,
        filename,
        clefHint = 'auto',
        autoQuantize = true,
        includeDynamics = true,
      } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        clefHint?: 'auto' | ClefType;
        autoQuantize?: boolean;
        includeDynamics?: boolean;
      };

      const { buffer, mimeType: safeMime } = decodeValidatedImageBase64(fileBase64, mimeType);

      const result = await omrRuntime.runClassicalOfflineOmr(buffer, safeMime, {
        filename: sanitizeDisplayFilename(filename),
        clefHint,
        autoQuantize,
        includeDynamics,
      });

      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der lokalen Bilderkennung.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/guided/init', async (req, res) => {
    try {
      const { fileBase64, mimeType, filename } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
      };

      const { buffer, mimeType: safeMime } = decodeValidatedImageBase64(fileBase64, mimeType);
      const safeFilename = sanitizeDisplayFilename(filename) ?? 'Notenblatt';
      const session = await omrRuntime.initGuidedSession(buffer, safeMime, safeFilename);

      try {
        const cached = await omrRuntime.getOrCreateCachedSession({ sessionId: session.sessionId });
        session.systems = await detectInstrumentNamesForSystems(
          cached.bin,
          cached.width,
          cached.height,
          session.systems,
          { overwriteExisting: false }
        );
      } catch (ocrErr) {
        console.warn('[instrument-ocr] Auto-Erkennung bei Init übersprungen:', ocrErr);
      }

      res.json(session);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler beim Vorbereiten des geführten Workflows.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/guided/detect-instruments', async (req, res) => {
    try {
      const body = req.body as {
        sessionId?: string;
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        systems?: any[];
        overwriteExisting?: boolean;
      };

      const systems = Array.isArray(body.systems) ? body.systems : [];
      if (systems.length === 0) {
        res.json({ sessionId: body.sessionId ?? '', systems: [], detectedCount: 0 });
        return;
      }

      const fallbackImg = resolveValidatedFallbackImage(body);
      const cached = await omrRuntime.getOrCreateCachedSession({
        sessionId: body.sessionId,
        fileBase64: fallbackImg.fileBase64,
        mimeType: fallbackImg.mimeType,
        filename: sanitizeDisplayFilename(body.filename),
      });

      const updatedSystems = await detectInstrumentNamesForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        { overwriteExisting: Boolean(body.overwriteExisting) }
      );

      let detectedCount = 0;
      for (let i = 0; i < updatedSystems.length; i++) {
        const nameChanged =
          Boolean(updatedSystems[i].partName) &&
          updatedSystems[i].partName !== systems[i]?.partName;
        const abbrChanged =
          Boolean(updatedSystems[i].partAbbreviation) &&
          updatedSystems[i].partAbbreviation !== systems[i]?.partAbbreviation;
        if (nameChanged || abbrChanged) {
          detectedCount++;
        }
      }

      res.json({
        sessionId: cached.sessionId,
        systems: updatedSystems,
        detectedCount,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Instrumentennamen-Erkennung.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/guided/harmonies', async (req, res) => {
    try {
      const body = req.body as {
        sessionId?: string;
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        systems?: any[];
        clefs?: any[];
        keyBoxes?: any[];
        timeSignature?: any;
        timeSignatures?: any[];
        noteheads?: any[];
        rests?: any[];
        notationMode?: ChordNotationMode;
        searchBands?: Record<string, { topY?: number; bottomY?: number }>;
      };

      const systems = Array.isArray(body.systems) ? body.systems : [];
      if (systems.length === 0) {
        res.json({
          sessionId: body.sessionId ?? '',
          harmonies: [],
          detectedNotation: body.notationMode === 'de' ? 'de' : 'en',
          scannedClusters: 0,
          resolvedSearchBands: {},
        });
        return;
      }

      const notationMode: ChordNotationMode =
        body.notationMode === 'de' || body.notationMode === 'en' ? body.notationMode : 'auto';

      const sanitizedBands = sanitizeChordSearchBandsPayload(body.searchBands);

      const fallbackImg = resolveValidatedFallbackImage(body);
      const cached = await omrRuntime.getOrCreateCachedSession({
        sessionId: body.sessionId,
        fileBase64: fallbackImg.fileBase64,
        mimeType: fallbackImg.mimeType,
        filename: sanitizeDisplayFilename(body.filename),
      });

      const result = await detectChordSymbolsForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        {
          notationMode,
          clefs: Array.isArray(body.clefs) ? body.clefs : [],
          keyBoxes: Array.isArray(body.keyBoxes) ? body.keyBoxes : [],
          timeSignature: body.timeSignature,
          timeSignatures: Array.isArray(body.timeSignatures) ? body.timeSignatures : undefined,
          noteheads: Array.isArray(body.noteheads) ? body.noteheads : [],
          rests: Array.isArray(body.rests) ? body.rests : [],
          searchBands: sanitizedBands,
        }
      );

      res.json({
        sessionId: cached.sessionId,
        harmonies: result.harmonies,
        detectedNotation: result.detectedNotation,
        scannedClusters: result.scannedClusters,
        resolvedSearchBands: result.resolvedSearchBands,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Akkordsymbol-Erkennung.';
      res.status(422).json({ error: message });
    }
  });

  function sanitizeChordSearchBandsPayload(rawBands: unknown): Record<string, { topY: number; bottomY: number }> | undefined {
    if (!rawBands || typeof rawBands !== 'object') return undefined;
    const sanitized: Record<string, { topY: number; bottomY: number }> = Object.create(null);
    for (const [sysId, rawBand] of Object.entries(rawBands as Record<string, any>)) {
      if (UNSAFE_OBJECT_KEYS.has(sysId)) continue;
      if (
        rawBand &&
        typeof rawBand.topY === 'number' &&
        typeof rawBand.bottomY === 'number' &&
        Number.isFinite(rawBand.topY) &&
        Number.isFinite(rawBand.bottomY) &&
        rawBand.bottomY > rawBand.topY + 6
      ) {
        sanitized[sysId] = { topY: rawBand.topY, bottomY: rawBand.bottomY };
      }
    }
    return Object.keys(sanitized).length > 0 ? sanitized : undefined;
  }

  function sanitizeLyricSearchBandsPayload(rawBands: unknown) {
    const sanitized: Record<string, { topY: number; bottomY: number; rows?: any[] }> = Object.create(null);
    if (rawBands && typeof rawBands === 'object') {
      for (const [sysId, rawBand] of Object.entries(rawBands as Record<string, any>)) {
        if (UNSAFE_OBJECT_KEYS.has(sysId)) continue;
        if (
          rawBand &&
          typeof rawBand.topY === 'number' &&
          typeof rawBand.bottomY === 'number' &&
          Number.isFinite(rawBand.topY) &&
          Number.isFinite(rawBand.bottomY) &&
          rawBand.bottomY > rawBand.topY + 6
        ) {
          const rows = Array.isArray(rawBand.rows)
            ? rawBand.rows
                .slice(0, 64)
                .filter(
                  (r: any) =>
                    r &&
                    typeof r.yTop === 'number' &&
                    typeof r.yBottom === 'number' &&
                    Number.isFinite(r.yTop) &&
                    Number.isFinite(r.yBottom) &&
                    r.yBottom > r.yTop + 4
                )
                .map((r: any, idx: number) => ({
                  id:
                    typeof r.id === 'string' && !UNSAFE_OBJECT_KEYS.has(r.id)
                      ? r.id.slice(0, 80)
                      : `lrow-${idx + 1}`,
                  systemId:
                    typeof r.systemId === 'string' && !UNSAFE_OBJECT_KEYS.has(r.systemId)
                      ? r.systemId.slice(0, 80)
                      : sysId,
                  yTop: r.yTop,
                  yBottom: r.yBottom,
                  verses: Array.isArray(r.verses)
                    ? r.verses
                        .filter((v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 20)
                        .slice(0, 16)
                    : [1],
                  ...(Array.isArray(r.repeats)
                    ? {
                        repeats: r.repeats
                          .filter((rep: unknown) => typeof rep === 'number' && Number.isInteger(rep) && rep >= 1 && rep <= 16)
                          .slice(0, 16),
                      }
                    : {}),
                  ...(typeof r.label === 'string' && r.label.trim()
                    ? { label: r.label.trim().slice(0, 64) }
                    : {}),
                }))
            : undefined;
          sanitized[sysId] = {
            topY: rawBand.topY,
            bottomY: rawBand.bottomY,
            ...(rows && rows.length > 0 ? { rows } : {}),
          };
        }
      }
    }
    return sanitized;
  }

  app.post('/api/omr/guided/lyric-bands', async (req, res) => {
    try {
      const body = req.body as {
        sessionId?: string;
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        systems?: any[];
        noteheads?: any[];
        rests?: any[];
        harmonies?: any[];
        chordSearchBands?: Record<string, { topY: number; bottomY: number }>;
        searchBands?: Record<string, { topY?: number; bottomY?: number; rows?: any[] }>;
      };

      const systems = Array.isArray(body.systems) ? body.systems : [];
      if (systems.length === 0) {
        res.json({ sessionId: body.sessionId ?? '', resolvedSearchBands: {} });
        return;
      }

      const sanitizedBands = sanitizeLyricSearchBandsPayload(body.searchBands);
      const sanitizedChordBands = sanitizeChordSearchBandsPayload(body.chordSearchBands);
      const fallbackImg = resolveValidatedFallbackImage(body);
      const cached = await omrRuntime.getOrCreateCachedSession({
        sessionId: body.sessionId,
        fileBase64: fallbackImg.fileBase64,
        mimeType: fallbackImg.mimeType,
        filename: sanitizeDisplayFilename(body.filename),
      });

      const bodyFull = req.body as typeof body & {
        clefs?: any[];
        keyBoxes?: any[];
        timeSignature?: any;
        timeSignatures?: any[];
        barlines?: any[];
        beams?: any[];
        arcs?: any[];
      };

      const resolvedSearchBands = await omrRuntime.detectLyricBands(cached, systems, {
        clefs: Array.isArray(bodyFull.clefs) ? bodyFull.clefs : [],
        keyBoxes: Array.isArray(bodyFull.keyBoxes) ? bodyFull.keyBoxes : [],
        timeSignature: bodyFull.timeSignature,
        timeSignatures: Array.isArray(bodyFull.timeSignatures) ? bodyFull.timeSignatures : undefined,
        barlines: Array.isArray(bodyFull.barlines) ? bodyFull.barlines : [],
        noteheads: Array.isArray(body.noteheads) ? body.noteheads : [],
        beams: Array.isArray(bodyFull.beams) ? bodyFull.beams : [],
        rests: Array.isArray(body.rests) ? body.rests : [],
        arcs: Array.isArray(bodyFull.arcs) ? bodyFull.arcs : [],
        harmonies: Array.isArray(body.harmonies) ? body.harmonies : [],
        chordSearchBands: sanitizedChordBands,
        searchBands: Object.keys(sanitizedBands).length > 0 ? sanitizedBands : undefined,
      });

      res.json({
        sessionId: cached.sessionId,
        resolvedSearchBands,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Suchbereich-Analyse.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/guided/lyrics', async (req, res) => {
    try {
      const body = req.body as {
        sessionId?: string;
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        systems?: any[];
        clefs?: any[];
        keyBoxes?: any[];
        timeSignature?: any;
        timeSignatures?: any[];
        noteheads?: any[];
        rests?: any[];
        harmonies?: any[];
        chordSearchBands?: Record<string, { topY: number; bottomY: number }>;
        searchBands?: Record<string, { topY?: number; bottomY?: number; rows?: any[] }>;
        language?: unknown;
      };

      const systems = Array.isArray(body.systems) ? body.systems : [];
      if (systems.length === 0) {
        res.json({
          sessionId: body.sessionId ?? '',
          lyrics: [],
          scannedClusters: 0,
          verseCount: 0,
          resolvedSearchBands: {},
        });
        return;
      }

      const sanitizedBands = sanitizeLyricSearchBandsPayload(body.searchBands);
      const sanitizedChordBands = sanitizeChordSearchBandsPayload(body.chordSearchBands);
      const fallbackImg = resolveValidatedFallbackImage(body);

      const cached = await omrRuntime.getOrCreateCachedSession({
        sessionId: body.sessionId,
        fileBase64: fallbackImg.fileBase64,
        mimeType: fallbackImg.mimeType,
        filename: sanitizeDisplayFilename(body.filename),
      });

      const bodyFull = body as typeof body & {
        barlines?: any[];
        beams?: any[];
        arcs?: any[];
      };

      const result = await detectLyricsForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        {
          clefs: Array.isArray(body.clefs) ? body.clefs : [],
          keyBoxes: Array.isArray(body.keyBoxes) ? body.keyBoxes : [],
          timeSignature: body.timeSignature,
          timeSignatures: Array.isArray(body.timeSignatures) ? body.timeSignatures : undefined,
          barlines: Array.isArray(bodyFull.barlines) ? bodyFull.barlines : [],
          noteheads: Array.isArray(body.noteheads) ? body.noteheads : [],
          beams: Array.isArray(bodyFull.beams) ? bodyFull.beams : [],
          rests: Array.isArray(body.rests) ? body.rests : [],
          arcs: Array.isArray(bodyFull.arcs) ? bodyFull.arcs : [],
          harmonies: Array.isArray(body.harmonies) ? body.harmonies : [],
          chordSearchBands: sanitizedChordBands,
          searchBands: Object.keys(sanitizedBands).length > 0 ? sanitizedBands : undefined,
          language:
            body.language === 'deu' || body.language === 'eng' || body.language === 'deu+eng'
              ? body.language
              : 'deu+eng',
        }
      );

      res.json({
        sessionId: cached.sessionId,
        lyrics: result.lyrics,
        scannedClusters: result.scannedClusters,
        verseCount: result.verseCount,
        resolvedSearchBands: result.resolvedSearchBands,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Liedtext-Erkennung.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/omr/guided/step', async (req, res) => {
    try {
      const body = req.body as {
        sessionId?: string;
        fileBase64?: string;
        mimeType?: string;
        filename?: string;
        targetStep?: GuidedStepId;
        systems?: any[];
        barlines?: any[];
        noteheads?: any[];
        beams?: any[];
        rests?: any[];
        arcs?: any[];
        clefs?: any[];
        keyFifths?: number;
        keyBoxes?: any[];
        timeSignature?: any;
        timeSignatures?: any[];
        ledgerLines?: any[];
        beamSpans?: any[];
      };

      if (!body.targetStep) {
        res.status(400).json({ error: 'targetStep fehlt.' });
        return;
      }

      const fallbackImg = resolveValidatedFallbackImage(body);

      const patch = await omrRuntime.runGuidedStep({
        sessionId: body.sessionId,
        fileBase64: fallbackImg.fileBase64,
        mimeType: fallbackImg.mimeType,
        filename: sanitizeDisplayFilename(body.filename),
        targetStep: body.targetStep,
        systems: Array.isArray(body.systems) ? body.systems : [],
        barlines: Array.isArray(body.barlines) ? body.barlines : [],
        noteheads: Array.isArray(body.noteheads) ? body.noteheads : [],
        beams: Array.isArray(body.beams) ? body.beams : [],
        rests: Array.isArray(body.rests) ? body.rests : [],
        arcs: Array.isArray(body.arcs) ? body.arcs : [],
        clefs: Array.isArray(body.clefs) ? body.clefs : [],
        keyFifths: typeof body.keyFifths === 'number' && Number.isFinite(body.keyFifths) ? body.keyFifths : 0,
        keyBoxes: Array.isArray(body.keyBoxes) ? body.keyBoxes : [],
        timeSignature: body.timeSignature,
        timeSignatures: Array.isArray(body.timeSignatures) ? body.timeSignatures : undefined,
        ledgerLines: Array.isArray(body.ledgerLines) ? body.ledgerLines : undefined,
        beamSpans: Array.isArray(body.beamSpans) ? body.beamSpans : undefined,
      });

      res.json(patch);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Schritt-Erkennung.';
      res.status(422).json({ error: message });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  const distDir = path.resolve(APP_DIR, 'dist');
  if (process.env.NODE_ENV === 'production' || IS_DESKTOP_MODE) {
    app.use(express.static(distDir, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const cliPort = parseCliPort();
  const port = cliPort !== null ? cliPort : Number(process.env.PORT) || (IS_DESKTOP_MODE ? 0 : 3000);
  const host = IS_DESKTOP_MODE ? '127.0.0.1' : '0.0.0.0';

  const server = app.listen(port, host, () => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : port;
    const url = `http://127.0.0.1:${activePort}`;

    if (IS_DESKTOP_MODE) {
      try {
        writePrivateFileAtomic(
          SESSION_FILE_PATH,
          JSON.stringify({ pid: process.pid, port: activePort, url, startedAt: new Date().toISOString() })
        );
      } catch {
        // Non-fatal
      }
    }

    console.log(
      `ScoreBridge OMR Desktop (${omrRuntime.backend === 'rust-wasm-worker' ? 'Rust/WASM Worker' : 'Offline Classical CV'}) listening on ${url}`
    );
  });

  const cleanupSessionFile = () => {
    void omrRuntime.shutdown();
    if (!IS_DESKTOP_MODE) return;
    try {
      if (fs.existsSync(SESSION_FILE_PATH)) fs.unlinkSync(SESSION_FILE_PATH);
    } catch {
      // Ignore
    }
  };

  process.on('SIGINT', () => {
    cleanupSessionFile();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanupSessionFile();
    process.exit(0);
  });

  if (IS_DESKTOP_MODE && IS_AUTO_EXIT) {
    const timer = setInterval(() => {
      if (seenClientHeartbeat && Date.now() - lastHeartbeatAt > 45_000) {
        clearInterval(timer);
        cleanupSessionFile();
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 1000).unref();
      }
    }, 10_000);
    timer.unref();
  }
}

startServer();
