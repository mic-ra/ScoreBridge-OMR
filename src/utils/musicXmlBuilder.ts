import {
  doInstrumentNamesMatch,
  getCanonicalInstrumentKey,
  getInstrumentAbbreviation,
  getInstrumentMidiProgram,
  getInstrumentTranspose,
  isInstrumentPercussion,
  isNonZeroTranspose,
} from '../data/instruments.ts';
import type {
  ClefType,
  NoteType,
  OmrHarmony,
  OmrMeasure,
  OmrNote,
  OmrScorePart,
  OmrScoreResult,
  Pitch,
} from '../types/omr.ts';
import { chordKindToMusicXml } from './chordSymbolParser.ts';

const DIVISIONS = 64; // 64 divisions per quarter note (supports down to double-dotted 64th notes cleanly)

const TYPE_TO_DIVISIONS: Record<NoteType, number> = {
  whole: 256,
  half: 128,
  quarter: 64,
  eighth: 32,
  '16th': 16,
  '32nd': 8,
  '64th': 4,
};

const ALLOWED_DYNAMICS = new Set([
  'p', 'pp', 'ppp', 'pppp', 'ppppp', 'pppppp',
  'f', 'ff', 'fff', 'ffff', 'fffff', 'ffffff',
  'mp', 'mf', 'sf', 'sfp', 'sfpp', 'fp', 'rf', 'rfz', 'sfz', 'sffz', 'fz', 'n', 'pf', 'sfzp',
]);
const ALLOWED_NOTE_TYPES = new Set<string>(['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th']);
const ALLOWED_SYLLABICS = new Set<string>(['single', 'begin', 'middle', 'end']);
const ALLOWED_STEPS = new Set<string>(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
const ALLOWED_STEMS = new Set<string>(['up', 'down', 'double']);

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeStep(step: string): string {
  const upper = String(step || 'C').toUpperCase();
  return ALLOWED_STEPS.has(upper) ? upper : 'C';
}

function safeNoteType(type: string): NoteType {
  return (ALLOWED_NOTE_TYPES.has(type) ? type : 'quarter') as NoteType;
}

export function noteTypeToBeats(type: NoteType, dots = 0): number {
  const base: Record<NoteType, number> = {
    whole: 4,
    half: 2,
    quarter: 1,
    eighth: 0.5,
    '16th': 0.25,
    '32nd': 0.125,
    '64th': 0.0625,
  };
  let b = base[type] ?? 1;
  if (dots === 1) b *= 1.5;
  if (dots === 2) b *= 1.75;
  return b;
}

function noteDurationDivisions(note: OmrNote): number {
  const baseDiv = TYPE_TO_DIVISIONS[note.type] ?? 64;
  if (note.dots === 1) return Math.round(baseDiv * 1.5);
  if (note.dots === 2) return Math.round(baseDiv * 1.75);
  return baseDiv;
}

function renderPitchXml(pitch: Pitch): string {
  const safeAlter = Number.isFinite(pitch.alter) ? Math.max(-2, Math.min(2, Math.round(pitch.alter ?? 0))) : 0;
  const safeOctave = Number.isFinite(pitch.octave) ? Math.max(0, Math.min(9, Math.round(pitch.octave))) : 4;
  const alterLine =
    safeAlter !== 0
      ? `\n          <alter>${safeAlter}</alter>`
      : '';
  return `        <pitch>
          <step>${safeStep(pitch.step)}</step>${alterLine}
          <octave>${safeOctave}</octave>
        </pitch>`;
}

function renderSingleNoteXml(
  note: OmrNote,
  pitchOverride?: Pitch,
  isChord = false,
  multiStaffPart = false
): string {
  const dur = noteDurationDivisions(note);
  const staffNum = note.staff ?? 1;
  const rawVoice = note.voice ?? 1;
  const voiceNum = multiStaffPart ? rawVoice + (staffNum - 1) * 4 : rawVoice;
  const safeType = safeNoteType(note.type);
  const dotCount = Math.max(0, Math.min(2, Math.round(note.dots ?? 0)));
  const dotTags = Array.from({ length: dotCount }, () => '        <dot/>').join('\n');
  const staffTag = multiStaffPart ? `\n        <staff>${staffNum}</staff>` : '';

  if (note.isRest) {
    return `      <note>
        <rest/>
        <duration>${dur}</duration>
        <voice>${voiceNum}</voice>
        <type>${safeType}</type>${dotTags ? `\n${dotTags}` : ''}${staffTag}
      </note>`;
  }

  const p = pitchOverride ?? note.pitch ?? { step: 'C', octave: 4 };
  const chordTag = isChord ? '\n        <chord/>' : '';
  const tieTag =
    note.tie === 'start' || note.tie === 'stop'
      ? `\n        <tie type="${note.tie}"/>`
      : note.tie === 'continue'
        ? `\n        <tie type="stop"/>\n        <tie type="start"/>`
        : '';
  const stemTag =
    !isChord && note.stemDirection && ALLOWED_STEMS.has(note.stemDirection)
      ? `\n        <stem>${note.stemDirection}</stem>`
      : '';

  const notationLines: string[] = [];
  if (note.tie === 'continue') {
    notationLines.push('          <tied type="stop"/>');
    notationLines.push('          <tied type="start"/>');
  } else if (note.tie === 'start' || note.tie === 'stop') {
    notationLines.push(`          <tied type="${note.tie}"/>`);
  }
  if (!isChord) {
    if (note.slur === 'continue') {
      notationLines.push('          <slur type="stop" number="1"/>');
      notationLines.push('          <slur type="start" number="1"/>');
    } else if (note.slur === 'start' || note.slur === 'stop') {
      notationLines.push(`          <slur type="${note.slur}" number="1"/>`);
    }
  }
  const notationsTag =
    notationLines.length > 0
      ? `\n        <notations>\n${notationLines.join('\n')}\n        </notations>`
      : '';

  const lyricTags =
    !isChord && note.lyrics && note.lyrics.length > 0
      ? [...note.lyrics]
          .sort((a, b) => a.verse - b.verse)
          .map((ly) => {
            const safeVerse = Math.max(1, Math.min(20, Math.round(Number(ly.verse) || 1)));
            const isCont =
              ly.extendType === 'continue' ||
              ly.extendType === 'stop' ||
              (ly.text.trim() === '' && Boolean(ly.extend));
            if (isCont) {
              const extType = ly.extendType === 'continue' ? 'continue' : 'stop';
              return `\n        <lyric number="${safeVerse}">\n          <extend type="${extType}"/>\n        </lyric>`;
            }
            const safeSyllabic = ALLOWED_SYLLABICS.has(ly.syllabic) ? ly.syllabic : 'single';
            const extendTag =
              ly.extendType === 'start'
                ? '\n          <extend type="start"/>'
                : ly.extend
                  ? '\n          <extend/>'
                  : '';
            return `\n        <lyric number="${safeVerse}">\n          <syllabic>${safeSyllabic}</syllabic>\n          <text>${escapeXml(ly.text)}</text>${extendTag}\n        </lyric>`;
          })
          .join('')
      : '';

  const normalizedDynamic = note.dynamic ? note.dynamic.trim().toLowerCase() : '';
  const dynamicBlock =
    !isChord && ALLOWED_DYNAMICS.has(normalizedDynamic)
      ? `      <direction placement="below">
        <direction-type>
          <dynamics><${normalizedDynamic}/></dynamics>
        </direction-type>
      </direction>\n`
      : '';

  return `${dynamicBlock}      <note>${chordTag}
${renderPitchXml(p)}
        <duration>${dur}</duration>${tieTag}
        <voice>${voiceNum}</voice>
        <type>${safeType}</type>${dotTags ? `\n${dotTags}` : ''}${stemTag}${staffTag}${notationsTag}${lyricTags}
      </note>`;
}

function clefToSignAndLine(clef: ClefType): { sign: string; line: number } {
  return {
    sign: clef === 'bass' ? 'F' : clef === 'alto' ? 'C' : 'G',
    line: clef === 'bass' ? 4 : clef === 'alto' ? 3 : 2,
  };
}

function buildPartMeasuresXml(params: {
  part: OmrScorePart;
  tempoBpm: number;
  timeBeats: number;
  timeBeatType: number;
  emitMetronome: boolean;
}): string {
  const { part, tempoBpm, timeBeats, timeBeatType, emitMetronome } = params;
  const staffCount = Math.max(1, part.staffCount || 1);
  const multiStaffPart = staffCount > 1;
  const tempo = Math.max(30, Math.min(240, Math.round(tempoBpm || 100)));
  let activeBeats = timeBeats;
  let activeBeatType = timeBeatType;

  return part.measures
    .map((measure, idx) => {
      let attributesBlock = '';
      if (idx === 0) {
        activeBeats = measure.timeBeats ?? timeBeats;
        activeBeatType = measure.timeBeatType ?? timeBeatType;
        const keyList =
          part.staveKeyFifths && part.staveKeyFifths.length === staffCount
            ? part.staveKeyFifths
            : Array.from({ length: staffCount }, () => part.keyFifths);
        const allSameKey = keyList.every((k) => k === keyList[0]);
        const keyXml =
          !multiStaffPart || allSameKey
            ? `        <key>\n          <fifths>${keyList[0]}</fifths>\n        </key>`
            : keyList
                .map(
                  (fifths, sIdx) =>
                    `        <key number="${sIdx + 1}">\n          <fifths>${fifths}</fifths>\n        </key>`
                )
                .join('\n');

        const clefList =
          part.staveClefs && part.staveClefs.length === staffCount
            ? part.staveClefs
            : Array.from({ length: staffCount }, () => part.clef);
        const stavesXml = multiStaffPart ? `\n        <staves>${staffCount}</staves>` : '';
        const clefXml = multiStaffPart
          ? clefList
              .map((cl, sIdx) => {
                const { sign, line } = clefToSignAndLine(cl);
                return `        <clef number="${sIdx + 1}">\n          <sign>${sign}</sign>\n          <line>${line}</line>\n        </clef>`;
              })
              .join('\n')
          : (() => {
              const { sign, line } = clefToSignAndLine(clefList[0] ?? 'treble');
              return `        <clef>\n          <sign>${sign}</sign>\n          <line>${line}</line>\n        </clef>`;
            })();

        const transpose = part.transpose ?? getInstrumentTranspose(part.name);
        const transposeXml = isNonZeroTranspose(transpose)
          ? `\n        <transpose>\n          <diatonic>${transpose!.diatonic}</diatonic>\n          <chromatic>${transpose!.chromatic}</chromatic>${
              transpose!.octaveChange
                ? `\n          <octave-change>${transpose!.octaveChange}</octave-change>`
                : ''
            }\n        </transpose>`
          : '';

        const metronomeXml = emitMetronome
          ? `      <direction placement="above">
        <direction-type>
          <metronome>
            <beat-unit>quarter</beat-unit>
            <per-minute>${tempo}</per-minute>
          </metronome>
        </direction-type>
        <sound tempo="${tempo}"/>
      </direction>\n`
          : '';

        attributesBlock = `      <attributes>
        <divisions>${DIVISIONS}</divisions>
${keyXml}
        <time>
          <beats>${activeBeats}</beats>
          <beat-type>${activeBeatType}</beat-type>
        </time>${stavesXml}
${clefXml}${transposeXml}
      </attributes>
${metronomeXml}`;
      } else if (
        (measure.timeBeats && measure.timeBeats !== activeBeats) ||
        (measure.timeBeatType && measure.timeBeatType !== activeBeatType)
      ) {
        activeBeats = measure.timeBeats ?? activeBeats;
        activeBeatType = measure.timeBeatType ?? activeBeatType;
        attributesBlock = `      <attributes>
        <time>
          <beats>${activeBeats}</beats>
          <beat-type>${activeBeatType}</beat-type>
        </time>
      </attributes>\n`;
      }

      const startBarlineXml =
        measure.startBarline === 'repeat-start'
          ? `      <barline location="left">
        <bar-style>heavy-light</bar-style>
        <repeat direction="forward"/>
      </barline>\n`
          : '';

      const renderHarmonyXml = (h: OmrHarmony): string => {
        const xmlKind = chordKindToMusicXml(h.kind, h.kindText);
        const kindAttr = xmlKind.text ? ` text="${escapeXml(xmlKind.text)}"` : '';
        const rootAlter = Number.isFinite(h.rootAlter) ? Math.max(-2, Math.min(2, Math.round(h.rootAlter))) : 0;
        const rootAlterXml =
          rootAlter !== 0 ? `\n          <root-alter>${rootAlter}</root-alter>` : '';
        const bassAlter = Number.isFinite(h.bassAlter) ? Math.max(-2, Math.min(2, Math.round(h.bassAlter ?? 0))) : 0;
        const bassXml = h.bassStep
          ? `\n        <bass>\n          <bass-step>${safeStep(h.bassStep)}</bass-step>${
              bassAlter !== 0 ? `\n          <bass-alter>${bassAlter}</bass-alter>` : ''
            }\n        </bass>`
          : '';
        const levelXml = h.parenthesized ? `\n        <level parentheses="yes"/>` : '';
        return `      <harmony print-frame="no">
        <root>
          <root-step>${safeStep(h.rootStep)}</root-step>${rootAlterXml}
        </root>
        <kind${kindAttr}>${escapeXml(xmlKind.value)}</kind>${bassXml}${levelXml}
      </harmony>`;
      };

      const renderNoteList = (list: OmrNote[], harmoniesForLane?: OmrHarmony[]) => {
        if (!harmoniesForLane || harmoniesForLane.length === 0) {
          return list
            .map((n) => {
              const primary = renderSingleNoteXml(n, undefined, false, multiStaffPart);
              if (!n.isRest && n.chordPitches && n.chordPitches.length > 0) {
                const extras = n.chordPitches
                  .map((cp) => renderSingleNoteXml(n, cp, true, multiStaffPart))
                  .join('\n');
                return `${primary}\n${extras}`;
              }
              return primary;
            })
            .join('\n');
        }

        const pending = [...harmoniesForLane].sort((a, b) => a.beatOffset - b.beatOffset);
        let beatCursor = 0;
        let pIdx = 0;
        const outParts: string[] = [];

        for (const n of list) {
          while (pIdx < pending.length && pending[pIdx].beatOffset <= beatCursor + 0.05) {
            outParts.push(renderHarmonyXml(pending[pIdx]));
            pIdx++;
          }
          const primary = renderSingleNoteXml(n, undefined, false, multiStaffPart);
          if (!n.isRest && n.chordPitches && n.chordPitches.length > 0) {
            const extras = n.chordPitches
              .map((cp) => renderSingleNoteXml(n, cp, true, multiStaffPart))
              .join('\n');
            outParts.push(`${primary}\n${extras}`);
          } else {
            outParts.push(primary);
          }
          beatCursor += n.durationBeats;
        }

        // Flush any trailing harmonies positioned after the final note offset
        while (pIdx < pending.length) {
          outParts.push(renderHarmonyXml(pending[pIdx]));
          pIdx++;
        }

        return outParts.join('\n');
      };

      const lanes: { staffNum: number; voiceNum: number; notes: OmrNote[] }[] = [];
      for (let staffNum = 1; staffNum <= staffCount; staffNum++) {
        for (const vNum of [1, 2, 3, 4] as const) {
          const laneNotes = measure.notes.filter(
            (n) => (n.staff ?? 1) === staffNum && (n.voice ?? 1) === vNum
          );
          if (laneNotes.length > 0) {
            lanes.push({ staffNum, voiceNum: vNum, notes: laneNotes });
          }
        }
      }

      const notesBlock = lanes
        .map((lane, lIdx) => {
          const block = renderNoteList(lane.notes, lIdx === 0 ? measure.harmonies : undefined);
          if (lIdx === 0) return block;
          const prevDivs = lanes[lIdx - 1].notes.reduce(
            (sum, n) => sum + noteDurationDivisions(n),
            0
          );
          return `      <backup>\n        <duration>${Math.max(1, prevDivs)}</duration>\n      </backup>\n${block}`;
        })
        .join('\n');

      let barlineEnd = '';
      if (measure.endBarline === 'repeat-end') {
        barlineEnd = `\n      <barline location="right">\n        <bar-style>light-heavy</bar-style>\n        <repeat direction="backward"/>\n      </barline>`;
      } else if (measure.endBarline === 'double') {
        barlineEnd = `\n      <barline location="right">\n        <bar-style>light-light</bar-style>\n      </barline>`;
      } else if (measure.endBarline === 'final' || idx === part.measures.length - 1) {
        barlineEnd = `\n      <barline location="right">\n        <bar-style>light-heavy</bar-style>\n      </barline>`;
      }

      const implicitAttr = measure.isPickup || measure.implicit ? ' implicit="yes"' : '';

      const safeMeasureNum = Math.max(0, Math.min(99999, Math.round(Number(measure.number) || 0)));
      return `    <measure number="${safeMeasureNum}"${implicitAttr}>
${attributesBlock}${startBarlineXml}${notesBlock}${barlineEnd}
    </measure>`;
    })
    .join('\n');
}

export function buildMusicXml(
  score: Omit<OmrScoreResult, 'musicXml' | 'diagnostics' | 'sourceFilename'>
): string {
  const parts: OmrScorePart[] =
    score.parts && score.parts.length > 0
      ? score.parts
      : [
          {
            id: 'P1',
            name: 'Partitur (OMR)',
            staffCount: 1,
            staffGroupType: 'single',
            clef: score.clef,
            keyFifths: score.keyFifths,
            measures: score.measures,
          },
        ];

  const partListLines: string[] = [];
  let bracketGroupOpen = false;
  let groupNumberSeq = 1;
  let activeGroupNumber = 1;
  let pitchedChannelCursor = 1;
  const nextPitchedChannel = (): number => {
    const ch = pitchedChannelCursor;
    pitchedChannelCursor++;
    if (pitchedChannelCursor === 10) pitchedChannelCursor = 11;
    if (pitchedChannelCursor > 16) pitchedChannelCursor = 1;
    return ch;
  };

  parts.forEach((p, idx) => {
    const prevIsBracket = idx > 0 && parts[idx - 1].staffGroupType === 'bracket';
    const nextIsBracket = idx < parts.length - 1 && parts[idx + 1].staffGroupType === 'bracket';
    const isInBracket =
      p.staffGroupType === 'bracket' && (prevIsBracket || nextIsBracket);

    if (isInBracket && !bracketGroupOpen) {
      activeGroupNumber = groupNumberSeq++;
      bracketGroupOpen = true;
      partListLines.push(
        `    <part-group type="start" number="${activeGroupNumber}">\n      <group-symbol>bracket</group-symbol>\n      <group-barline>yes</group-barline>\n    </part-group>`
      );
    } else if (!isInBracket && bracketGroupOpen) {
      partListLines.push(`    <part-group type="stop" number="${activeGroupNumber}"/>`);
      bracketGroupOpen = false;
    }

    const partName = escapeXml(p.name || `Instrument ${idx + 1}`);
    const partAbbr = p.abbreviation?.trim();
    const abbrLine = partAbbr
      ? `\n      <part-abbreviation>${escapeXml(partAbbr)}</part-abbreviation>`
      : '';
    const isPerc = isInstrumentPercussion(p.name);
    const midiProgram = Math.max(
      1,
      Math.min(128, Math.round(p.midiProgram ?? getInstrumentMidiProgram(p.name) ?? 1))
    );
    const instId = `${escapeXml(p.id)}-I1`;
    const midiChannel = isPerc ? 10 : nextPitchedChannel();
    const instrumentXml =
      p.midiProgram !== undefined || getInstrumentMidiProgram(p.name) !== undefined || isPerc
        ? `\n      <score-instrument id="${instId}">\n        <instrument-name>${partName}</instrument-name>\n      </score-instrument>\n      <midi-instrument id="${instId}">\n        <midi-channel>${midiChannel}</midi-channel>\n        <midi-program>${midiProgram}</midi-program>\n      </midi-instrument>`
        : '';

    partListLines.push(
      `    <score-part id="${escapeXml(p.id)}">\n      <part-name>${partName}</part-name>${abbrLine}${instrumentXml}\n    </score-part>`
    );

    if (bracketGroupOpen && idx === parts.length - 1) {
      partListLines.push(`    <part-group type="stop" number="${activeGroupNumber}"/>`);
      bracketGroupOpen = false;
    }
  });

  const partsXml = parts
    .map((part, pIdx) => {
      const measuresXml = buildPartMeasuresXml({
        part,
        tempoBpm: score.tempoBpm,
        timeBeats: score.timeBeats,
        timeBeatType: score.timeBeatType,
        emitMetronome: pIdx === 0,
      });
      return `  <part id="${escapeXml(part.id)}">\n${measuresXml}\n  </part>`;
    })
    .join('\n');

  const titleText = (score.title ?? '').trim();
  const subtitleText = (score.subtitle ?? '').trim();
  const composerText = (score.composer ?? '').trim();
  const lyricistText = (score.lyricist ?? '').trim();
  const arrangerText = (score.arranger ?? '').trim();
  const copyrightText = (score.copyright ?? '').trim();

  const headerLines: string[] = [];
  if (titleText) {
    headerLines.push('  <work>', `    <work-title>${escapeXml(titleText)}</work-title>`, '  </work>');
  }
  if (subtitleText) {
    headerLines.push(`  <movement-title>${escapeXml(subtitleText)}</movement-title>`);
  }

  const identificationLines: string[] = [];
  if (composerText) {
    identificationLines.push(`    <creator type="composer">${escapeXml(composerText)}</creator>`);
  }
  if (lyricistText) {
    identificationLines.push(`    <creator type="lyricist">${escapeXml(lyricistText)}</creator>`);
  }
  if (arrangerText) {
    identificationLines.push(`    <creator type="arranger">${escapeXml(arrangerText)}</creator>`);
  }
  if (copyrightText) {
    identificationLines.push(`    <rights>${escapeXml(copyrightText)}</rights>`);
  }
  identificationLines.push(
    '    <encoding>',
    '      <software>ScoreBridge OMR</software>',
    `      <encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date>`,
    '    </encoding>'
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
${headerLines.length > 0 ? headerLines.join('\n') + '\n' : ''}  <identification>
${identificationLines.join('\n')}
  </identification>
  <part-list>
${partListLines.join('\n')}
  </part-list>
${partsXml}
</score-partwise>
`;
}

export function formatKeySignatureLabel(fifths: number, lang: 'en' | 'de' = 'de'): string {
  if (lang === 'en') {
    const enMap: Record<number, string> = {
      [-7]: 'C♭ major / A♭ minor (7♭)',
      [-6]: 'G♭ major / E♭ minor (6♭)',
      [-5]: 'D♭ major / B♭ minor (5♭)',
      [-4]: 'A♭ major / F minor (4♭)',
      [-3]: 'E♭ major / C minor (3♭)',
      [-2]: 'B♭ major / G minor (2♭)',
      [-1]: 'F major / D minor (1♭)',
      0: 'C major / A minor (0 accidentals)',
      1: 'G major / E minor (1♯)',
      2: 'D major / B minor (2♯)',
      3: 'A major / F♯ minor (3♯)',
      4: 'E major / C♯ minor (4♯)',
      5: 'B major / G♯ minor (5♯)',
      6: 'F♯ major / D♯ minor (6♯)',
      7: 'C♯ major / A♯ minor (7♯)',
    };
    return enMap[fifths] ?? `${fifths} accidentals`;
  }
  const map: Record<number, string> = {
    [-7]: 'Ces-Dur / as-Moll (7 b)',
    [-6]: 'Ges-Dur / es-Moll (6 b)',
    [-5]: 'Des-Dur / b-Moll (5 b)',
    [-4]: 'As-Dur / f-Moll (4 b)',
    [-3]: 'Es-Dur / c-Moll (3 b)',
    [-2]: 'B-Dur / g-Moll (2 b)',
    [-1]: 'F-Dur / d-Moll (1 b)',
    0: 'C-Dur / a-Moll (0 Vorzeichen)',
    1: 'G-Dur / e-Moll (1 #)',
    2: 'D-Dur / h-Moll (2 #)',
    3: 'A-Dur / fis-Moll (3 #)',
    4: 'E-Dur / cis-Moll (4 #)',
    5: 'H-Dur / gis-Moll (5 #)',
    6: 'Fis-Dur / dis-Moll (6 #)',
    7: 'Cis-Dur / ais-Moll (7 #)',
  };
  return map[fifths] ?? `${fifths} Vorzeichen`;
}

export function rebuildScoreWithMusicXml(score: OmrScoreResult): OmrScoreResult {
  return {
    ...score,
    musicXml: buildMusicXml(score),
  };
}

export function stripPdfPageSuffix(name: string): string {
  return name.replace(/\s*\(S\.\s*\d+(?:\s*\/\s*\d+|(?:\s*,\s*\d+)*)\)\s*$/i, '').trim();
}

export function deriveDefaultTitleFromFilename(filename?: string | null): string {
  const withoutPageSuffix = stripPdfPageSuffix((filename ?? '').trim());
  const baseName = withoutPageSuffix.split(/[\\/]/).pop() ?? withoutPageSuffix;
  return baseName.replace(/\.[^.]+$/, '').trim();
}

function getEffectiveParts(score: OmrScoreResult): OmrScorePart[] {
  if (score.parts && score.parts.length > 0) return score.parts;
  return [
    {
      id: 'P1',
      name: 'Partitur (OMR)',
      staffCount: 1,
      staffGroupType: 'single',
      clef: score.clef,
      keyFifths: score.keyFifths,
      measures: score.measures,
    },
  ];
}

export function mergeOmrScores(
  entries: { pdfPage: number; score: OmrScoreResult }[],
  baseTitle?: string
): OmrScoreResult {
  const sorted = [...entries].sort((a, b) => a.pdfPage - b.pdfPage);
  if (sorted.length === 0) {
    throw new Error('Keine Partitur-Seiten zum Zusammenführen vorhanden.');
  }
  if (sorted.length === 1) {
    return rebuildScoreWithMusicXml(sorted[0].score);
  }

  const first = sorted[0].score;
  const rawTitle = baseTitle ? stripPdfPageSuffix(baseTitle) : stripPdfPageSuffix(first.sourceFilename || first.title);
  const firstTitle = (first.title ?? '').trim();
  const combinedTitle = firstTitle || deriveDefaultTitleFromFilename(baseTitle || first.sourceFilename);

  const firstParts = getEffectiveParts(first);
  const hasAnyMultiParts = sorted.some((e) => {
    const ep = getEffectiveParts(e.score);
    return ep.length > 1 || (ep[0]?.staffCount ?? 1) > 1;
  });

  // Match parts across pages by canonical instrument name/alias/abbreviation first, then positionally
  const mergedParts: OmrScorePart[] = firstParts.map((refPart, idx) => ({
    ...refPart,
    id: `P${idx + 1}`,
    abbreviation: refPart.abbreviation?.trim() || getInstrumentAbbreviation(refPart.name) || undefined,
    transpose: refPart.transpose ?? getInstrumentTranspose(refPart.name),
    midiProgram: refPart.midiProgram ?? getInstrumentMidiProgram(refPart.name),
    measures: [],
  }));

  const pagePartMatch = new Map<number, Map<number, OmrScorePart>>();

  const doScorePartsMatch = (a: OmrScorePart, b: OmrScorePart): boolean => {
    const aLabels = [a.name, a.abbreviation];
    const bLabels = [b.name, b.abbreviation];
    for (const la of aLabels) {
      for (const lb of bLabels) {
        if (doInstrumentNamesMatch(la, lb)) return true;
      }
    }
    return false;
  };

  sorted.forEach((entry, pageIdx) => {
    const entryParts = getEffectiveParts(entry.score);
    const map = new Map<number, OmrScorePart>();
    if (pageIdx === 0) {
      entryParts.forEach((ep, idx) => map.set(idx, ep));
      pagePartMatch.set(pageIdx, map);
      return;
    }

    const usedEntryIdx = new Set<number>();
    const usedTargetIdx = new Set<number>();

    // Phase 1: Name / alias / abbreviation match
    entryParts.forEach((ep, eIdx) => {
      const hasKey = Boolean(getCanonicalInstrumentKey(ep.name) || getCanonicalInstrumentKey(ep.abbreviation));
      if (!hasKey) return;
      let bestTarget = -1;
      let bestPenalty = Infinity;
      mergedParts.forEach((tp, tIdx) => {
        if (usedTargetIdx.has(tIdx)) return;
        if (!doScorePartsMatch(ep, tp)) return;
        const staffPenalty = ep.staffCount === tp.staffCount ? 0 : 100;
        const distPenalty = Math.abs(eIdx - tIdx);
        const penalty = staffPenalty + distPenalty;
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestTarget = tIdx;
        }
      });
      if (bestTarget >= 0) {
        map.set(bestTarget, ep);
        usedEntryIdx.add(eIdx);
        usedTargetIdx.add(bestTarget);
        if (!mergedParts[bestTarget].abbreviation && ep.abbreviation?.trim()) {
          mergedParts[bestTarget].abbreviation = ep.abbreviation.trim();
        }
      }
    });

    // Phase 2: Positional fallback (skipping explicit name conflicts)
    entryParts.forEach((ep, eIdx) => {
      if (usedEntryIdx.has(eIdx)) return;
      const epHasKey = Boolean(getCanonicalInstrumentKey(ep.name) || getCanonicalInstrumentKey(ep.abbreviation));
      let bestTarget = -1;
      let bestPenalty = Infinity;
      mergedParts.forEach((tp, tIdx) => {
        if (usedTargetIdx.has(tIdx)) return;
        const tpHasKey = Boolean(getCanonicalInstrumentKey(tp.name) || getCanonicalInstrumentKey(tp.abbreviation));
        if (epHasKey && tpHasKey && !doScorePartsMatch(ep, tp)) return;
        const staffPenalty = ep.staffCount === tp.staffCount ? 0 : 100;
        const distPenalty = Math.abs(eIdx - tIdx);
        const penalty = staffPenalty + distPenalty;
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestTarget = tIdx;
        }
      });
      if (bestTarget >= 0) {
        map.set(bestTarget, ep);
        usedEntryIdx.add(eIdx);
        usedTargetIdx.add(bestTarget);
        if (!mergedParts[bestTarget].name?.trim() && ep.name?.trim()) {
          mergedParts[bestTarget].name = ep.name.trim();
        }
        if (!mergedParts[bestTarget].abbreviation && ep.abbreviation?.trim()) {
          mergedParts[bestTarget].abbreviation = ep.abbreviation.trim();
        }
      } else {
        const newIdx = mergedParts.length;
        mergedParts.push({
          ...ep,
          id: `P${newIdx + 1}`,
          abbreviation: ep.abbreviation?.trim() || getInstrumentAbbreviation(ep.name) || undefined,
          measures: [],
        });
        map.set(newIdx, ep);
        usedEntryIdx.add(eIdx);
        usedTargetIdx.add(newIdx);
      }
    });

    pagePartMatch.set(pageIdx, map);
  });

  // Backfill empty measures for pages that came before a newly appended part
  const maxPartCount = mergedParts.length;

  let nextMeasureNum = 1;
  sorted.forEach((entry, pageIdx) => {
    const isLastPage = pageIdx === sorted.length - 1;
    const entryParts = getEffectiveParts(entry.score);
    const matchedForPage = pagePartMatch.get(pageIdx);
    const pageMeasureCount = Math.max(
      entry.score.measures.length,
      ...entryParts.map((p) => p.measures.length),
      0
    );
    const expectedBeats = entry.score.timeBeats * (4 / entry.score.timeBeatType);

    for (let mIdx = 0; mIdx < pageMeasureCount; mIdx++) {
      const refMeasure = entryParts[0]?.measures[mIdx] ?? entry.score.measures[mIdx];
      const keepPickup = pageIdx === 0 && mIdx === 0 && Boolean(refMeasure?.isPickup);
      const assignedNumber = keepPickup ? 0 : nextMeasureNum++;

      for (let pIdx = 0; pIdx < maxPartCount; pIdx++) {
        const part = matchedForPage?.get(pIdx);
        const targetPart = mergedParts[pIdx];
        const srcMeasure = part?.measures[mIdx];
        if (srcMeasure) {
          const normalizedEndBarline =
            !isLastPage && srcMeasure.endBarline === 'final' ? 'single' : srcMeasure.endBarline;
          targetPart.measures.push({
            ...srcMeasure,
            number: assignedNumber,
            isPickup: keepPickup || undefined,
            implicit: keepPickup || undefined,
            endBarline: normalizedEndBarline,
            notes: srcMeasure.notes.map((n) => ({
              ...n,
              id: `p${entry.pdfPage}_${n.id}`,
            })),
          });
        } else {
          const staffCount = Math.max(1, targetPart.staffCount || 1);
          const restNotes: OmrNote[] = Array.from({ length: staffCount }, (_, sIdx) => ({
            id: `p${entry.pdfPage}_pad_${targetPart.id}_m${assignedNumber}_s${sIdx + 1}`,
            isRest: true,
            type: 'whole',
            durationBeats: expectedBeats,
            voice: 1,
            staff: staffCount > 1 ? sIdx + 1 : undefined,
          }));
          targetPart.measures.push({
            number: assignedNumber,
            notes: restNotes,
            confidence: 70,
            isPickup: keepPickup || undefined,
            implicit: keepPickup || undefined,
            endBarline: !isLastPage ? 'single' : refMeasure?.endBarline,
          });
        }
      }
    }
  });

  const mergedMeasures = mergedParts[0]?.measures ?? [];
  const mergedDiagnostics = sorted.flatMap((entry) =>
    entry.score.diagnostics.map((d) => `[S. ${entry.pdfPage}] ${d}`)
  );

  return rebuildScoreWithMusicXml({
    ...first,
    title: combinedTitle,
    sourceFilename: rawTitle || first.sourceFilename,
    measures: mergedMeasures,
    parts: hasAnyMultiParts ? mergedParts : undefined,
    diagnostics: mergedDiagnostics,
  });
}


