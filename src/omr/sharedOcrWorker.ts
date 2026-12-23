import type { LyricOcrLanguage } from '../types/omr.ts';
import { normalizeOcrLanguage, resolveLocalTessdataSetup } from './tessdataResolver.ts';

export interface TesseractWordBox {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

export interface TesseractRecognizeResult {
  data: {
    text: string;
    confidence?: number;
    blocks?: Array<{
      paragraphs?: Array<{
        lines?: Array<{
          words?: TesseractWordBox[];
        }>;
      }>;
    }>;
  };
}

interface RawOcrWorkerLike {
  recognize: (
    image: Buffer,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>
  ) => Promise<TesseractRecognizeResult>;
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  terminate: () => Promise<unknown>;
}

export interface SharedOcrWorker {
  readonly language: LyricOcrLanguage;
  configure: (params: Record<string, string>, timeoutMs?: number) => Promise<void>;
  recognize: (
    image: Buffer,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>,
    timeoutMs?: number
  ) => Promise<TesseractRecognizeResult>;
  terminate: () => Promise<void>;
}

const DEFAULT_INIT_TIMEOUT_MS = 15_000;
const DEFAULT_SET_PARAMS_TIMEOUT_MS = 5_000;
const DEFAULT_RECOGNIZE_TIMEOUT_MS = 8_000;

interface CachedEntry {
  promise: Promise<SharedOcrWorker | null>;
  worker: SharedOcrWorker | null;
}

const workerCache = new Map<LyricOcrLanguage, CachedEntry>();

export function withOcrTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`OCR-Zeitüberschreitung (${label}, >${Math.round(timeoutMs)} ms).`));
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function wrapRawWorker(
  raw: RawOcrWorkerLike,
  language: LyricOcrLanguage,
  markBroken: () => void
): SharedOcrWorker {
  const lastParams = new Map<string, string>();
  let terminated = false;

  return {
    language,
    async configure(params: Record<string, string>, timeoutMs = DEFAULT_SET_PARAMS_TIMEOUT_MS) {
      if (terminated) throw new Error('OCR-Worker wurde bereits beendet.');
      const diff: Record<string, string> = {};
      let hasDiff = false;
      for (const [key, value] of Object.entries(params)) {
        const strVal = String(value);
        if (lastParams.get(key) !== strVal) {
          diff[key] = strVal;
          hasDiff = true;
        }
      }
      if (!hasDiff) return;
      try {
        await withOcrTimeout(raw.setParameters(diff), timeoutMs, 'setParameters');
        for (const [key, value] of Object.entries(diff)) {
          lastParams.set(key, value);
        }
      } catch (err) {
        markBroken();
        throw err;
      }
    },
    async recognize(
      image: Buffer,
      options?: Record<string, unknown>,
      output?: Record<string, boolean>,
      timeoutMs = DEFAULT_RECOGNIZE_TIMEOUT_MS
    ) {
      if (terminated) throw new Error('OCR-Worker wurde bereits beendet.');
      try {
        return await withOcrTimeout(raw.recognize(image, options, output), timeoutMs, 'recognize');
      } catch (err) {
        markBroken();
        throw err;
      }
    },
    async terminate() {
      if (terminated) return;
      terminated = true;
      try {
        await withOcrTimeout(raw.terminate(), 2000, 'terminate');
      } catch {
        // Best-effort worker shutdown
      }
    },
  };
}

export async function getSharedOcrWorker(
  requestedLang: LyricOcrLanguage = 'deu+eng',
  options: { logTag?: string; initTimeoutMs?: number } = {}
): Promise<SharedOcrWorker | null> {
  const safeLang = normalizeOcrLanguage(requestedLang);
  const existing = workerCache.get(safeLang);
  if (existing) {
    return existing.promise;
  }

  const logTag = options.logTag ?? 'ocr';
  const initTimeoutMs = options.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;

  const entry: CachedEntry = {
    promise: Promise.resolve(null),
    worker: null,
  };

  let broken = false;
  const markBroken = () => {
    if (broken) return;
    broken = true;
    const current = workerCache.get(safeLang);
    if (current === entry) {
      workerCache.delete(safeLang);
    }
  };

  entry.promise = (async () => {
    let rawWorker: RawOcrWorkerLike | null = null;
    try {
      const setup = resolveLocalTessdataSetup(safeLang);
      if (!setup) {
        console.warn(`[${logTag}] Keine lokalen Sprachdaten (${safeLang}) gefunden.`);
        markBroken();
        return null;
      }
      const tesseract = await import('tesseract.js');
      const initPromise = tesseract.createWorker(setup.tessLang, tesseract.OEM.LSTM_ONLY, {
        langPath: setup.langPath,
        gzip: true,
        cacheMethod: 'none',
        logger: () => undefined,
        errorHandler: () => {
          markBroken();
        },
      }) as Promise<unknown>;

      rawWorker = (await withOcrTimeout(
        initPromise,
        initTimeoutMs,
        `createWorker(${safeLang})`
      )) as RawOcrWorkerLike;

      if (broken) {
        try {
          await withOcrTimeout(rawWorker.terminate(), 1000, 'terminate-stale');
        } catch {
          // Ignore
        }
        return null;
      }

      const wrapped = wrapRawWorker(rawWorker, safeLang, markBroken);
      entry.worker = wrapped;
      return wrapped;
    } catch (err) {
      console.warn(`[${logTag}] Initialisierung (${safeLang}) fehlgeschlagen:`, err);
      markBroken();
      if (rawWorker) {
        try {
          await withOcrTimeout(rawWorker.terminate(), 1000, 'terminate-failed');
        } catch {
          // Ignore
        }
      }
      return null;
    }
  })();

  workerCache.set(safeLang, entry);
  return entry.promise;
}

export async function terminateSharedOcrWorkers(timeoutMs = 1500): Promise<void> {
  const entries = Array.from(workerCache.values());
  workerCache.clear();
  if (entries.length === 0) return;
  await Promise.allSettled(
    entries.map(async (entry) => {
      try {
        const resolved = entry.worker ?? (await withOcrTimeout(entry.promise, 400, 'await-init'));
        if (resolved) {
          await withOcrTimeout(resolved.terminate(), timeoutMs, 'terminate');
        }
      } catch {
        // Ignore shutdown timeout or failed init
      }
    })
  );
}
