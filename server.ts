import express from 'express';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runClassicalOfflineOmr } from './src/omr/classicalOmr.ts';
import {
  getOrCreateGuidedCachedSession,
  initGuidedOmrSession,
  runGuidedStepDetection,
} from './src/omr/guidedClassicalOmr.ts';
import { detectInstrumentNamesForSystems } from './src/omr/instrumentNameOcr.ts';
import { detectChordSymbolsForSystems } from './src/omr/chordSymbolOcr.ts';
import { detectLyricsForSystems, detectLyricBandsAndRowsForSystems } from './src/omr/lyricOcr.ts';
import { getLocalTessdataAvailability } from './src/omr/tessdataResolver.ts';
import { DEFAULT_PROJECT_STATE, generatePrdMarkdown } from './src/data/projectDefaults.ts';
import type {
  ChordNotationMode,
  ClefType,
  GuidedStepId,
  ProjectState,
  UiLanguage,
} from './src/types/omr.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLI_ARGS = process.argv.slice(2);
const IS_CHECK_MODE = CLI_ARGS.includes('--check');
const IS_DESKTOP_MODE =
  CLI_ARGS.includes('--desktop') || process.env.SCOREBRIDGE_STANDALONE === '1';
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
const PRD_PATH = path.join(DATA_DIR, 'PRD.md');
const PROJECT_STATE_PATH = path.join(DATA_DIR, 'project-state.json');

interface RuntimeDesktopConfig {
  uiLanguage: UiLanguage;
  musescorePath?: string;
  tessdataDir?: string;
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
  if (/[\x00-\x1f\x7f"&|;<>`$(){}\[\]\r\n]/.test(trimmed)) return false;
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
  const config: RuntimeDesktopConfig = { uiLanguage: 'en' };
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
        config.tessdataDir = path.resolve(parsed.tessdataDir.trim());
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

function ensureProjectFiles(): ProjectState {
  ensurePrivateDir(DATA_DIR);
  let state: ProjectState = DEFAULT_PROJECT_STATE;
  if (fs.existsSync(PROJECT_STATE_PATH)) {
    try {
      const raw = fs.readFileSync(PROJECT_STATE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as ProjectState & { pluginConfig?: any };
      if (!parsed.desktopConfig && parsed.pluginConfig) {
        parsed.desktopConfig = {
          targetMuseScore: parsed.pluginConfig.targetMuseScore ?? DEFAULT_PROJECT_STATE.desktopConfig.targetMuseScore,
          dpiTarget: parsed.pluginConfig.dpiTarget ?? DEFAULT_PROJECT_STATE.desktopConfig.dpiTarget,
          uiLanguage: parsed.pluginConfig.uiLanguage ?? DEFAULT_PROJECT_STATE.desktopConfig.uiLanguage,
        };
      }
      state = parsed;
    } catch {
      state = DEFAULT_PROJECT_STATE;
    }
  } else {
    writePrivateFileAtomic(PROJECT_STATE_PATH, JSON.stringify(state, null, 2));
  }

  if (!fs.existsSync(PRD_PATH)) {
    writePrivateFileAtomic(PRD_PATH, generatePrdMarkdown(state));
  }
  return state;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const MAX_DECODED_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_PRD_MARKDOWN_BYTES = 2 * 1024 * 1024;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

  ensureProjectFiles();

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (IS_DESKTOP_MODE) {
      const host = String(req.headers.host || '');
      if (host && !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)) {
        res.status(403).json({ error: 'Ungültiger Host-Header.' });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const origin = req.headers.origin;
        if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(origin)) {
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
      platform: process.platform,
      appVersion: DEFAULT_PROJECT_STATE.prdVersion,
      uiLanguage: cfg.uiLanguage,
      configuredMuseScorePath: cfg.musescorePath ?? null,
      musescoreDetectedPath: msTarget.path,
      musescoreSource: msTarget.source,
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
      const body = req.body as { uiLanguage?: unknown; musescorePath?: unknown };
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

      writeRuntimeConfig({
        uiLanguage: nextLang,
        musescorePath: nextMsPath,
      });

      const msTarget = resolveMuseScoreTarget();
      res.json({
        ok: true,
        uiLanguage: nextLang,
        configuredMuseScorePath: nextMsPath ?? null,
        musescoreDetectedPath: msTarget.path,
        musescoreSource: msTarget.source,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Einstellungen konnten nicht gespeichert werden.',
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

  app.get('/api/project', (_req, res) => {
    const state = ensureProjectFiles();
    const prdMarkdown = fs.readFileSync(PRD_PATH, 'utf-8');
    res.json({ state, prdMarkdown });
  });

  app.put('/api/project', (req, res) => {
    try {
      const rawState = req.body?.state as Partial<ProjectState> | undefined;
      const customMarkdown =
        typeof req.body?.prdMarkdown === 'string' ? req.body.prdMarkdown : undefined;

      if (!rawState || typeof rawState !== 'object' || !Array.isArray(rawState.requirements)) {
        res.status(400).json({ error: 'Ungültiges Projekt-Schema.' });
        return;
      }
      if (rawState.requirements.length > 200) {
        res.status(400).json({ error: 'Zu viele Anforderungen (max. 200).' });
        return;
      }
      if (Array.isArray(rawState.changelog) && rawState.changelog.length > 500) {
        res.status(400).json({ error: 'Zu viele Änderungsprotokoll-Einträge (max. 500).' });
        return;
      }
      if (customMarkdown && Buffer.byteLength(customMarkdown, 'utf-8') > MAX_PRD_MARKDOWN_BYTES) {
        res.status(413).json({ error: 'PRD-Markdown überschreitet das Limit von 2 MB.' });
        return;
      }

      const currentState = ensureProjectFiles();
      const safeRepoUrl = isSafeHttpUrl(rawState.musescoreRepoUrl)
        ? rawState.musescoreRepoUrl
        : currentState.musescoreRepoUrl;
      const rawDesktop = rawState.desktopConfig as Partial<ProjectState['desktopConfig']> | undefined;
      const legacyPlugin = (rawState as { pluginConfig?: Partial<ProjectState['desktopConfig']> }).pluginConfig;
      const incomingCfg = rawDesktop ?? legacyPlugin;

      const nextState: ProjectState = {
        ...currentState,
        prdVersion:
          typeof rawState.prdVersion === 'string' && rawState.prdVersion.length <= 40
            ? rawState.prdVersion
            : currentState.prdVersion,
        lastUpdated:
          typeof rawState.lastUpdated === 'string' && rawState.lastUpdated.length <= 40
            ? rawState.lastUpdated
            : currentState.lastUpdated,
        productName:
          typeof rawState.productName === 'string' && rawState.productName.length <= 200
            ? rawState.productName
            : currentState.productName,
        vision:
          typeof rawState.vision === 'string' && rawState.vision.length <= 2000
            ? rawState.vision
            : currentState.vision,
        musescoreRepoUrl: safeRepoUrl,
        architectureSummary:
          typeof rawState.architectureSummary === 'string' && rawState.architectureSummary.length <= 6000
            ? rawState.architectureSummary
            : currentState.architectureSummary,
        nonFunctionalReqs: Array.isArray(rawState.nonFunctionalReqs)
          ? rawState.nonFunctionalReqs.filter((s): s is string => typeof s === 'string').slice(0, 50)
          : currentState.nonFunctionalReqs,
        milestones: Array.isArray(rawState.milestones)
          ? rawState.milestones.slice(0, 50)
          : currentState.milestones,
        requirements: rawState.requirements,
        changelog: Array.isArray(rawState.changelog)
          ? rawState.changelog
          : currentState.changelog,
        desktopConfig:
          incomingCfg && typeof incomingCfg === 'object'
            ? {
                ...currentState.desktopConfig,
                ...incomingCfg,
                dpiTarget: Math.min(
                  600,
                  Math.max(72, Math.round(Number(incomingCfg.dpiTarget) || 300))
                ),
                uiLanguage: incomingCfg.uiLanguage === 'de' ? 'de' : 'en',
                ...(isSafeMuseScoreExecutable(incomingCfg.musescorePath)
                  ? { musescorePath: incomingCfg.musescorePath.trim() }
                  : {}),
              }
            : currentState.desktopConfig,
      };

      writePrivateFileAtomic(PROJECT_STATE_PATH, JSON.stringify(nextState, null, 2));
      const finalMarkdown = customMarkdown ?? generatePrdMarkdown(nextState);
      writePrivateFileAtomic(PRD_PATH, finalMarkdown);

      res.json({ state: nextState, prdMarkdown: finalMarkdown });
    } catch (err) {
      console.error('[project] Speicherfehler:', err);
      res.status(500).json({ error: 'Projektzustand konnte nicht gespeichert werden.' });
    }
  });

  app.post('/api/omr/recognize', (req, res) => {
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

      const result = runClassicalOfflineOmr(buffer, safeMime, {
        filename: typeof filename === 'string' ? path.basename(filename).slice(0, 200) : undefined,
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
      const safeFilename =
        typeof filename === 'string' && filename.trim()
          ? path.basename(filename.trim()).slice(0, 200)
          : 'Notenblatt';
      const session = initGuidedOmrSession(buffer, safeMime, safeFilename);

      try {
        const cached = getOrCreateGuidedCachedSession({ sessionId: session.sessionId });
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

      const cached = getOrCreateGuidedCachedSession({
        sessionId: body.sessionId,
        fileBase64: body.fileBase64,
        mimeType: body.mimeType,
        filename: body.filename,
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

      const sanitizedBands: Record<string, { topY: number; bottomY: number }> = Object.create(null);
      if (body.searchBands && typeof body.searchBands === 'object') {
        for (const [sysId, rawBand] of Object.entries(body.searchBands)) {
          if (UNSAFE_OBJECT_KEYS.has(sysId)) continue;
          if (
            rawBand &&
            typeof rawBand.topY === 'number' &&
            typeof rawBand.bottomY === 'number' &&
            Number.isFinite(rawBand.topY) &&
            Number.isFinite(rawBand.bottomY) &&
            rawBand.bottomY > rawBand.topY + 6
          ) {
            sanitizedBands[sysId] = { topY: rawBand.topY, bottomY: rawBand.bottomY };
          }
        }
      }

      const cached = getOrCreateGuidedCachedSession({
        sessionId: body.sessionId,
        fileBase64: body.fileBase64,
        mimeType: body.mimeType,
        filename: body.filename,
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
          searchBands: Object.keys(sanitizedBands).length > 0 ? sanitizedBands : undefined,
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
            ? rawBand.rows.filter(
                (r: any) =>
                  r &&
                  typeof r.yTop === 'number' &&
                  typeof r.yBottom === 'number' &&
                  r.yBottom > r.yTop + 4
              )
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

  app.post('/api/omr/guided/lyric-bands', (req, res) => {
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
      const cached = getOrCreateGuidedCachedSession({
        sessionId: body.sessionId,
        fileBase64: body.fileBase64,
        mimeType: body.mimeType,
        filename: body.filename,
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

      const resolvedSearchBands = detectLyricBandsAndRowsForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        {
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
          chordSearchBands: body.chordSearchBands,
          searchBands: Object.keys(sanitizedBands).length > 0 ? sanitizedBands : undefined,
        }
      );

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

      const cached = getOrCreateGuidedCachedSession({
        sessionId: body.sessionId,
        fileBase64: body.fileBase64,
        mimeType: body.mimeType,
        filename: body.filename,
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
          chordSearchBands: body.chordSearchBands,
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

  app.post('/api/omr/guided/step', (req, res) => {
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
      };

      if (!body.targetStep) {
        res.status(400).json({ error: 'targetStep fehlt.' });
        return;
      }

      const patch = runGuidedStepDetection({
        sessionId: body.sessionId,
        fileBase64: body.fileBase64,
        mimeType: body.mimeType,
        filename: body.filename,
        targetStep: body.targetStep,
        systems: body.systems ?? [],
        barlines: body.barlines ?? [],
        noteheads: body.noteheads ?? [],
        beams: body.beams ?? [],
        rests: body.rests ?? [],
        arcs: body.arcs ?? [],
        clefs: body.clefs ?? [],
        keyFifths: body.keyFifths ?? 0,
        keyBoxes: body.keyBoxes ?? [],
        timeSignature: body.timeSignature,
        timeSignatures: body.timeSignatures,
      });

      res.json(patch);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fehler bei der Schritt-Erkennung.';
      res.status(422).json({ error: message });
    }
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

    console.log(`ScoreBridge OMR Desktop (Offline Classical CV) listening on ${url}`);
  });

  const cleanupSessionFile = () => {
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
