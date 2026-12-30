import type { InstrumentTranspose, UiLanguage } from '../types/omr.ts';

export type InstrumentCategory =
  | 'Tasten'
  | 'Streicher'
  | 'Holzbläser'
  | 'Blechbläser'
  | 'Gesang & Chor'
  | 'Zupf & Schlagwerk';

export interface InstrumentOption {
  name: string;
  abbreviation?: string;
  canonicalGroup?: string;
  category: InstrumentCategory;
  aliases?: string[];
  defaultClef?: 'treble' | 'bass' | 'alto';
  isGrandStaff?: boolean;
  transpose?: InstrumentTranspose;
  midiProgram?: number; // General MIDI 1..128
  isPercussion?: boolean;
}

export const INSTRUMENT_CATEGORIES: InstrumentCategory[] = [
  'Tasten',
  'Streicher',
  'Holzbläser',
  'Blechbläser',
  'Gesang & Chor',
  'Zupf & Schlagwerk',
];

export const COMMON_INSTRUMENTS: InstrumentOption[] = [
  // Tasten
  { name: 'Klavier', abbreviation: 'Klav.', canonicalGroup: 'klavier', category: 'Tasten', aliases: ['klav', 'klav.', 'pf', 'pf.', 'klavier'], isGrandStaff: true, midiProgram: 1 },
  { name: 'Piano', abbreviation: 'Pno.', canonicalGroup: 'klavier', category: 'Tasten', aliases: ['piano', 'pno', 'pno.', 'pianoforte'], isGrandStaff: true, midiProgram: 1 },
  { name: 'Flügel', abbreviation: 'Flg.', canonicalGroup: 'klavier', category: 'Tasten', aliases: ['fluegel', 'grand piano'], isGrandStaff: true, midiProgram: 1 },
  { name: 'Orgel', abbreviation: 'Org.', category: 'Tasten', aliases: ['org', 'org.', 'organ'], isGrandStaff: true, midiProgram: 20 },
  { name: 'Cembalo', abbreviation: 'Cemb.', category: 'Tasten', aliases: ['cemb', 'cemb.', 'harpsichord', 'klavecin'], isGrandStaff: true, midiProgram: 7 },
  { name: 'E-Piano', abbreviation: 'E-Pno.', category: 'Tasten', aliases: ['electric piano', 'epiano', 'rhodes'], isGrandStaff: true, midiProgram: 5 },
  { name: 'Akkordeon', abbreviation: 'Akk.', category: 'Tasten', aliases: ['akk', 'akk.', 'accordion'], isGrandStaff: true, midiProgram: 22 },
  { name: 'Celesta', abbreviation: 'Cel.', category: 'Tasten', aliases: ['cel', 'cel.'], isGrandStaff: true, transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 9 },
  { name: 'Harmonium', abbreviation: 'Harm.', category: 'Tasten', aliases: ['harm', 'harm.'], isGrandStaff: true, midiProgram: 21 },

  // Streicher
  { name: 'Violine', abbreviation: 'Vl.', category: 'Streicher', aliases: ['vl', 'vl.', 'vln', 'vln.', 'violin', 'geige'], defaultClef: 'treble', midiProgram: 41 },
  { name: 'Violine 1', abbreviation: 'Vl. 1', category: 'Streicher', aliases: ['vl 1', 'vl. 1', 'vl. i', 'violine i', 'violin 1', 'violin i'], defaultClef: 'treble', midiProgram: 41 },
  { name: 'Violine 2', abbreviation: 'Vl. 2', category: 'Streicher', aliases: ['vl 2', 'vl. 2', 'vl. ii', 'violine ii', 'violin 2', 'violin ii'], defaultClef: 'treble', midiProgram: 41 },
  { name: 'Bratsche', abbreviation: 'Br.', canonicalGroup: 'viola', category: 'Streicher', aliases: ['br', 'br.', 'va', 'va.', 'viola'], defaultClef: 'alto', midiProgram: 42 },
  { name: 'Viola', abbreviation: 'Vla.', canonicalGroup: 'viola', category: 'Streicher', aliases: ['vla', 'vla.', 'va', 'va.', 'bratsche'], defaultClef: 'alto', midiProgram: 42 },
  { name: 'Violoncello', abbreviation: 'Vc.', canonicalGroup: 'cello', category: 'Streicher', aliases: ['vc', 'vc.', 'vlc', 'vlc.', 'cello'], defaultClef: 'bass', midiProgram: 43 },
  { name: 'Cello', abbreviation: 'Vc.', canonicalGroup: 'cello', category: 'Streicher', aliases: ['vcl', 'vc', 'vc.', 'violoncello'], defaultClef: 'bass', midiProgram: 43 },
  { name: 'Kontrabass', abbreviation: 'Kb.', category: 'Streicher', aliases: ['kb', 'kb.', 'cb', 'cb.', 'db', 'double bass', 'contrabass'], defaultClef: 'bass', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 44 },
  { name: 'Harfe', abbreviation: 'Hf.', category: 'Streicher', aliases: ['hf', 'hf.', 'hp', 'hp.', 'harp'], isGrandStaff: true, midiProgram: 47 },

  // Holzbläser
  { name: 'Flöte', abbreviation: 'Fl.', canonicalGroup: 'floete', category: 'Holzbläser', aliases: ['fl', 'fl.', 'flote', 'flute', 'querflöte', 'querflote'], defaultClef: 'treble', midiProgram: 74 },
  { name: 'Querflöte', abbreviation: 'Qfl.', canonicalGroup: 'floete', category: 'Holzbläser', aliases: ['qfl', 'qfl.', 'flöte', 'flote'], defaultClef: 'treble', midiProgram: 74 },
  { name: 'Piccolo', abbreviation: 'Picc.', category: 'Holzbläser', aliases: ['picc', 'picc.', 'piccoloflöte'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 73 },
  { name: 'Altflöte', abbreviation: 'Afl.', category: 'Holzbläser', aliases: ['afl', 'afl.', 'altflote', 'alto flute'], defaultClef: 'treble', transpose: { diatonic: -3, chromatic: -5 }, midiProgram: 74 },
  { name: 'Oboe', abbreviation: 'Ob.', category: 'Holzbläser', aliases: ['ob', 'ob.', 'oboe'], defaultClef: 'treble', midiProgram: 69 },
  { name: 'Oboe d’amore', abbreviation: 'Ob. d’am.', category: 'Holzbläser', aliases: ['ob d amore', 'ob d am', 'oboe damore', 'oboe d\'amore', 'oboe d amore', 'liebesoboe'], defaultClef: 'treble', transpose: { diatonic: -2, chromatic: -3 }, midiProgram: 69 },
  { name: 'Englischhorn', abbreviation: 'Eh.', category: 'Holzbläser', aliases: ['eh', 'eh.', 'engl. horn', 'englisch horn', 'cor anglais', 'english horn'], defaultClef: 'treble', transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 70 },
  { name: 'Klarinette', abbreviation: 'Kl.', category: 'Holzbläser', aliases: ['kl', 'kl.', 'cl', 'cl.', 'klar', 'klar.', 'clarinet'], defaultClef: 'treble', midiProgram: 72 },
  { name: 'Klarinette in B', abbreviation: 'Kl. (B)', category: 'Holzbläser', aliases: ['klar in b', 'kl. in b', 'cl. in bb', 'bb clarinet', 'b-klarinette'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 72 },
  { name: 'Klarinette in A', abbreviation: 'Kl. (A)', category: 'Holzbläser', aliases: ['klar in a', 'kl. in a', 'cl. in a', 'a-klarinette'], defaultClef: 'treble', transpose: { diatonic: -2, chromatic: -3 }, midiProgram: 72 },
  { name: 'Bassklarinette', abbreviation: 'Bkl.', category: 'Holzbläser', aliases: ['bkl', 'bkl.', 'bcl', 'bcl.', 'bass clarinet'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 72 },
  { name: 'Fagott', abbreviation: 'Fg.', category: 'Holzbläser', aliases: ['fg', 'fg.', 'fag', 'fag.', 'bsn', 'bsn.', 'bassoon'], defaultClef: 'bass', midiProgram: 71 },
  { name: 'Kontrafagott', abbreviation: 'Kfg.', category: 'Holzbläser', aliases: ['kfg', 'kfg.', 'cbsn', 'contrabassoon'], defaultClef: 'bass', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 71 },
  { name: 'Blockflöte', abbreviation: 'Blfl.', category: 'Holzbläser', aliases: ['blfl', 'blfl.', 'recorder'], defaultClef: 'treble', midiProgram: 75 },
  { name: 'Sopranblockflöte', abbreviation: 'Sblfl.', category: 'Holzbläser', aliases: ['sblfl', 'soprano recorder', 'descant recorder'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 75 },
  { name: 'Altblockflöte', abbreviation: 'Ablfl.', category: 'Holzbläser', aliases: ['ablfl', 'alto recorder', 'treble recorder'], defaultClef: 'treble', midiProgram: 75 },
  { name: 'Tenorblockflöte', abbreviation: 'Tblfl.', category: 'Holzbläser', aliases: ['tblfl', 'tenor recorder'], defaultClef: 'treble', midiProgram: 75 },
  { name: 'Bassblockflöte', abbreviation: 'Bblfl.', category: 'Holzbläser', aliases: ['bblfl', 'bass recorder'], defaultClef: 'bass', midiProgram: 75 },
  { name: 'Saxophon', abbreviation: 'Sax.', category: 'Holzbläser', aliases: ['sax', 'sax.', 'saxophone'], defaultClef: 'treble', midiProgram: 66 },
  { name: 'Sopransaxophon', abbreviation: 'S-Sax.', category: 'Holzbläser', aliases: ['s-sax', 'ssax', 'soprano sax'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 65 },
  { name: 'Altsaxophon', abbreviation: 'A-Sax.', category: 'Holzbläser', aliases: ['a-sax', 'asax', 'alto sax'], defaultClef: 'treble', transpose: { diatonic: -5, chromatic: -9 }, midiProgram: 66 },
  { name: 'Tenorsaxophon', abbreviation: 'T-Sax.', category: 'Holzbläser', aliases: ['t-sax', 'tsax', 'tenor sax'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 67 },
  { name: 'Baritonsaxophon', abbreviation: 'Bar-Sax.', category: 'Holzbläser', aliases: ['bar-sax', 'bsax', 'baritone sax'], defaultClef: 'treble', transpose: { diatonic: -5, chromatic: -9, octaveChange: -1 }, midiProgram: 68 },

  // Blechbläser
  { name: 'Horn', abbreviation: 'Hn.', category: 'Blechbläser', aliases: ['hn', 'hn.', 'hr', 'hr.', 'waldhorn', 'french horn'], defaultClef: 'treble', transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 61 },
  { name: 'Horn in F', abbreviation: 'Hn. (F)', category: 'Blechbläser', aliases: ['hn in f', 'f-horn', 'horn f'], defaultClef: 'treble', transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 61 },
  { name: 'Trompete', abbreviation: 'Trp.', category: 'Blechbläser', aliases: ['tr', 'tr.', 'trp', 'trp.', 'tpt', 'tpt.', 'trumpet'], defaultClef: 'treble', midiProgram: 57 },
  { name: 'Trompete in B', abbreviation: 'Trp. (B)', category: 'Blechbläser', aliases: ['trp in b', 'bb trumpet', 'b-trompete'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 57 },
  { name: 'Flügelhorn', abbreviation: 'Flgh.', category: 'Blechbläser', aliases: ['flgh', 'flgh.', 'flugelhorn'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 57 },
  { name: 'Tenorhorn', abbreviation: 'Th.', category: 'Blechbläser', aliases: ['th', 'th.', 'ten.h.'], defaultClef: 'treble', transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 58 },
  { name: 'Bariton', abbreviation: 'Bar.', category: 'Blechbläser', aliases: ['bar', 'bar.', 'baritone'], defaultClef: 'bass', midiProgram: 58 },
  { name: 'Euphonium', abbreviation: 'Euph.', category: 'Blechbläser', aliases: ['euph', 'euph.'], defaultClef: 'bass', midiProgram: 58 },
  { name: 'Posaune', abbreviation: 'Pos.', category: 'Blechbläser', aliases: ['pos', 'pos.', 'tbn', 'tbn.', 'trb', 'trombone'], defaultClef: 'bass', midiProgram: 58 },
  { name: 'Bassposaune', abbreviation: 'Bpos.', category: 'Blechbläser', aliases: ['bpos', 'bpos.', 'btbn', 'bass trombone'], defaultClef: 'bass', midiProgram: 58 },
  { name: 'Tuba', abbreviation: 'Tba.', category: 'Blechbläser', aliases: ['tb', 'tb.', 'tba', 'tba.'], defaultClef: 'bass', midiProgram: 59 },

  // Gesang & Chor
  { name: 'Gesang', abbreviation: 'Ges.', category: 'Gesang & Chor', aliases: ['voc', 'voc.', 'voice', 'vocal', 'melodie', 'singstimme'], defaultClef: 'treble', midiProgram: 53 },
  { name: 'Stimme', abbreviation: 'St.', category: 'Gesang & Chor', aliases: ['st.', 'singstimme', 'voice'], defaultClef: 'treble', midiProgram: 53 },
  { name: 'Sopran', abbreviation: 'S.', category: 'Gesang & Chor', aliases: ['s', 's.', 'sop', 'sop.', 'soprano'], defaultClef: 'treble', midiProgram: 53 },
  { name: 'Alt', abbreviation: 'A.', category: 'Gesang & Chor', aliases: ['a', 'a.', 'alto'], defaultClef: 'treble', midiProgram: 53 },
  { name: 'Tenor', abbreviation: 'T.', category: 'Gesang & Chor', aliases: ['t', 't.', 'ten', 'ten.'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 53 },
  { name: 'Bass', abbreviation: 'B.', category: 'Gesang & Chor', aliases: ['b', 'b.', 'bs'], defaultClef: 'bass', midiProgram: 53 },
  { name: 'Chor', abbreviation: 'Ch.', category: 'Gesang & Chor', aliases: ['choir', 'ch.', 'satb'], defaultClef: 'treble', midiProgram: 53 },
  { name: 'Solo', abbreviation: 'Solo', category: 'Gesang & Chor', aliases: ['solist', 'solostimme'], defaultClef: 'treble', midiProgram: 53 },

  // Zupf & Schlagwerk
  { name: 'Gitarre', abbreviation: 'Git.', category: 'Zupf & Schlagwerk', aliases: ['git', 'git.', 'gtr', 'gtr.', 'guitar'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 25 },
  { name: 'E-Gitarre', abbreviation: 'E-Git.', category: 'Zupf & Schlagwerk', aliases: ['egit', 'electric guitar'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 28 },
  { name: 'E-Bass', abbreviation: 'E-Bass', category: 'Zupf & Schlagwerk', aliases: ['ebass', 'bassgitarre', 'electric bass'], defaultClef: 'bass', transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 34 },
  { name: 'Mandoline', abbreviation: 'Mand.', category: 'Zupf & Schlagwerk', aliases: ['mand', 'mand.', 'mandolin'], defaultClef: 'treble', midiProgram: 26 },
  { name: 'Pauke', abbreviation: 'Pk.', category: 'Zupf & Schlagwerk', aliases: ['pk', 'pk.', 'pauken', 'timp', 'timp.', 'timpani'], defaultClef: 'bass', midiProgram: 48 },
  { name: 'Schlagzeug', abbreviation: 'Schlzg.', category: 'Zupf & Schlagwerk', aliases: ['dr', 'dr.', 'drums', 'drumset', 'schlzg'], defaultClef: 'bass', midiProgram: 1, isPercussion: true },
  { name: 'Xylophon', abbreviation: 'Xyl.', category: 'Zupf & Schlagwerk', aliases: ['xyl', 'xyl.', 'xylophone'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 14 },
  { name: 'Vibraphon', abbreviation: 'Vib.', category: 'Zupf & Schlagwerk', aliases: ['vib', 'vib.', 'vibraphone'], defaultClef: 'treble', midiProgram: 12 },
  { name: 'Marimba', abbreviation: 'Mar.', category: 'Zupf & Schlagwerk', aliases: ['mar', 'mar.', 'marimbaphon'], defaultClef: 'treble', midiProgram: 13 },
  { name: 'Glockenspiel', abbreviation: 'Glsp.', category: 'Zupf & Schlagwerk', aliases: ['glsp', 'glsp.', 'glock'], defaultClef: 'treble', transpose: { diatonic: 0, chromatic: 0, octaveChange: 2 }, midiProgram: 10 },
  { name: 'Triangel', abbreviation: 'Trg.', category: 'Zupf & Schlagwerk', aliases: ['trg', 'trg.', 'triangle'], midiProgram: 1, isPercussion: true },
  { name: 'Becken', abbreviation: 'Bck.', category: 'Zupf & Schlagwerk', aliases: ['bck', 'bck.', 'cym', 'cymbals'], midiProgram: 1, isPercussion: true },
];

export interface TransposePreset {
  key: string;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  value?: InstrumentTranspose;
}

export const TRANSPOSE_PRESETS: TransposePreset[] = [
  { key: 'concert', label: 'Klingend (C)', labelEn: 'Concert pitch (C)', shortLabel: '', shortLabelEn: '' },
  { key: 'bb', label: 'In B (−2 HT, Klar./Trp.)', labelEn: 'In Bb (−2 ST, Clar./Tpt.)', shortLabel: 'in B', shortLabelEn: 'in Bb', value: { diatonic: -1, chromatic: -2 } },
  { key: 'a', label: 'In A (−3 HT, Klar. A / Ob. d’am.)', labelEn: 'In A (−3 ST, Clar. A / Ob. d’am.)', shortLabel: 'in A', shortLabelEn: 'in A', value: { diatonic: -2, chromatic: -3 } },
  { key: 'g', label: 'In G (−5 HT, Altflöte)', labelEn: 'In G (−5 ST, Alto flute)', shortLabel: 'in G', shortLabelEn: 'in G', value: { diatonic: -3, chromatic: -5 } },
  { key: 'f', label: 'In F (−7 HT, Horn / Engl. H.)', labelEn: 'In F (−7 ST, Horn / Engl. H.)', shortLabel: 'in F', shortLabelEn: 'in F', value: { diatonic: -4, chromatic: -7 } },
  { key: 'eb', label: 'In Es (−9 HT, Alt-Sax.)', labelEn: 'In Eb (−9 ST, Alto sax.)', shortLabel: 'in Es', shortLabelEn: 'in Eb', value: { diatonic: -5, chromatic: -9 } },
  { key: 'bb-8vb', label: 'In B tief (−2 HT, −8va)', labelEn: 'In Bb low (−2 ST, −8va)', shortLabel: 'in B (-8va)', shortLabelEn: 'in Bb (-8va)', value: { diatonic: -1, chromatic: -2, octaveChange: -1 } },
  { key: 'eb-8vb', label: 'In Es tief (−9 HT, −8va)', labelEn: 'In Eb low (−9 ST, −8va)', shortLabel: 'in Es (-8va)', shortLabelEn: 'in Eb (-8va)', value: { diatonic: -5, chromatic: -9, octaveChange: -1 } },
  { key: '8vb', label: 'Oktave tiefer (−8va)', labelEn: 'Octave lower (−8va)', shortLabel: '-8va', shortLabelEn: '-8va', value: { diatonic: 0, chromatic: 0, octaveChange: -1 } },
  { key: '8va', label: 'Oktave höher (+8va)', labelEn: 'Octave higher (+8va)', shortLabel: '+8va', shortLabelEn: '+8va', value: { diatonic: 0, chromatic: 0, octaveChange: 1 } },
  { key: '15ma', label: '2 Oktaven höher (+15ma)', labelEn: '2 octaves higher (+15ma)', shortLabel: '+15ma', shortLabelEn: '+15ma', value: { diatonic: 0, chromatic: 0, octaveChange: 2 } },
];

export function normalizeInstrumentText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/ae/g, 'ä')
    .replace(/oe/g, 'ö')
    .replace(/ue/g, 'ü')
    .replace(/ß/g, 'ss')
    .replace(/[.,;:!?()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function foldUmlauts(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .replace(/[.,;:!?()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export function filterInstruments(query: string): InstrumentOption[] {
  const qNorm = normalizeInstrumentText(query);
  const qFold = foldUmlauts(query);
  if (!qNorm) return COMMON_INSTRUMENTS;

  return COMMON_INSTRUMENTS.filter((opt) => {
    const nameNorm = normalizeInstrumentText(opt.name);
    const nameFold = foldUmlauts(opt.name);
    if (nameNorm.includes(qNorm) || nameFold.includes(qFold)) return true;
    const catFold = foldUmlauts(opt.category);
    if (catFold.includes(qFold)) return true;
    if (opt.aliases) {
      return opt.aliases.some(
        (al) => normalizeInstrumentText(al).includes(qNorm) || foldUmlauts(al).includes(qFold)
      );
    }
    return false;
  });
}

export interface InstrumentAbbreviationOption {
  abbreviation: string;
  names: string[];
  category: InstrumentCategory;
  isGrandStaff?: boolean;
}

export function filterInstrumentAbbreviations(query: string): InstrumentAbbreviationOption[] {
  const qNorm = normalizeInstrumentText(query);
  const qFold = foldUmlauts(query);

  const grouped = new Map<string, InstrumentAbbreviationOption>();
  for (const opt of COMMON_INSTRUMENTS) {
    if (!opt.abbreviation) continue;
    const key = `${opt.category}::${opt.abbreviation.toLowerCase()}`;
    const existing = grouped.get(key);
    if (existing) {
      if (!existing.names.includes(opt.name)) existing.names.push(opt.name);
      if (opt.isGrandStaff) existing.isGrandStaff = true;
    } else {
      grouped.set(key, {
        abbreviation: opt.abbreviation,
        names: [opt.name],
        category: opt.category,
        isGrandStaff: opt.isGrandStaff,
      });
    }
  }

  const all = Array.from(grouped.values());
  if (!qNorm) return all;

  return all.filter((entry) => {
    if (
      normalizeInstrumentText(entry.abbreviation).includes(qNorm) ||
      foldUmlauts(entry.abbreviation).includes(qFold)
    ) {
      return true;
    }
    if (foldUmlauts(entry.category).includes(qFold)) return true;
    return entry.names.some(
      (n) => normalizeInstrumentText(n).includes(qNorm) || foldUmlauts(n).includes(qFold)
    );
  });
}

export function findInstrumentOption(query?: string | null): InstrumentOption | undefined {
  if (!query) return undefined;
  const qFold = foldUmlauts(query);
  if (!qFold) return undefined;

  // 1. Exact name match
  for (const opt of COMMON_INSTRUMENTS) {
    if (foldUmlauts(opt.name) === qFold) return opt;
  }
  // 2. Exact abbreviation match
  for (const opt of COMMON_INSTRUMENTS) {
    if (opt.abbreviation && foldUmlauts(opt.abbreviation) === qFold) return opt;
  }
  // 3. Exact alias match
  for (const opt of COMMON_INSTRUMENTS) {
    if (opt.aliases?.some((al) => foldUmlauts(al) === qFold)) return opt;
  }
  return undefined;
}

export function getInstrumentAbbreviation(name?: string | null): string | undefined {
  const opt = findInstrumentOption(name);
  return opt?.abbreviation;
}

export function getInstrumentTranspose(name?: string | null): InstrumentTranspose | undefined {
  const opt = findInstrumentOption(name);
  return opt?.transpose ? { ...opt.transpose } : undefined;
}

export function getInstrumentMidiProgram(name?: string | null): number | undefined {
  const opt = findInstrumentOption(name);
  return opt?.midiProgram;
}

export function isInstrumentPercussion(name?: string | null): boolean {
  return Boolean(findInstrumentOption(name)?.isPercussion);
}

export function isNonZeroTranspose(t?: InstrumentTranspose | null): boolean {
  if (!t) return false;
  return t.diatonic !== 0 || t.chromatic !== 0 || (t.octaveChange ?? 0) !== 0;
}

export function getTransposePresetKey(t?: InstrumentTranspose | null): string {
  if (!isNonZeroTranspose(t)) return 'concert';
  const match = TRANSPOSE_PRESETS.find(
    (p) =>
      p.value &&
      p.value.diatonic === t!.diatonic &&
      p.value.chromatic === t!.chromatic &&
      (p.value.octaveChange ?? 0) === (t!.octaveChange ?? 0)
  );
  return match?.key ?? 'custom';
}

export function parseTransposePresetKey(key: string): InstrumentTranspose | undefined {
  const preset = TRANSPOSE_PRESETS.find((p) => p.key === key);
  return preset?.value ? { ...preset.value } : undefined;
}

export function getTransposeLabel(
  t?: InstrumentTranspose | null,
  language: UiLanguage = 'de'
): string | null {
  if (!isNonZeroTranspose(t)) return null;
  const preset = TRANSPOSE_PRESETS.find(
    (p) =>
      p.value &&
      p.value.diatonic === t!.diatonic &&
      p.value.chromatic === t!.chromatic &&
      (p.value.octaveChange ?? 0) === (t!.octaveChange ?? 0)
  );
  if (preset) return language === 'en' ? preset.shortLabelEn : preset.shortLabel;
  const totalSemi = t!.chromatic + (t!.octaveChange ?? 0) * 12;
  return `${totalSemi > 0 ? '+' : ''}${totalSemi} ${language === 'en' ? 'ST' : 'HT'}`;
}

/**
 * Returns a canonical instrument key suitable for matching full names, abbreviations,
 * and close synonyms (e.g. "Flöte" and "Fl.", or "Piano", "Pno." and "Klavier") across
 * accolades and pages.
 */
export function getCanonicalInstrumentKey(name?: string | null): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  const opt = findInstrumentOption(trimmed);
  if (opt) {
    return foldUmlauts(opt.canonicalGroup ?? opt.name);
  }
  const folded = foldUmlauts(trimmed);
  return folded || null;
}

export function doInstrumentNamesMatch(
  a?: string | null,
  b?: string | null
): boolean {
  const keyA = getCanonicalInstrumentKey(a);
  const keyB = getCanonicalInstrumentKey(b);
  if (!keyA || !keyB) return false;
  return keyA === keyB;
}

export interface OcrInstrumentMatch {
  name: string;
  abbreviation?: string;
  option?: InstrumentOption;
  matchedFromAlias: boolean;
}

/**
 * Cleans raw OCR output and snaps to a known instrument name + abbreviation when similarity is high.
 * Returns null if the OCR text appears to be pure noise / non-word artifacts.
 */
export function matchOcrInstrumentNameDetails(rawText: string): OcrInstrumentMatch | null {
  const cleaned = rawText
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[|¦_=~^<>\\/{}[\]]+/g, ' ')
    .replace(/[’‘`´]/g, '’')
    .replace(/^[^A-Za-zÄÖÜäöüß]+/, '')
    .replace(/[^A-Za-zÄÖÜäöüß0-9.’'\- ]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2) return null;
  const letterCount = (cleaned.match(/[A-Za-zÄÖÜäöüß]/g) ?? []).length;
  if (letterCount < 2 || letterCount / cleaned.length < 0.55) return null;

  const folded = foldUmlauts(cleaned);
  // Common single-char OCR confusions on serif music fonts (rn->m, 0->o, l/1->i)
  const deConfused = folded
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/cl/g, 'd');

  // Exact match check: prefer exact name over abbreviation/alias so "Piano" stays "Piano"
  for (const opt of COMMON_INSTRUMENTS) {
    const nFold = foldUmlauts(opt.name);
    if (folded === nFold || deConfused === nFold) {
      return {
        name: opt.name,
        abbreviation: opt.abbreviation,
        option: opt,
        matchedFromAlias: false,
      };
    }
  }
  for (const opt of COMMON_INSTRUMENTS) {
    const extras = [
      ...(opt.abbreviation ? [opt.abbreviation] : []),
      ...(opt.aliases ?? []),
    ];
    for (const cand of extras) {
      const cFold = foldUmlauts(cand);
      if (cFold.length < 2) continue;
      if (folded === cFold || deConfused === cFold) {
        return {
          name: opt.name,
          abbreviation: opt.abbreviation ?? cleaned,
          option: opt,
          matchedFromAlias: true,
        };
      }
    }
  }

  let bestOption: InstrumentOption | null = null;
  let bestScore = 0;
  let bestIsAlias = false;

  for (const opt of COMMON_INSTRUMENTS) {
    const candidates: Array<{ value: string; isAlias: boolean }> = [
      { value: opt.name, isAlias: false },
      ...(opt.abbreviation ? [{ value: opt.abbreviation, isAlias: true }] : []),
      ...(opt.aliases ?? []).map((value) => ({ value, isAlias: true })),
    ];
    for (const cand of candidates) {
      const cFold = foldUmlauts(cand.value);
      if (cFold.length < 2) continue;
      // Require longer length for fuzzy matching so short aliases like "s" or "b" never misfire
      if (cFold.length < 4 && Math.abs(cFold.length - folded.length) > 0) continue;

      const distRaw = levenshtein(folded, cFold);
      const distFix = levenshtein(deConfused, cFold);
      const dist = Math.min(distRaw, distFix);
      const maxLen = Math.max(folded.length, cFold.length);
      const sim = 1 - dist / maxLen;
      if (sim > bestScore) {
        bestScore = sim;
        bestOption = opt;
        bestIsAlias = cand.isAlias;
      }
    }
  }

  if (bestOption && bestScore >= 0.68) {
    return {
      name: bestOption.name,
      abbreviation: bestOption.abbreviation,
      option: bestOption,
      matchedFromAlias: bestIsAlias,
    };
  }

  // Fallback: keep cleaned OCR string only if it looks like a plausible word (starts with letter)
  if (/^[A-ZÄÖÜa-zäöüß][A-Za-zÄÖÜäöüß0-9.’'\- ]{2,32}$/.test(cleaned)) {
    const normalizedName = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    return {
      name: normalizedName,
      abbreviation: cleaned.endsWith('.') && cleaned.length <= 10 ? normalizedName : undefined,
      matchedFromAlias: false,
    };
  }
  return null;
}

/**
 * Cleans raw OCR output and snaps to a known instrument name when similarity is high.
 * Returns null if the OCR text appears to be pure noise / non-word artifacts.
 */
export function matchOcrInstrumentName(rawText: string): string | null {
  return matchOcrInstrumentNameDetails(rawText)?.name ?? null;
}
