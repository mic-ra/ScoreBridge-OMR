import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { runClassicalOfflineOmr } from './src/omr/classicalOmr.ts';
import {
  getOrCreateGuidedCachedSession,
  initGuidedOmrSession,
  runGuidedStepDetection,
} from './src/omr/guidedClassicalOmr.ts';
import { detectInstrumentNamesForSystems } from './src/omr/instrumentNameOcr.ts';
import { detectChordSymbolsForSystems } from './src/omr/chordSymbolOcr.ts';
import { detectLyricsForSystems, detectLyricBandsAndRowsForSystems } from './src/omr/lyricOcr.ts';
import { DEFAULT_PROJECT_STATE, generatePrdMarkdown } from './src/data/projectDefaults.ts';
import type {
  ChordNotationMode,
  ClefType,
  GuidedStepId,
  ProjectState,
} from './src/types/omr.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRD_PATH = path.resolve(__dirname, 'PRD.md');
const PROJECT_STATE_PATH = path.resolve(__dirname, 'project-state.json');

function ensureProjectFiles(): ProjectState {
  let state: ProjectState = DEFAULT_PROJECT_STATE;
  if (fs.existsSync(PROJECT_STATE_PATH)) {
    try {
      const raw = fs.readFileSync(PROJECT_STATE_PATH, 'utf-8');
      state = JSON.parse(raw) as ProjectState;
    } catch {
      state = DEFAULT_PROJECT_STATE;
    }
  } else {
    fs.writeFileSync(PROJECT_STATE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  }

  if (!fs.existsSync(PRD_PATH)) {
    fs.writeFileSync(PRD_PATH, generatePrdMarkdown(state), 'utf-8');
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
  ensureProjectFiles();

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'offline-guided-classical-cv' });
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
        pluginConfig:
          rawState.pluginConfig && typeof rawState.pluginConfig === 'object'
            ? {
                ...currentState.pluginConfig,
                ...rawState.pluginConfig,
                dpiTarget: Math.min(
                  600,
                  Math.max(72, Math.round(Number(rawState.pluginConfig.dpiTarget) || 300))
                ),
                uiLanguage: rawState.pluginConfig.uiLanguage === 'de' ? 'de' : 'en',
              }
            : currentState.pluginConfig,
      };

      fs.writeFileSync(PROJECT_STATE_PATH, JSON.stringify(nextState, null, 2), 'utf-8');
      const finalMarkdown = customMarkdown ?? generatePrdMarkdown(nextState);
      fs.writeFileSync(PRD_PATH, finalMarkdown, 'utf-8');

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

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `ScoreBridge OMR Studio (Offline Classical CV) listening on http://localhost:${port}`
    );
  });
}

startServer();
