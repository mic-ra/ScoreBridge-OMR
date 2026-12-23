import type { ChordKind, ChordNotationMode, GuidedHarmonyItem, Pitch } from '../types/omr.ts';

export interface ParsedChord {
  rootStep: Pitch['step'];
  rootAlter: number; // -2..2
  kind: ChordKind;
  kindText: string;
  bassStep?: Pitch['step'];
  bassAlter?: number;
  rawText: string;
  parenthesized?: boolean;
  notationHint?: 'de' | 'en';
}

const VALID_STEPS = new Set<Pitch['step']>(['C', 'D', 'E', 'F', 'G', 'A', 'B']);

/**
 * German pitch syllables mapped to MusicXML step + alter.
 * Checked longest-first before single-letter fallback.
 */
const GERMAN_SYLLABLES: Array<{ token: string; step: Pitch['step']; alter: number }> = [
  { token: 'cisis', step: 'C', alter: 2 },
  { token: 'disis', step: 'D', alter: 2 },
  { token: 'eisis', step: 'E', alter: 2 },
  { token: 'fisis', step: 'F', alter: 2 },
  { token: 'gisis', step: 'G', alter: 2 },
  { token: 'aisis', step: 'A', alter: 2 },
  { token: 'hisis', step: 'B', alter: 2 },
  { token: 'ceses', step: 'C', alter: -2 },
  { token: 'deses', step: 'D', alter: -2 },
  { token: 'eses', step: 'E', alter: -2 },
  { token: 'feses', step: 'F', alter: -2 },
  { token: 'geses', step: 'G', alter: -2 },
  { token: 'asas', step: 'A', alter: -2 },
  { token: 'heses', step: 'B', alter: -2 },
  { token: 'cis', step: 'C', alter: 1 },
  { token: 'dis', step: 'D', alter: 1 },
  { token: 'eis', step: 'E', alter: 1 },
  { token: 'fis', step: 'F', alter: 1 },
  { token: 'gis', step: 'G', alter: 1 },
  { token: 'ais', step: 'A', alter: 1 },
  { token: 'his', step: 'B', alter: 1 },
  { token: 'ces', step: 'C', alter: -1 },
  { token: 'des', step: 'D', alter: -1 },
  { token: 'ges', step: 'G', alter: -1 },
  { token: 'hes', step: 'B', alter: -1 },
  { token: 'es', step: 'E', alter: -1 },
  { token: 'as', step: 'A', alter: -1 },
];

/**
 * Clean common OCR quirks inside chord symbol tokens without losing musical meaning.
 */
export function normalizeChordOcrText(raw: string): string {
  let s = raw
    .trim()
    .replace(/\u266f/g, '#') // ♯
    .replace(/\u266d/g, 'b') // ♭
    .replace(/\u266e/g, '') // ♮
    .replace(/[º°]/g, '°')
    .replace(/[øØ]/g, 'ø')
    .replace(/[△Δ▲]/g, 'Δ')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '')
    .replace(/^\|+|\|+$/g, '')
    .replace(/^[.,;:!'"`]+|[.,;:!'"`]+$/g, '');

  // Strip balanced or stray outer parentheses/brackets (e.g. "(Gm)", "[Am7]", "(C7", "Dm)")
  let prev = '';
  while (s !== prev) {
    prev = s;
    if (
      (s.startsWith('(') && s.endsWith(')')) ||
      (s.startsWith('[') && s.endsWith(']')) ||
      (s.startsWith('{') && s.endsWith('}'))
    ) {
      s = s.slice(1, -1);
    } else if (s.startsWith('(') && !s.includes(')')) {
      s = s.slice(1);
    } else if (s.endsWith(')') && !s.includes('(')) {
      s = s.slice(0, -1);
    } else if (s.startsWith('[') && !s.includes(']')) {
      s = s.slice(1);
    } else if (s.endsWith(']') && !s.includes('[')) {
      s = s.slice(0, -1);
    }
    s = s.replace(/^[.,;:!'"`]+|[.,;:!'"`]+$/g, '');
  }
  return s;
}

/**
 * Detect whether a raw chord string is wrapped in balanced outer parentheses/brackets,
 * e.g. `(Gm)`, `( Gm )`, `[Am7]`, `(C(add9))` -> true; `C(add9)` -> false.
 */
export function detectOuterParentheses(raw: string): boolean {
  const compact = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/^[.,;:!'"`|]+|[.,;:!'"`|]+$/g, '');
  if (compact.length < 3) return false;
  const pairs: Array<[string, string]> = [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
  ];
  for (const [open, close] of pairs) {
    if (compact.startsWith(open) && compact.endsWith(close)) {
      let depth = 0;
      let wrapsAll = true;
      for (let i = 0; i < compact.length; i++) {
        if (compact[i] === open) depth++;
        else if (compact[i] === close) depth--;
        if (depth === 0 && i < compact.length - 1) {
          wrapsAll = false;
          break;
        }
      }
      if (wrapsAll && depth === 0) return true;
    }
  }
  return false;
}

/**
 * Heuristic page-level notation detector:
 * - Any `H`/`h` chord root or German accidental syllable (`Fis`, `Cis`, `Es`, `As`, `Des`, `Ges`, `Ces`, `B` paired with `H`) -> `'de'`
 * - Any `Bb` root/bass (or `B` without any `H` marker) -> `'en'`
 */
export function detectChordNotationMode(rawTexts: string[]): 'de' | 'en' {
  let deScore = 0;
  let enScore = 0;

  for (const raw of rawTexts) {
    const cleaned = normalizeChordOcrText(raw);
    if (!cleaned) continue;

    // Split optional slash bass
    const [head, bass] = cleaned.split('/');
    for (const part of [head, bass].filter(Boolean) as string[]) {
      if (/^[Hh](?![a-zA-Z]|$)/.test(part) || /^[Hh](?:m|maj|min|dim|aug|sus|add|7|6|5|9|°|ø|Δ|-)/.test(part)) {
        deScore += 4;
      }
      if (/^(?:Fis|Cis|Gis|Dis|Ais|His|Es|As|Des|Ges|Ces)(?:[^a-z]|$)/i.test(part)) {
        deScore += 3;
      }
      if (/^Bb(?:[^a-z]|$)/.test(part)) {
        enScore += 4;
      }
      if (/^[A-G]b(?:[^a-z]|$)/.test(part) && !/^Ab/.test(part)) {
        enScore += 1;
      }
      if (/^[A-G]#(?:[^a-z]|$)/.test(part)) {
        enScore += 1;
      }
      if (/^[A-G]maj7?/.test(part) || /^[A-G]min7?/.test(part)) {
        enScore += 0.5;
      }
      // Lowercase standalone German minor chords (e.g. "dm", "fis", "am", "em", "h")
      if (/^(?:a|c|d|e|f|g|h)(?:m|7|6|9|°|ø)?$/.test(part)) {
        deScore += 1.5;
      }
    }
  }

  return deScore > enScore ? 'de' : 'en';
}

export function resolveEffectiveChordNotation(
  mode: ChordNotationMode | undefined,
  harmonies: Array<{ rawText: string }> | undefined
): 'de' | 'en' {
  if (mode === 'de' || mode === 'en') return mode;
  return detectChordNotationMode((harmonies ?? []).map((h) => h.rawText));
}

function parsePitchToken(
  token: string,
  mode: 'de' | 'en',
  allowLowercaseMinor: boolean
): {
  step: Pitch['step'];
  alter: number;
  rest: string;
  impliedMinor: boolean;
  notationHint?: 'de' | 'en';
} | null {
  if (!token) return null;

  // 1. Check German pitch syllables first (Fis, Cis, Es, As, Des, Ges, Ces, ...)
  const lower = token.toLowerCase();
  for (const entry of GERMAN_SYLLABLES) {
    if (lower.startsWith(entry.token)) {
      const firstChar = token[0];
      const rest = token.slice(entry.token.length);
      // Avoid mis-parsing English words starting with "as" if followed by letters
      if (entry.token === 'as' && /^[a-z]{2,}/i.test(rest)) continue;
      if (entry.token === 'es' && /^[a-z]{2,}/i.test(rest)) continue;
      // Avoid mis-parsing "Add" / "Aug"
      if (entry.token === 'as' && rest.startsWith('u')) continue;
      // Require rest to be empty or valid chord suffix start
      if (rest && !/^(?:m|M|min|maj|dim|aug|sus|add|dur|moll|[0-9#b°øΔ+\-()\/]|$)/i.test(rest)) {
        continue;
      }
      const isLower = firstChar === firstChar.toLowerCase() && firstChar !== firstChar.toUpperCase();
      return {
        step: entry.step,
        alter: entry.alter,
        rest,
        impliedMinor: allowLowercaseMinor && isLower,
        notationHint: 'de',
      };
    }
  }

  // 2. Single-letter root/bass (`A..G` or German `H`/`h`)
  const first = token[0];
  const upper = first.toUpperCase();
  const isLower = first >= 'a' && first <= 'z';

  let step: Pitch['step'] | null = null;
  let alter = 0;
  let notationHint: 'de' | 'en' | undefined;

  if (upper === 'H') {
    step = 'B';
    alter = 0;
    notationHint = 'de';
  } else if (VALID_STEPS.has(upper as Pitch['step'])) {
    step = upper as Pitch['step'];
  } else {
    return null;
  }

  let cursor = 1;
  // Explicit accidental symbols `#`, `b` (or double `##`, `bb`, `x`)
  if (token.startsWith('##', cursor) || token[cursor] === 'x') {
    alter = 2;
    cursor += token[cursor] === 'x' ? 1 : 2;
  } else if (token.startsWith('bb', cursor)) {
    alter = -2;
    cursor += 2;
    if (step === 'B') notationHint = 'en';
  } else if (token[cursor] === '#') {
    alter = 1;
    cursor += 1;
  } else if (token[cursor] === 'b') {
    // Disambiguate `Bb` (always English B-flat) vs other flats like `Eb`, `Ab`, `Db`, `Gb`, `Cb`
    alter = -1;
    cursor += 1;
    if (step === 'B') notationHint = 'en';
  } else if (step === 'B' && upper === 'B') {
    // Unaltered `B` is ambiguous between DE (B-flat) and EN (B natural)!
    if (mode === 'de') {
      alter = -1;
      notationHint = 'de';
    } else {
      alter = 0;
      notationHint = 'en';
    }
  }

  // German uppercase/lowercase distinction: `B` = Bb, `b` = Bb minor in DE mode
  const rest = token.slice(cursor);
  return {
    step,
    alter,
    rest,
    impliedMinor: allowLowercaseMinor && isLower,
    notationHint,
  };
}

function parseKindSuffix(
  rawSuffix: string,
  impliedMinor: boolean
): { kind: ChordKind; kindText: string } | null {
  const s = rawSuffix.trim();

  if (!s) {
    return impliedMinor
      ? { kind: 'minor', kindText: 'm' }
      : { kind: 'major', kindText: '' };
  }

  // Parenthesized chord suffix/extension, e.g. C(maj7), C(7), C(add9), C(sus4), G(m7)
  const suffixParenMatch = s.match(/^\(([^()]+)\)$/);
  if (suffixParenMatch) {
    const inner = parseKindSuffix(suffixParenMatch[1], impliedMinor);
    if (inner) {
      return {
        kind: inner.kind,
        kindText: `(${inner.kindText || suffixParenMatch[1]})`,
      };
    }
  }

  // Minor chord with parenthesized extension, e.g. Cm(maj7), Cm(add9)
  const minorParenMatch = s.match(/^(?:m|min|-|moll)\(([^()]+)\)$/i);
  if (minorParenMatch && parseKindSuffix(minorParenMatch[1], false)) {
    return {
      kind: 'minor',
      kindText: `m(${minorParenMatch[1]})`,
    };
  }

  // Normalize German word markers & symbols
  if (/^(?:dur|maj)$/i.test(s) && s.length === 3) {
    return { kind: 'major', kindText: '' };
  }
  if (/^moll$/i.test(s)) {
    return { kind: 'minor', kindText: 'm' };
  }

  // Half-diminished (m7b5, ø, ø7)
  if (/^(?:ø7?|m7b5|min7b5|-7b5|m7\(b5\)|dim7b5)$/i.test(s)) {
    return { kind: 'half-diminished', kindText: 'ø7' };
  }
  // Diminished seventh (dim7, °7, o7)
  if (/^(?:dim7|°7|o7)$/i.test(s)) {
    return { kind: 'diminished-seventh', kindText: '°7' };
  }
  // Diminished (dim, °, o)
  if (/^(?:dim|°|o)$/i.test(s)) {
    return { kind: 'diminished', kindText: '°' };
  }
  // Augmented seventh (aug7, +7, 7#5)
  if (/^(?:aug7|\+7|7#5|7\+)$/i.test(s)) {
    return { kind: 'augmented-seventh', kindText: '+7' };
  }
  // Augmented (aug, +)
  if (/^(?:aug|\+)$/i.test(s)) {
    return { kind: 'augmented', kindText: '+' };
  }
  // Power chord
  if (s === '5') {
    return { kind: 'power', kindText: '5' };
  }
  // Suspended
  if (/^sus2$/i.test(s)) {
    return { kind: 'suspended-second', kindText: 'sus2' };
  }
  if (/^sus4?$/i.test(s)) {
    return { kind: 'suspended-fourth', kindText: 'sus4' };
  }
  if (/^7sus4?$/i.test(s)) {
    return { kind: 'suspended-fourth', kindText: '7sus4' };
  }
  // Major ninth
  if (/^(?:maj9|M9|Δ9|j9)$/.test(s) || /^maj9$/i.test(s)) {
    return { kind: 'major-ninth', kindText: 'maj9' };
  }
  // Major seventh
  if (/^(?:maj7|M7|Δ7|Δ|j7)$/.test(s) || /^maj7$/i.test(s)) {
    return { kind: 'major-seventh', kindText: 'maj7' };
  }
  // Minor ninth
  if (/^(?:m9|min9|-9)$/i.test(s) || (impliedMinor && s === '9')) {
    return { kind: 'minor-ninth', kindText: 'm9' };
  }
  // Minor seventh
  if (/^(?:m7|min7|-7|moll7)$/i.test(s) || (impliedMinor && s === '7')) {
    return { kind: 'minor-seventh', kindText: 'm7' };
  }
  // Minor sixth
  if (/^(?:m6|min6|-6)$/i.test(s) || (impliedMinor && s === '6')) {
    return { kind: 'minor-sixth', kindText: 'm6' };
  }
  // Minor triad
  if (/^(?:m|min|-|moll)$/.test(s) || /^min$/i.test(s)) {
    return { kind: 'minor', kindText: 'm' };
  }
  // Major sixth
  if (s === '6') {
    return { kind: 'major-sixth', kindText: '6' };
  }
  // Dominant ninth
  if (s === '9') {
    return { kind: 'dominant-ninth', kindText: '9' };
  }
  // Dominant seventh
  if (s === '7') {
    return { kind: 'dominant', kindText: '7' };
  }
  // Add9 / madd9 / m(add9)
  if (/^(?:add9|\(add9\))$/i.test(s)) {
    return { kind: impliedMinor ? 'minor' : 'major', kindText: impliedMinor ? 'madd9' : 'add9' };
  }
  if (/^(?:madd9|m\(add9\))$/i.test(s)) {
    return { kind: 'minor', kindText: 'madd9' };
  }
  // Common jazz/classical extensions preserved as `other` with text
  if (/^(?:m|min|maj|dim|aug|sus|add|Δ|°|ø|\+|-)?[0-9#b()+,]+$/i.test(s) && s.length <= 10) {
    return {
      kind: impliedMinor || /^m/i.test(s) ? 'minor' : 'other',
      kindText: impliedMinor && !/^m/i.test(s) ? `m${s}` : s,
    };
  }

  return null;
}

/**
 * Parse a single chord symbol string in German (`de`), English (`en`), or `auto` mode.
 */
export function parseChordSymbol(
  raw: string,
  mode: ChordNotationMode = 'auto'
): ParsedChord | null {
  const parenthesized = detectOuterParentheses(raw);
  const cleaned = normalizeChordOcrText(raw);
  if (!cleaned || cleaned.length > 18) return null;

  const effectiveMode: 'de' | 'en' =
    mode === 'auto' ? detectChordNotationMode([cleaned]) : mode;

  const slashParts = cleaned.split('/');
  if (slashParts.length > 2) return null;
  const [headToken, bassToken] = slashParts;

  const parsedHead = parsePitchToken(headToken, effectiveMode, true);
  if (!parsedHead) return null;

  const parsedKind = parseKindSuffix(parsedHead.rest, parsedHead.impliedMinor);
  if (!parsedKind) return null;

  let bassStep: Pitch['step'] | undefined;
  let bassAlter: number | undefined;
  if (bassToken) {
    const parsedBass = parsePitchToken(bassToken, effectiveMode, false);
    if (!parsedBass || parsedBass.rest.length > 0) return null;
    bassStep = parsedBass.step;
    bassAlter = parsedBass.alter;
  }

  return {
    rootStep: parsedHead.step,
    rootAlter: parsedHead.alter,
    kind: parsedKind.kind,
    kindText: parsedKind.kindText,
    bassStep,
    bassAlter,
    rawText: parenthesized ? `(${cleaned})` : cleaned,
    parenthesized: parenthesized || undefined,
    notationHint: parsedHead.notationHint,
  };
}

function formatPitchName(
  step: Pitch['step'],
  alter: number,
  mode: 'de' | 'en',
  accidentalStyle: 'ascii' | 'unicode'
): string {
  const sharp = accidentalStyle === 'unicode' ? '♯' : '#';
  const flat = accidentalStyle === 'unicode' ? '♭' : 'b';

  if (mode === 'de') {
    if (step === 'B') {
      if (alter === 0) return 'H';
      if (alter === -1) return 'B';
      if (alter === 1) return `H${sharp}`;
      if (alter === -2) return `B${flat}`;
      if (alter === 2) return `H${sharp}${sharp}`;
    }
  }

  if (alter === 1) return `${step}${sharp}`;
  if (alter === 2) return `${step}${sharp}${sharp}`;
  if (alter === -1) return `${step}${flat}`;
  if (alter === -2) return `${step}${flat}${flat}`;
  return step;
}

/**
 * Render a parsed chord (or GuidedHarmonyItem) into normalized German or English display text.
 */
export function formatChordSymbol(
  chord: Pick<ParsedChord, 'rootStep' | 'rootAlter' | 'kind' | 'bassStep' | 'bassAlter'> & {
    kindText?: string;
    parenthesized?: boolean;
  },
  mode: 'de' | 'en',
  accidentalStyle: 'ascii' | 'unicode' = 'unicode'
): string {
  const root = formatPitchName(chord.rootStep, chord.rootAlter, mode, accidentalStyle);
  const suffix = chord.kindText ?? '';
  const bass = chord.bassStep
    ? `/${formatPitchName(chord.bassStep, chord.bassAlter ?? 0, mode, accidentalStyle)}`
    : '';
  const core = `${root}${suffix}${bass}`;
  return chord.parenthesized ? `(${core})` : core;
}

/**
 * Map internal ChordKind to official MusicXML 4.0 `<kind>` value and optional display `text`.
 */
export function chordKindToMusicXml(
  kind: ChordKind,
  kindText?: string
): { value: string; text?: string } {
  const map: Record<ChordKind, { value: string; defaultText: string }> = {
    major: { value: 'major', defaultText: '' },
    minor: { value: 'minor', defaultText: 'm' },
    dominant: { value: 'dominant', defaultText: '7' },
    'major-seventh': { value: 'major-seventh', defaultText: 'maj7' },
    'minor-seventh': { value: 'minor-seventh', defaultText: 'm7' },
    diminished: { value: 'diminished', defaultText: '°' },
    'diminished-seventh': { value: 'diminished-seventh', defaultText: '°7' },
    'half-diminished': { value: 'half-diminished', defaultText: 'ø7' },
    augmented: { value: 'augmented', defaultText: '+' },
    'augmented-seventh': { value: 'augmented-seventh', defaultText: '+7' },
    'suspended-second': { value: 'suspended-second', defaultText: 'sus2' },
    'suspended-fourth': { value: 'suspended-fourth', defaultText: 'sus4' },
    'major-sixth': { value: 'major-sixth', defaultText: '6' },
    'minor-sixth': { value: 'minor-sixth', defaultText: 'm6' },
    'dominant-ninth': { value: 'dominant-ninth', defaultText: '9' },
    'major-ninth': { value: 'major-ninth', defaultText: 'maj9' },
    'minor-ninth': { value: 'minor-ninth', defaultText: 'm9' },
    power: { value: 'power', defaultText: '5' },
    other: { value: 'other', defaultText: '' },
  };
  const entry = map[kind] ?? map.major;
  const effectiveText = kindText !== undefined ? kindText : entry.defaultText;
  return effectiveText ? { value: entry.value, text: effectiveText } : { value: entry.value };
}

/**
 * Re-parse and re-format an array of GuidedHarmonyItem entries when the user switches DE/EN/Auto.
 */
export function reformatHarmoniesForMode(
  harmonies: GuidedHarmonyItem[],
  mode: ChordNotationMode
): GuidedHarmonyItem[] {
  const effective = resolveEffectiveChordNotation(mode, harmonies);
  return harmonies.map((h) => {
    const parsed = parseChordSymbol(h.rawText, mode);
    if (!parsed) {
      return {
        ...h,
        displayText: formatChordSymbol(h, effective, 'unicode'),
      };
    }
    const nextParenthesized = parsed.parenthesized ?? h.parenthesized;
    return {
      ...h,
      rootStep: parsed.rootStep,
      rootAlter: parsed.rootAlter,
      kind: parsed.kind,
      kindText: parsed.kindText,
      bassStep: parsed.bassStep,
      bassAlter: parsed.bassAlter,
      parenthesized: nextParenthesized || undefined,
      rawText: nextParenthesized && !parsed.rawText.startsWith('(') ? `(${parsed.rawText})` : parsed.rawText,
      displayText: formatChordSymbol(
        { ...parsed, parenthesized: nextParenthesized },
        effective,
        'unicode'
      ),
    };
  });
}
