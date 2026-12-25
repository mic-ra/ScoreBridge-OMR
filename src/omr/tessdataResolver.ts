import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LyricOcrLanguage } from '../types/omr.ts';

const ALLOWED_OCR_LANGUAGES = new Set<LyricOcrLanguage>(['deu+eng', 'deu', 'eng']);
const DATA_SUBDIRS = ['4.0.0_best_int', '4.0.0'] as const;

export function normalizeOcrLanguage(raw?: unknown): LyricOcrLanguage {
  if (typeof raw === 'string' && ALLOWED_OCR_LANGUAGES.has(raw as LyricOcrLanguage)) {
    return raw as LyricOcrLanguage;
  }
  return 'deu+eng';
}

function getBaseSearchDirs(customDir?: string): string[] {
  const dirs: string[] = [];
  const pushUnique = (candidate?: string | null) => {
    if (!candidate || typeof candidate !== 'string') return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const resolved = path.resolve(trimmed);
    if (!dirs.includes(resolved)) dirs.push(resolved);
  };

  pushUnique(customDir);
  pushUnique(process.env.SCOREBRIDGE_TESSDATA_DIR);

  if (process.env.SCOREBRIDGE_APP_DIR) {
    pushUnique(path.join(process.env.SCOREBRIDGE_APP_DIR, 'tessdata'));
  }
  if (process.argv[1]) {
    try {
      pushUnique(path.join(path.dirname(path.resolve(process.argv[1])), 'tessdata'));
    } catch {
      // Ignore invalid argv[1]
    }
  }
  pushUnique(path.join(process.cwd(), 'tessdata'));
  return dirs;
}

function getModuleRoots(): string[] {
  const roots: string[] = [];
  const pushUnique = (candidate?: string | null) => {
    if (!candidate || typeof candidate !== 'string') return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const resolved = path.resolve(trimmed);
    if (!roots.includes(resolved)) roots.push(resolved);
  };

  pushUnique(process.env.SCOREBRIDGE_APP_DIR);
  if (process.argv[1]) {
    try {
      pushUnique(path.dirname(path.resolve(process.argv[1])));
    } catch {
      // Ignore invalid argv[1]
    }
  }
  pushUnique(process.cwd());
  return roots;
}

function isRegularExistingFile(filePath: string): boolean {
  try {
    const lstat = fs.lstatSync(filePath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) return false;
    return lstat.size > 0;
  } catch {
    return false;
  }
}

function resolvePrivateCombinedTessdataDir(): string {
  const dataDir = process.env.SCOREBRIDGE_DATA_DIR?.trim();
  const candidates: string[] = [];
  if (dataDir) {
    candidates.push(path.join(path.resolve(dataDir), 'tessdata-cache', 'deu-eng'));
  }
  const uidTag = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
  candidates.push(path.join(os.tmpdir(), `scorebridge-tessdata-${uidTag}-deu-eng`));

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) {
        const lstat = fs.lstatSync(dir);
        if (lstat.isSymbolicLink() || !lstat.isDirectory()) continue;
        if (typeof process.getuid === 'function' && lstat.uid !== process.getuid()) continue;
      } else {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      try {
        fs.chmodSync(dir, 0o700);
      } catch {
        // Windows ACLs already scope the user directory.
      }
      return dir;
    } catch {
      // Try next candidate
    }
  }

  return fs.mkdtempSync(path.join(os.tmpdir(), 'scorebridge-tessdata-'));
}

export function resolveLocalSingleLangFile(lang: 'deu' | 'eng', customDir?: string): string | null {
  const filename = `${lang}.traineddata.gz`;

  // 1. Direct tessdata folders (installer-managed or env-configured)
  for (const dir of getBaseSearchDirs(customDir)) {
    const direct = path.join(dir, filename);
    if (isRegularExistingFile(direct)) return direct;
    for (const sub of DATA_SUBDIRS) {
      const nested = path.join(dir, sub, filename);
      if (isRegularExistingFile(nested)) return nested;
    }
  }

  // 2. Installed @tesseract.js-data packages next to plugin or cwd
  const pkgName = lang === 'deu' ? '@tesseract.js-data/deu' : '@tesseract.js-data/eng';
  for (const root of getModuleRoots()) {
    for (const sub of DATA_SUBDIRS) {
      const candidate = path.join(root, 'node_modules', pkgName, sub, filename);
      if (isRegularExistingFile(candidate)) return candidate;
    }
  }

  return null;
}

export function getLocalTessdataAvailability(customDir?: string): {
  deu: boolean;
  eng: boolean;
  deuPath: string | null;
  engPath: string | null;
} {
  const deuPath = resolveLocalSingleLangFile('deu', customDir);
  const engPath = resolveLocalSingleLangFile('eng', customDir);
  return {
    deu: deuPath !== null,
    eng: engPath !== null,
    deuPath,
    engPath,
  };
}

export function resolveLocalTessdataSetup(
  requested: LyricOcrLanguage,
  customDir?: string
): { tessLang: string; langPath: string } | null {
  const safeLang = normalizeOcrLanguage(requested);

  if (safeLang === 'deu' || safeLang === 'eng') {
    const file = resolveLocalSingleLangFile(safeLang, customDir);
    if (!file) {
      console.warn(`[ocr] Lokale ${safeLang}.traineddata.gz nicht gefunden.`);
      return null;
    }
    return { tessLang: safeLang, langPath: path.dirname(file) };
  }

  const deuFile = resolveLocalSingleLangFile('deu', customDir);
  const engFile = resolveLocalSingleLangFile('eng', customDir);

  if (deuFile && engFile) {
    const deuDir = path.dirname(deuFile);
    const engDir = path.dirname(engFile);
    if (deuDir.toLowerCase() === engDir.toLowerCase()) {
      return { tessLang: 'deu+eng', langPath: deuDir };
    }

    // Tesseract requires combined traineddata files inside a single private langPath folder.
    const combinedDir = resolvePrivateCombinedTessdataDir();
    for (const [name, src] of [
      ['deu.traineddata.gz', deuFile],
      ['eng.traineddata.gz', engFile],
    ] as const) {
      const dst = path.join(combinedDir, name);
      if (!isRegularExistingFile(dst)) {
        fs.copyFileSync(src, dst);
        try {
          fs.chmodSync(dst, 0o600);
        } catch {
          // Ignore on filesystems without POSIX mode bits.
        }
      }
    }
    return { tessLang: 'deu+eng', langPath: combinedDir };
  }

  if (deuFile) {
    console.warn('[ocr] eng.traineddata.gz fehlt lokal — nutze Fallback deu.');
    return { tessLang: 'deu', langPath: path.dirname(deuFile) };
  }
  if (engFile) {
    console.warn('[ocr] deu.traineddata.gz fehlt lokal — nutze Fallback eng.');
    return { tessLang: 'eng', langPath: path.dirname(engFile) };
  }

  console.warn('[ocr] Weder deu.traineddata.gz noch eng.traineddata.gz lokal gefunden.');
  return null;
}
