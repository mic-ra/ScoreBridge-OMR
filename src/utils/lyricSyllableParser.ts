import type { GuidedLyricItem, LyricSyllabic } from '../types/omr.ts';

export interface ParsedLyricInput {
  rawText: string;
  text: string;
  displayText: string;
  syllabic: LyricSyllabic;
  extend: boolean;
  isExtendContinuation?: boolean;
  verseHint?: number;
}

const DASH_CHARS_REGEX = /[\u2010\u2011\u2012\u2013\u2014\u2212]/g;

/**
 * Normalizes hyphens/dashes and strips stray OCR noise around a lyric syllable token.
 */
export function normalizeLyricToken(raw: string): string {
  return (raw ?? '')
    .replace(DASH_CHARS_REGEX, '-')
    .replace(/[|¦]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a single lyric syllable input (e.g. `"grün"`, `"dei-"`, `"-ne"`, `"-ver-"`, `"2. Al-"`, `"neu_"`).
 * Leading `-` / trailing `-` encode MusicXML `<syllabic>` (`single | begin | middle | end`).
 */
export function parseLyricSyllableInput(
  input: string,
  explicitSyllabic?: LyricSyllabic
): ParsedLyricInput | null {
  let cleaned = normalizeLyricToken(input);
  if (!cleaned) return null;

  // Detect optional leading verse marker such as "1. Wort" or "2) Wort"
  let verseHint: number | undefined;
  const versePrefix = cleaned.match(/^(\d+)[.)]\s+(.+)$/);
  if (versePrefix) {
    const vNum = Number.parseInt(versePrefix[1], 10);
    if (Number.isFinite(vNum) && vNum >= 1 && vNum <= 16) {
      verseHint = vNum;
      cleaned = versePrefix[2].trim();
    }
  }

  // Standalone underscore(s) represent a melisma continuation note (MuseScore convention: "_")
  if (/^_+$/.test(cleaned)) {
    return {
      rawText: '_',
      text: '',
      displayText: '_',
      syllabic: 'single',
      extend: true,
      isExtendContinuation: true,
      verseHint,
    };
  }

  let extend = false;
  if (cleaned.endsWith('_') && cleaned.length > 1) {
    extend = true;
    cleaned = cleaned.slice(0, -1).trim();
  }

  const hasLeadingDash = cleaned.startsWith('-');
  const hasTrailingDash = cleaned.endsWith('-');

  let coreText = cleaned.replace(/^-+/, '').replace(/-+$/, '').trim();
  if (!coreText) return null;

  let syllabic: LyricSyllabic = explicitSyllabic ?? 'single';
  if (!explicitSyllabic) {
    if (hasLeadingDash && hasTrailingDash) {
      syllabic = 'middle';
    } else if (hasTrailingDash) {
      syllabic = 'begin';
    } else if (hasLeadingDash) {
      syllabic = 'end';
    } else {
      syllabic = 'single';
    }
  }

  const rawText = formatLyricRawText(coreText, syllabic, extend);
  const displayText = formatLyricDisplayText(coreText, syllabic, extend);

  return {
    rawText,
    text: coreText,
    displayText,
    syllabic,
    extend,
    isExtendContinuation: false,
    verseHint,
  };
}

export function formatLyricRawText(
  text: string,
  syllabic: LyricSyllabic,
  extend = false,
  isExtendContinuation = false
): string {
  if (isExtendContinuation) return '_';
  const clean = text.trim();
  let out = clean;
  if (syllabic === 'begin' || syllabic === 'middle') out = `${clean}-`;
  if (extend) out = `${out}_`;
  return out;
}

export function formatLyricDisplayText(
  text: string,
  syllabic: LyricSyllabic,
  extend = false,
  isExtendContinuation = false
): string {
  if (isExtendContinuation) return '_';
  const clean = text.trim();
  let out = clean;
  if (syllabic === 'begin' || syllabic === 'middle') out = `${clean}-`;
  if (extend) out = `${out}_`;
  return out;
}

export function getSyllabicLabel(syllabic: LyricSyllabic, lang: 'de' | 'en' = 'de'): string {
  if (lang === 'en') {
    switch (syllabic) {
      case 'single':
        return 'Single word';
      case 'begin':
        return 'Begin (syl-)';
      case 'middle':
        return 'Middle (syl-)';
      case 'end':
        return 'End (syl)';
    }
  }
  switch (syllabic) {
    case 'single':
      return 'Einzelwort';
    case 'begin':
      return 'Anfang (Silbe-)';
    case 'middle':
      return 'Mitte (Silbe-)';
    case 'end':
      return 'Ende (Silbe)';
  }
}

/**
 * Computes consistent reading order for GuidedLyricItem[] (by system Y, then verse, then X).
 */
export function sortGuidedLyrics(
  lyrics: GuidedLyricItem[],
  systemOrder?: Map<string, number>
): GuidedLyricItem[] {
  return [...lyrics].sort((a, b) => {
    if (a.systemId !== b.systemId && systemOrder) {
      const sa = systemOrder.get(a.systemId) ?? 0;
      const sb = systemOrder.get(b.systemId) ?? 0;
      if (sa !== sb) return sa - sb;
    }
    if (a.verse !== b.verse) return a.verse - b.verse;
    return a.x - b.x;
  });
}

export interface LyricNoteSlot {
  slotIndex: number;
  systemId: string;
  x: number;
  anchorNoteId: string;
  anchorY: number;
  noteIds: string[];
}

/**
 * Groups simultaneous chord/multi-voice noteheads within a system into ordered lyric columns.
 * MusicXML attaches `<lyric>` to one rhythmic column (preferring voice 1 or lowest notehead for the stemless anchor line).
 */
export function getLyricNoteSlotsForSystem(
  systemId: string,
  noteheads: Array<{ id: string; systemId: string; x: number; y: number; voice?: string | number; voices?: number[] }>,
  avgGap = 12
): LyricNoteSlot[] {
  const sysNotes = noteheads
    .filter((n) => n.systemId === systemId)
    .sort((a, b) => a.x - b.x || a.y - b.y);
  if (sysNotes.length === 0) return [];

  const mergeTolX = Math.max(5, avgGap * 0.65);
  const groups: Array<{ notes: typeof sysNotes }> = [];
  for (const nh of sysNotes) {
    const prev = groups[groups.length - 1];
    if (prev && Math.abs(nh.x - prev.notes[0].x) <= mergeTolX) {
      prev.notes.push(nh);
    } else {
      groups.push({ notes: [nh] });
    }
  }

  return groups.map((g, idx) => {
    const primaryVoice =
      g.notes.find((n) => !n.voices || n.voices.includes(1) || n.voice === 'v1' || n.voice === 'upper') ??
      g.notes[0];
    const bottomNote = g.notes.reduce((acc, cur) => (cur.y > acc.y ? cur : acc), g.notes[0]);
    const avgX = Math.round(g.notes.reduce((s, n) => s + n.x, 0) / g.notes.length);
    return {
      slotIndex: idx,
      systemId,
      x: avgX,
      anchorNoteId: primaryVoice.id,
      anchorY: Math.round(bottomNote.y),
      noteIds: g.notes.map((n) => n.id),
    };
  });
}

/**
 * Formats a concise row-start label combining assigned verses and repeats (e.g. "1.", "1.+2.", "1. (2. Mal)").
 */
export function formatLyricRowLabel(
  verses: number[] = [1],
  repeats: number[] = [],
  explicitLabel?: string,
  lang: 'de' | 'en' = 'de'
): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  const cleanVerses = Array.from(
    new Set(verses.filter((v) => Number.isFinite(v) && v >= 1))
  ).sort((a, b) => a - b);
  const cleanRepeats = Array.from(
    new Set(repeats.filter((r) => Number.isFinite(r) && r >= 1))
  ).sort((a, b) => a - b);

  let versePart = '';
  if (cleanVerses.length === 1) {
    versePart = `${cleanVerses[0]}.`;
  } else if (cleanVerses.length > 1) {
    const isContiguous =
      cleanVerses.length >= 3 &&
      cleanVerses[cleanVerses.length - 1] - cleanVerses[0] === cleanVerses.length - 1;
    versePart = isContiguous
      ? `${cleanVerses[0]}.–${cleanVerses[cleanVerses.length - 1]}.`
      : cleanVerses.map((v) => `${v}.`).join('+');
  }

  let repeatPart = '';
  if (cleanRepeats.length > 0) {
    repeatPart =
      lang === 'en'
        ? `${cleanRepeats.map((r) => `${r}x`).join('+')}`
        : `${cleanRepeats.map((r) => `${r}.`).join('+')} Mal`;
  }

  if (versePart && repeatPart) return `${versePart} (${repeatPart})`;
  if (versePart) return versePart;
  if (repeatPart) return repeatPart;
  return '1.';
}

/**
 * Infers contextual hyphenation (`single` / `begin` / `middle` / `end`) across a single row's left-to-right cells.
 * Keeps explicit leading/trailing `-` intact while auto-completing `dei-` + `ne` -> `begin` + `end` (or `middle`).
 */
export function resolveRowSyllabics<
  T extends {
    x: number;
    text: string;
    rawText: string;
    syllabic: LyricSyllabic;
    extend?: boolean;
    isExtendContinuation?: boolean;
  }
>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let prevContinuesWord = false;
  return sorted.map((item) => {
    const normalized = normalizeLyricToken(item.rawText || item.text);
    const isCont = Boolean(
      item.isExtendContinuation ||
        /^_+$/.test(normalized) ||
        (item.text.trim() === '' && item.extend)
    );
    if (isCont) {
      return {
        ...item,
        text: '',
        syllabic: 'single' as LyricSyllabic,
        extend: true,
        isExtendContinuation: true,
        rawText: '_',
        displayText: '_',
      };
    }

    const hasLeadingDash = normalized.startsWith('-');
    const hasTrailingDash = normalized.replace(/_+$/, '').endsWith('-');
    const extend = Boolean(item.extend || normalized.endsWith('_'));
    const core = normalized.replace(/^[-_]+/, '').replace(/[-_]+$/, '').trim() || item.text.trim();

    let syllabic: LyricSyllabic;
    if (hasTrailingDash) {
      syllabic = prevContinuesWord ? 'middle' : 'begin';
    } else if (prevContinuesWord || hasLeadingDash) {
      syllabic = 'end';
    } else {
      syllabic = 'single';
    }

    prevContinuesWord = syllabic === 'begin' || syllabic === 'middle';
    const rawText = formatLyricRawText(core, syllabic, extend, false);
    const displayText = formatLyricDisplayText(core, syllabic, extend, false);
    return {
      ...item,
      text: core,
      syllabic,
      extend: extend || undefined,
      isExtendContinuation: undefined,
      rawText,
      displayText,
    };
  });
}

export interface SplitSyllableToken {
  text: string;
  hasTrailingDash: boolean;
  extend: boolean;
  isExtendContinuation?: boolean;
}

/**
 * Splits a running lyric line or merged OCR word on whitespace and hyphens (`-`),
 * keeping punctuation attached to its syllable (e.g. `"o,"`, `"ter."`) and merging standalone `-`
 * onto the preceding syllable (e.g. `"Tan - nen - baum"` -> `["Tan-", "nen-", "baum"]`).
 */
export function splitLyricTextIntoSyllables(raw: string): SplitSyllableToken[] {
  const normalized = normalizeLyricToken(raw);
  if (!normalized) return [];

  const result: SplitSyllableToken[] = [];
  const words = normalized.split(/\s+/).filter(Boolean);

  for (const word of words) {
    // Standalone hyphen connects previous and next syllable
    if (/^-+$/.test(word)) {
      if (result.length > 0) {
        result[result.length - 1].hasTrailingDash = true;
      }
      continue;
    }

    // Standalone underscore creates a dedicated melisma continuation note ("_")
    if (/^_+$/.test(word)) {
      result.push({
        text: '',
        hasTrailingDash: false,
        extend: true,
        isExtendContinuation: true,
      });
      continue;
    }

    let wordExtend = false;
    let working = word;
    if (working.endsWith('_') && working.length > 1) {
      wordExtend = true;
      working = working.slice(0, -1);
    }

    // Strip leading dashes without creating empty tokens (e.g. "-nen-" -> "nen-")
    working = working.replace(/^-+/, '');
    if (!working) continue;

    // Split on one or more hyphens; trailing dash keeps continuation flag on the last part
    const endsWithDash = /-+$/.test(working);
    const segments = working.split(/-+/).filter((s) => s.length > 0);
    if (segments.length === 0) continue;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i].trim();
      if (!seg) continue;
      const isLast = i === segments.length - 1;
      const hasTrailingDash = !isLast || endsWithDash;
      result.push({
        text: seg,
        hasTrailingDash,
        extend: isLast && wordExtend,
      });
    }
  }

  return result;
}

/**
 * Formats a single row's left-to-right syllables into editable running text with hyphenation preserved
 * (e.g. `Oh Tan-nen-baum o, Tan-nen-baum wie grün sind dei-ne Blät-ter.`).
 */
export function formatRowSyllablesToRunningText(
  items: Array<
    Pick<
      GuidedLyricItem,
      'x' | 'text' | 'rawText' | 'syllabic' | 'extend' | 'isExtendContinuation'
    >
  >
): string {
  if (items.length === 0) return '';
  const resolved = resolveRowSyllabics(items);
  let out = '';
  for (let i = 0; i < resolved.length; i++) {
    const item = resolved[i];
    const isLast = i === resolved.length - 1;
    if (item.isExtendContinuation) {
      out = i === 0 ? '_' : `${out} _`;
      continue;
    }
    const continues = item.syllabic === 'begin' || item.syllabic === 'middle';
    const piece = `${item.text}${continues ? '-' : ''}${item.extend ? '_' : ''}`;
    if (i === 0) {
      out = piece;
    } else {
      const prev = resolved[i - 1];
      const prevContinues =
        !prev.isExtendContinuation && (prev.syllabic === 'begin' || prev.syllabic === 'middle');
      out += prevContinues ? piece : ` ${piece}`;
    }
    if (isLast && continues && !out.endsWith('-')) {
      out += '-';
    }
  }
  return out;
}

/**
 * Parses an edited running verse line into structured MusicXML-ready syllables.
 */
export function parseRunningLineToParsedSyllables(lineText: string): ParsedLyricInput[] {
  const split = splitLyricTextIntoSyllables(lineText);
  let prevContinues = false;
  return split.map((tok) => {
    if (tok.isExtendContinuation) {
      return {
        rawText: '_',
        text: '',
        displayText: '_',
        syllabic: 'single' as LyricSyllabic,
        extend: true,
        isExtendContinuation: true,
      };
    }
    let syllabic: LyricSyllabic;
    if (tok.hasTrailingDash) {
      syllabic = prevContinues ? 'middle' : 'begin';
    } else if (prevContinues) {
      syllabic = 'end';
    } else {
      syllabic = 'single';
    }
    prevContinues = syllabic === 'begin' || syllabic === 'middle';
    return {
      rawText: formatLyricRawText(tok.text, syllabic, tok.extend, false),
      text: tok.text,
      displayText: formatLyricDisplayText(tok.text, syllabic, tok.extend, false),
      syllabic,
      extend: tok.extend,
      isExtendContinuation: false,
    };
  });
}

/**
 * Returns IDs of lower (non-topmost) staves within every grand-staff group (curly brace `{`).
 * Piano/organ accompaniment staves typically have lyrics only under the upper staff unless detected.
 */
export function getGrandStaffLowerSystemIds(
  systems: Array<{
    id: string;
    leftTopY: number;
    rightTopY: number;
    staffGroupType?: 'single' | 'system' | 'bracket' | 'grand-staff';
    grandStaffGroupId?: string;
  }>
): Set<string> {
  const byGroup = new Map<string, Array<{ id: string; midTopY: number }>>();
  for (const sys of systems) {
    if (sys.staffGroupType !== 'grand-staff' || !sys.grandStaffGroupId) continue;
    const list = byGroup.get(sys.grandStaffGroupId) ?? [];
    list.push({ id: sys.id, midTopY: (sys.leftTopY + sys.rightTopY) / 2 });
    byGroup.set(sys.grandStaffGroupId, list);
  }
  const lowerIds = new Set<string>();
  for (const group of byGroup.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.midTopY - b.midTopY);
    for (let i = 1; i < group.length; i++) {
      lowerIds.add(group[i].id);
    }
  }
  return lowerIds;
}

/**
 * After an automatic lyric-band scan, persists `lyricsEnabled: false` on lower grand-staff
 * staves that remained `undefined` and produced no detected search band.
 * Leaves explicit `true`/`false` choices untouched.
 */
export function syncAutoGrandStaffLyricsEnabled<
  T extends {
    id: string;
    leftTopY: number;
    rightTopY: number;
    staffGroupType?: 'single' | 'system' | 'bracket' | 'grand-staff';
    grandStaffGroupId?: string;
    lyricsEnabled?: boolean;
  },
>(systems: T[], resolvedBands: Record<string, unknown>): T[] {
  const lowerIds = getGrandStaffLowerSystemIds(systems);
  if (lowerIds.size === 0) return systems;
  let changed = false;
  const next = systems.map((sys) => {
    if (sys.lyricsEnabled !== undefined || !lowerIds.has(sys.id)) return sys;
    if (Object.prototype.hasOwnProperty.call(resolvedBands, sys.id)) return sys;
    changed = true;
    return { ...sys, lyricsEnabled: false };
  });
  return changed ? next : systems;
}
