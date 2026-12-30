import {
  doInstrumentNamesMatch,
  findInstrumentOption,
  getCanonicalInstrumentKey,
  getInstrumentAbbreviation,
  getInstrumentMidiProgram,
  getInstrumentTranspose,
} from '../data/instruments.ts';
import type {
  BarlineKind,
  ChordNotationMode,
  ClefType,
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedRest,
  GuidedStaffSystem,
  GuidedTimeSignature,
  NoteType,
  OmrHarmony,
  OmrLyric,
  OmrMeasure,
  OmrNote,
  OmrScorePart,
  OmrScoreResult,
  Pitch,
  StaffGroupType,
  StemDirection,
  VoiceAssignment,
  VoiceNumber,
} from '../types/omr.ts';
import {
  formatChordSymbol,
  resolveEffectiveChordNotation,
} from './chordSymbolParser.ts';
import { formatLyricRowLabel } from './lyricSyllableParser.ts';
import {
  buildMusicXml,
  deriveDefaultTitleFromFilename,
  noteTypeToBeats,
} from './musicXmlBuilder.ts';

const STEPS: Pitch['step'][] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARP_ORDER: Pitch['step'][] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Pitch['step'][] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function staffPosToPitch(
  pos: number,
  clef: ClefType,
  keyFifths: number,
  localAccidental: 'none' | 'sharp' | 'flat' | 'natural' = 'none'
): Pitch {
  const baseDiatonic = clef === 'bass' ? 18 : clef === 'alto' ? 24 : 30;
  const diatonic = baseDiatonic + pos;
  const octave = Math.floor(diatonic / 7);
  const stepIdx = ((diatonic % 7) + 7) % 7;
  const step = STEPS[stepIdx];

  let alter = 0;
  if (localAccidental === 'sharp') alter = 1;
  else if (localAccidental === 'flat') alter = -1;
  else if (localAccidental === 'natural') alter = 0;
  else if (keyFifths > 0 && SHARP_ORDER.slice(0, keyFifths).includes(step)) alter = 1;
  else if (keyFifths < 0 && FLAT_ORDER.slice(0, Math.abs(keyFifths)).includes(step)) alter = -1;

  return { step, alter, octave };
}

export function formatPitchLabel(pitch?: Pitch): string {
  if (!pitch) return '—';
  const acc = pitch.alter === 1 ? '♯' : pitch.alter === -1 ? '♭' : '';
  return `${pitch.step}${acc}${pitch.octave}`;
}

export function getSystemGeometryAtX(
  sys: GuidedStaffSystem,
  x: number
): {
  topY: number;
  bottomY: number;
  lineGap: number;
  lines: [number, number, number, number, number];
} {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  const topY = sys.leftTopY + (sys.rightTopY - sys.leftTopY) * t;
  const bottomY = sys.leftBottomY + (sys.rightBottomY - sys.leftBottomY) * t;
  const lineGap = Math.max(4, (bottomY - topY) / 4);
  const lines: [number, number, number, number, number] = [
    topY,
    topY + lineGap,
    topY + lineGap * 2,
    topY + lineGap * 3,
    bottomY,
  ];
  return { topY, bottomY, lineGap, lines };
}

export function yToStaffPos(sys: GuidedStaffSystem, x: number, y: number): number {
  const { bottomY, lineGap } = getSystemGeometryAtX(sys, x);
  const raw = Math.round((bottomY - y) / (lineGap / 2));
  return Math.max(-8, Math.min(16, raw));
}

export function staffPosToY(sys: GuidedStaffSystem, x: number, staffPos: number): number {
  const { bottomY, lineGap } = getSystemGeometryAtX(sys, x);
  return bottomY - staffPos * (lineGap / 2);
}

export function deriveNoteType(
  fill: 'filled' | 'hollow',
  stemDirection: StemDirection,
  beamLevel: 0 | 1 | 2 | 3 | 4
): NoteType {
  if (fill === 'hollow') {
    return stemDirection === 'none' ? 'whole' : 'half';
  }
  if (beamLevel === 4) return '64th';
  if (beamLevel === 3) return '32nd';
  if (beamLevel === 2) return '16th';
  if (beamLevel === 1) return 'eighth';
  return 'quarter';
}

export function getNoteheadVoices(nh: GuidedNotehead): VoiceNumber[] {
  if (nh.voices && nh.voices.length > 0) {
    return Array.from(new Set(nh.voices)).sort((a, b) => a - b) as VoiceNumber[];
  }
  if (nh.voice === 'both') return [1, 2];
  if (nh.voice === 2) return [2];
  if (nh.stemDirection === 'both') return [1, 2];
  return [1];
}

export function voicesToLegacyVoice(voices: VoiceNumber[]): VoiceAssignment {
  const hasUp = voices.some((v) => v === 1 || v === 3);
  const hasDown = voices.some((v) => v === 2 || v === 4);
  if (hasUp && hasDown) return 'both';
  if (hasDown) return 2;
  return 1;
}

export function deriveStemDirectionFromVoices(
  voices: VoiceNumber[],
  noteType: NoteType
): StemDirection {
  if (noteType === 'whole') return 'none';
  const hasUp = voices.some((v) => v === 1 || v === 3);
  const hasDown = voices.some((v) => v === 2 || v === 4);
  if (hasUp && hasDown) return 'both';
  if (hasDown) return 'down';
  return 'up';
}

export function getSystemVoiceCount(sys?: { voiceCount?: VoiceNumber } | null): VoiceNumber {
  const vc = sys?.voiceCount;
  if (vc === 4) return 4;
  if (vc === 3) return 3;
  if (vc === 2) return 2;
  return 1;
}

export function clampVoicesForSystem(
  voices: VoiceNumber[],
  sys?: { voiceCount?: VoiceNumber } | null
): VoiceNumber[] {
  const maxV = getSystemVoiceCount(sys);
  const filtered = voices.filter((v) => v <= maxV);
  return filtered.length > 0 ? (Array.from(new Set(filtered)).sort((a, b) => a - b) as VoiceNumber[]) : [1];
}

export function getStandardSingleVoiceStemDirection(
  staffPos: number,
  noteType: NoteType
): StemDirection {
  if (noteType === 'whole') return 'none';
  return staffPos >= 4 ? 'down' : 'up';
}

export function getNoteheadVoice(nh: GuidedNotehead): VoiceAssignment {
  return voicesToLegacyVoice(getNoteheadVoices(nh));
}

export function getNoteheadStemX(
  nh: GuidedNotehead,
  side: 'up' | 'down',
  lineGap: number
): number {
  const rx = Math.max(4.5, lineGap * 0.54);
  if (side === 'up') {
    return nh.upStemSide === 'left' ? nh.x - rx * 0.9 : nh.x + rx * 0.9;
  }
  return nh.downStemSide === 'right' ? nh.x + rx * 0.9 : nh.x - rx * 0.9;
}

function getEffectiveNoteRhythmForGroup(
  nh: GuidedNotehead,
  voiceOrTrack: VoiceNumber | 'single' | 1 | 2
): {
  stemSide: 'up' | 'down' | 'none';
  noteType: NoteType;
  dots: 0 | 1 | 2;
} {
  const effStem: 'up' | 'down' | 'none' =
    nh.stemDirection === 'both'
      ? voiceOrTrack === 2 || voiceOrTrack === 4
        ? 'down'
        : 'up'
      : nh.stemDirection;
  const effBeam: 0 | 1 | 2 | 3 | 4 =
    nh.stemDirection === 'both' && (voiceOrTrack === 2 || voiceOrTrack === 4)
      ? (nh.downBeamLevel ?? nh.beamLevel)
      : nh.beamLevel;
  return {
    stemSide: effStem,
    noteType: deriveNoteType(nh.fill, effStem, effBeam),
    dots: nh.dots,
  };
}

function belongsToChordGroup(
  cand: GuidedNotehead,
  chordGroup: GuidedNotehead[],
  voiceOrTrack: VoiceNumber | 'single' | 1 | 2,
  avgGap: number
): boolean {
  const primary = chordGroup[0];
  if (Math.abs(cand.x - primary.x) < avgGap * 0.52) {
    return true;
  }
  if (Math.abs(cand.x - primary.x) > avgGap * 1.6) {
    return false;
  }

  const primaryRhythm = getEffectiveNoteRhythmForGroup(primary, voiceOrTrack);
  const candRhythm = getEffectiveNoteRhythmForGroup(cand, voiceOrTrack);
  if (
    candRhythm.noteType !== primaryRhythm.noteType ||
    candRhythm.dots !== primaryRhythm.dots
  ) {
    return false;
  }

  // Case A: Both share an overlapping vertical stem (e.g., left/right second attachment)
  if (
    candRhythm.stemSide !== 'none' &&
    candRhythm.stemSide === primaryRhythm.stemSide
  ) {
    const side = candRhythm.stemSide;
    const candStemX = getNoteheadStemX(cand, side, avgGap);
    if (
      chordGroup.some(
        (member) => Math.abs(candStemX - getNoteheadStemX(member, side, avgGap)) <= avgGap * 0.58
      )
    ) {
      return true;
    }
  }

  // Case B: Adjacent second interval (1 diatonic step apart, noteheads tangent horizontally)
  return chordGroup.some(
    (member) =>
      Math.abs(cand.x - member.x) <= avgGap * 1.42 &&
      Math.abs(cand.staffPos - member.staffPos) <= 1
  );
}

export function getRestVoices(r: GuidedRest): VoiceNumber[] {
  if (r.voices && r.voices.length > 0) {
    return Array.from(new Set(r.voices)).sort((a, b) => a - b) as VoiceNumber[];
  }
  if (r.voice === 'both') return [1, 2];
  if (r.voice === 2) return [2];
  return [1];
}

export function getRestVoice(r: GuidedRest): VoiceAssignment {
  return voicesToLegacyVoice(getRestVoices(r));
}

export function getArcVoices(arc: GuidedArc): VoiceNumber[] {
  if (arc.voices && arc.voices.length > 0) {
    return Array.from(new Set(arc.voices)).sort((a, b) => a - b) as VoiceNumber[];
  }
  if (arc.voice === 'both') return [1, 2];
  if (arc.voice === 2) return [2];
  return [1];
}

export function getArcVoice(arc: GuidedArc): VoiceAssignment {
  return voicesToLegacyVoice(getArcVoices(arc));
}

export function getSystemKeyFifths(
  systemId: string,
  keyBoxes: GuidedKeySignatureBox[] | undefined,
  fallbackKeyFifths: number
): number {
  const box = keyBoxes?.find((kb) => kb.systemId === systemId);
  if (box && typeof box.fifths === 'number' && Number.isFinite(box.fifths)) {
    return box.fifths;
  }
  if (keyBoxes && keyBoxes.length > 0) {
    return 0;
  }
  return fallbackKeyFifths;
}

export function resolveSingleVoiceStemDirection(
  nh: GuidedNotehead
): Exclude<StemDirection, 'both'> {
  if (nh.fill === 'hollow' && nh.stemDirection === 'none') return 'none';
  if (nh.stemDirection === 'up' || nh.stemDirection === 'down' || nh.stemDirection === 'none') {
    return nh.stemDirection;
  }
  const downBeam = nh.downBeamLevel ?? 0;
  if (downBeam > nh.beamLevel) return 'down';
  if (nh.beamLevel > downBeam) return 'up';
  const downLen = nh.downStemLength ?? 0;
  if (downLen > nh.stemLength * 1.15) return 'down';
  if (nh.stemLength > downLen * 1.15) return 'up';
  return nh.staffPos >= 4 ? 'down' : 'up';
}

export function recomputeGuidedNoteheads(
  noteheads: GuidedNotehead[],
  systems: GuidedStaffSystem[],
  clefs: GuidedClefItem[],
  keyFifths: number,
  keyBoxes?: GuidedKeySignatureBox[]
): GuidedNotehead[] {
  return noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    const clef = clefs.find((c) => c.systemId === nh.systemId)?.clef ?? 'treble';
    const sysFifths = getSystemKeyFifths(nh.systemId, keyBoxes, keyFifths);
    const isSingleVoice = sys ? getSystemVoiceCount(sys) === 1 : false;
    let nextStemDir = nh.stemDirection;
    let nextStemLen = nh.stemLength;
    let nextBeamLevel = nh.beamLevel;
    let nextDownStemLen = nh.downStemLength;
    let nextDownBeamLevel = nh.downBeamLevel;
    let nextVoices = nh.voices;
    let nextVoice = nh.voice;

    if (isSingleVoice) {
      if (nextStemDir === 'both') {
        const picked = resolveSingleVoiceStemDirection(nh);
        if (picked === 'down') {
          nextStemLen = nh.downStemLength ?? nh.stemLength;
          nextBeamLevel = nh.downBeamLevel ?? nh.beamLevel;
        }
        nextStemDir = picked;
      }
      nextDownStemLen = undefined;
      nextDownBeamLevel = undefined;
      nextVoices = [1];
      nextVoice = 1;
    }

    const noteType = deriveNoteType(nh.fill, nextStemDir, nextBeamLevel);
    const durationBeats = noteTypeToBeats(noteType, nh.dots);
    const clampedX = sys ? Math.max(sys.leftX, Math.min(sys.rightX, nh.x)) : nh.x;
    const y = sys ? staffPosToY(sys, clampedX, nh.staffPos) : nh.y;
    const preliminaryPitch = staffPosToPitch(nh.staffPos, 'treble', 0, 'none');
    const finalPitch = staffPosToPitch(nh.staffPos, clef, sysFifths, nh.localAccidental);
    return {
      ...nh,
      x: clampedX,
      y,
      stemDirection: nextStemDir,
      stemLength: nextStemLen,
      beamLevel: nextBeamLevel,
      downStemLength: nextDownStemLen,
      downBeamLevel: nextDownBeamLevel,
      voices: nextVoices,
      voice: nextVoice,
      noteType,
      durationBeats,
      preliminaryPitch,
      finalPitch,
    };
  });
}

export function detachNoteheadsFromBeams(
  beams: GuidedBeam[],
  noteIds: Set<string>,
  systems: GuidedStaffSystem[],
  noteheads: GuidedNotehead[],
  sides: ('up' | 'down')[] = ['up', 'down']
): GuidedBeam[] {
  const sideSet = new Set(sides);
  const noteMap = new Map(noteheads.map((n) => [n.id, n]));
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  const out: GuidedBeam[] = [];

  for (const bm of beams) {
    if (!sideSet.has(bm.stemSide)) {
      out.push(bm);
      continue;
    }
    const keptIds = bm.noteIds.filter((id) => !noteIds.has(id));
    if (keptIds.length < 2) continue;

    const sys = sysMap.get(bm.systemId);
    const members = keptIds
      .map((id) => noteMap.get(id))
      .filter((n): n is GuidedNotehead => Boolean(n && n.systemId === bm.systemId))
      .sort((a, b) => a.x - b.x);
    if (!sys || members.length < 2) continue;

    const first = members[0];
    const last = members[members.length - 1];
    const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
    const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
    const nextStartX = Math.round(getNoteheadStemX(first, bm.stemSide, firstG));
    const nextEndX = Math.round(getNoteheadStemX(last, bm.stemSide, lastG));
    const oldSpan = bm.endX - bm.startX;
    const yAt = (x: number) => {
      const t = Math.abs(oldSpan) > 1 ? (x - bm.startX) / oldSpan : 0;
      return Math.round(bm.startY + (bm.endY - bm.startY) * t);
    };

    out.push({
      ...bm,
      noteIds: members.map((m) => m.id),
      startX: nextStartX,
      endX: nextEndX,
      startY: yAt(nextStartX),
      endY: yAt(nextEndX),
    });
  }

  return out;
}

export function reconcileBeamsAndNoteheads(
  noteheads: GuidedNotehead[],
  beams: GuidedBeam[],
  systems: GuidedStaffSystem[],
  clefs: GuidedClefItem[],
  keyFifths: number,
  keyBoxes?: GuidedKeySignatureBox[]
): { noteheads: GuidedNotehead[]; beams: GuidedBeam[] } {
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  const noteMap = new Map(noteheads.map((n) => [n.id, n]));
  const claimedUp = new Set<string>();
  const claimedDown = new Set<string>();
  const patchById = new Map<string, Partial<GuidedNotehead>>();
  const nextBeams: GuidedBeam[] = [];

  for (const bm of beams) {
    const sys = sysMap.get(bm.systemId);
    if (!sys) continue;
    const claimed = bm.stemSide === 'up' ? claimedUp : claimedDown;
    const seen = new Set<string>();
    const members = bm.noteIds
      .filter((id) => {
        if (seen.has(id) || claimed.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((id) => noteMap.get(id))
      .filter((n): n is GuidedNotehead =>
        Boolean(n && n.systemId === bm.systemId && n.fill === 'filled')
      )
      .sort((a, b) => a.x - b.x);

    if (members.length < 2) continue;
    members.forEach((m) => claimed.add(m.id));

    const first = members[0];
    const last = members[members.length - 1];
    const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
    const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
    const nextStartX = Math.round(getNoteheadStemX(first, bm.stemSide, firstG));
    const nextEndX = Math.round(getNoteheadStemX(last, bm.stemSide, lastG));
    let nextStartY = bm.startY;
    let nextEndY = bm.endY;
    const spanX = Math.max(1, nextEndX - nextStartX);

    // Ensure the beam line never sits on the wrong side of any member notehead
    for (const nh of members) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const sx = getNoteheadStemX(nh, bm.stemSide, g);
      const t = Math.abs(spanX) > 1 ? (sx - nextStartX) / spanX : 0;
      const lineY = nextStartY + (nextEndY - nextStartY) * t;
      if (bm.stemSide === 'up') {
        const maxY = Math.round(nh.y - g * 1.25);
        if (lineY > maxY) {
          const shift = Math.ceil(lineY - maxY);
          nextStartY -= shift;
          nextEndY -= shift;
        }
      } else {
        const minY = Math.round(nh.y + g * 1.25);
        if (lineY < minY) {
          const shift = Math.ceil(minY - lineY);
          nextStartY += shift;
          nextEndY += shift;
        }
      }
    }

    const isSingleVoiceSys = getSystemVoiceCount(sys) === 1;
    for (const nh of members) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const sx = getNoteheadStemX(nh, bm.stemSide, g);
      const t = Math.abs(spanX) > 1 ? (sx - nextStartX) / spanX : 0;
      const lineY = nextStartY + (nextEndY - nextStartY) * t;
      const len = Math.max(Math.round(g * 1.25), Math.round(Math.abs(lineY - nh.y)));
      const prevPatch = patchById.get(nh.id) ?? {};
      const effectiveDir = prevPatch.stemDirection ?? nh.stemDirection;

      if (isSingleVoiceSys) {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: bm.stemSide,
          stemLength: len,
          beamLevel: bm.beamLevel,
          downStemLength: undefined,
          downBeamLevel: undefined,
          voices: [1],
          voice: 1,
        });
      } else if (bm.stemSide === 'up') {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: effectiveDir === 'both' || effectiveDir === 'down' ? (effectiveDir === 'down' ? 'both' : effectiveDir) : 'up',
          stemLength: len,
          beamLevel: bm.beamLevel,
        });
      } else if (effectiveDir === 'both' || effectiveDir === 'up') {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: 'both',
          downStemLength: len,
          downBeamLevel: bm.beamLevel,
          voice: 'both',
        });
      } else {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: 'down',
          stemLength: len,
          beamLevel: bm.beamLevel,
        });
      }
    }

    nextBeams.push({
      ...bm,
      noteIds: members.map((m) => m.id),
      startX: nextStartX,
      startY: nextStartY,
      endX: nextEndX,
      endY: nextEndY,
    });
  }

  const mergedNotes = noteheads.map((nh) => {
    const patch = patchById.get(nh.id);
    return patch ? { ...nh, ...patch } : nh;
  });

  return {
    noteheads: recomputeGuidedNoteheads(mergedNotes, systems, clefs, keyFifths, keyBoxes),
    beams: nextBeams,
  };
}

export interface GuidedMeasureAnalysis {
  measureNumber: number;
  systemId: string;
  accoladeIndex: number;
  trackIndex: number;
  partName?: string;
  colIndex: number;
  missingSegment?: boolean;
  startX: number;
  endX: number;
  midX: number;
  badgeY: number;
  startBar?: BarlineKind;
  endBar?: BarlineKind;
  notes: GuidedNotehead[];
  rests: GuidedRest[];
  hasVoice2: boolean;
  voice1Beats: number;
  voice2Beats: number;
  expectedBeats?: number;
  timeBeats?: number;
  timeBeatType?: number;
  ok: boolean;
  isPickup: boolean;
}

function mergeArcEndpointState(
  prev: 'start' | 'stop' | 'continue' | undefined,
  next: 'start' | 'stop'
): 'start' | 'stop' | 'continue' {
  if (!prev) return next;
  if (prev === 'continue') return 'continue';
  if (prev === next) return prev;
  return 'continue';
}

function buildVoiceTimeline(
  notes: GuidedNotehead[],
  rests: GuidedRest[],
  voice: VoiceNumber,
  sysClef: ClefType,
  keyFifths: number,
  avgGap: number,
  arcs: GuidedArc[] = [],
  staffNum?: number
): { timeline: { x: number; note: OmrNote }[]; totalBeats: number } {
  const tieMap = new Map<string, 'start' | 'stop' | 'continue'>();
  const slurMap = new Map<string, 'start' | 'stop' | 'continue'>();

  for (const arc of arcs) {
    const arcVoices = getArcVoices(arc);
    if (!arcVoices.includes(voice)) continue;
    const targetMap = arc.kind === 'tie' ? tieMap : slurMap;
    targetMap.set(arc.startNoteId, mergeArcEndpointState(targetMap.get(arc.startNoteId), 'start'));
    targetMap.set(arc.endNoteId, mergeArcEndpointState(targetMap.get(arc.endNoteId), 'stop'));
  }

  const voiceNotes = notes
    .filter((n) => getNoteheadVoices(n).includes(voice))
    .sort((a, b) => a.x - b.x);
  const voiceRests = rests
    .filter((r) => getRestVoices(r).includes(voice))
    .sort((a, b) => a.x - b.x);

  const timeline: { x: number; note: OmrNote }[] = [];
  let i = 0;
  while (i < voiceNotes.length) {
    const primary = voiceNotes[i];
    const chordGroup = [primary];
    while (
      i + 1 < voiceNotes.length &&
      belongsToChordGroup(voiceNotes[i + 1], chordGroup, voice, avgGap)
    ) {
      i++;
      chordGroup.push(voiceNotes[i]);
    }

    const effectiveStem: 'up' | 'down' | 'none' =
      primary.stemDirection === 'both'
        ? voice === 1 || voice === 3
          ? 'up'
          : 'down'
        : primary.stemDirection;
    const effectiveBeam: 0 | 1 | 2 | 3 | 4 =
      primary.stemDirection === 'both' && (voice === 2 || voice === 4)
        ? (primary.downBeamLevel ?? primary.beamLevel)
        : primary.beamLevel;

    const noteType = deriveNoteType(primary.fill, effectiveStem, effectiveBeam);
    const durationBeats = noteTypeToBeats(noteType, primary.dots);
    const mainPitch =
      primary.finalPitch ??
      staffPosToPitch(primary.staffPos, sysClef, keyFifths, primary.localAccidental);

    const extraPitches = chordGroup.slice(1).map((cn) => {
      return (
        cn.finalPitch ??
        staffPosToPitch(cn.staffPos, sysClef, keyFifths, cn.localAccidental)
      );
    });

    let groupTie: 'start' | 'stop' | 'continue' | undefined;
    let groupSlur: 'start' | 'stop' | 'continue' | undefined;
    for (const cg of chordGroup) {
      const t = tieMap.get(cg.id);
      if (t) {
        groupTie =
          t === 'continue'
            ? 'continue'
            : mergeArcEndpointState(groupTie, t);
      }
      const s = slurMap.get(cg.id);
      if (s) {
        groupSlur =
          s === 'continue'
            ? 'continue'
            : mergeArcEndpointState(groupSlur, s);
      }
    }

    const isUnisonBoth = getNoteheadVoice(primary) === 'both';
    timeline.push({
      x: primary.x,
      note: {
        id: isUnisonBoth && voice === 2 ? `${primary.id}-v2` : primary.id,
        isRest: false,
        pitch: mainPitch,
        chordPitches: extraPitches.length > 0 ? extraPitches : undefined,
        type: noteType,
        dots: primary.dots,
        durationBeats,
        voice,
        staff: staffNum,
        stemDirection: effectiveStem,
        tie: groupTie,
        slur: groupSlur,
      },
    });
    i++;
  }

  for (const rest of voiceRests) {
    const isUnisonBoth = getRestVoice(rest) === 'both';
    timeline.push({
      x: rest.x,
      note: {
        id: isUnisonBoth && voice === 2 ? `${rest.id}-v2` : rest.id,
        isRest: true,
        type: rest.restType,
        dots: rest.dots,
        durationBeats: rest.durationBeats || noteTypeToBeats(rest.restType, rest.dots),
        voice,
        staff: staffNum,
      },
    });
  }

  timeline.sort((a, b) => a.x - b.x);
  const totalBeats = Number(
    timeline.reduce((acc, item) => acc + item.note.durationBeats, 0).toFixed(3)
  );
  return { timeline, totalBeats };
}

interface StaffValidSegment {
  startX: number;
  endX: number;
  startBar?: BarlineKind;
  endBar?: BarlineKind;
  notes: GuidedNotehead[];
  rests: GuidedRest[];
}

function buildValidSegmentsForSystem(
  sys: GuidedStaffSystem,
  barlines: GuidedBarline[],
  noteheads: GuidedNotehead[],
  rests: GuidedRest[]
): {
  avgGap: number;
  segments: StaffValidSegment[];
} {
  const avgGap = Math.max(
    6,
    (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8
  );
  const sysBars = barlines
    .filter((b) => b.systemId === sys.id)
    .sort((a, b) => a.x - b.x);
  const sysNotes = noteheads
    .filter((n) => n.systemId === sys.id)
    .sort((a, b) => a.x - b.x);
  const sysRests = rests
    .filter((r) => r.systemId === sys.id)
    .sort((a, b) => a.x - b.x);

  const rawSegments: {
    startX: number;
    endX: number;
    startBar?: BarlineKind;
    endBar?: BarlineKind;
  }[] = [];

  let cursorX = sys.leftX;
  let pendingStartBar: BarlineKind | undefined;

  for (const bar of sysBars) {
    if (bar.x - cursorX < avgGap * 2.2) {
      pendingStartBar = bar.kind;
      cursorX = bar.x;
      continue;
    }
    rawSegments.push({
      startX: cursorX,
      endX: bar.x,
      startBar: pendingStartBar,
      endBar: bar.kind,
    });
    pendingStartBar = bar.kind === 'repeat-start' ? 'repeat-start' : undefined;
    cursorX = bar.x;
  }

  const hasTrailingEvents =
    sysNotes.some((n) => n.x > cursorX + avgGap * 0.8) ||
    sysRests.some((r) => r.x > cursorX + avgGap * 0.8);
  if (hasTrailingEvents || rawSegments.length === 0) {
    rawSegments.push({
      startX: cursorX,
      endX: sys.rightX,
      startBar: pendingStartBar,
      endBar: 'single',
    });
  }

  const validSegments: StaffValidSegment[] = [];
  let carryStartBar: BarlineKind | undefined;
  for (let segIdx = 0; segIdx < rawSegments.length; segIdx++) {
    const seg = rawSegments[segIdx];
    const segNotes = sysNotes.filter((n) => n.x >= seg.startX && n.x <= seg.endX);
    const segRests = sysRests.filter((r) => r.x >= seg.startX && r.x <= seg.endX);

    if (
      segIdx === 0 &&
      segNotes.length === 0 &&
      segRests.length === 0 &&
      (seg.endBar === 'repeat-start' || seg.endX - seg.startX <= avgGap * 11)
    ) {
      carryStartBar = seg.endBar;
      continue;
    }

    validSegments.push({
      startX: seg.startX,
      endX: seg.endX,
      startBar: carryStartBar ?? seg.startBar,
      endBar: seg.endBar,
      notes: segNotes,
      rests: segRests,
    });
    carryStartBar = undefined;
  }

  return { avgGap, segments: validSegments };
}

interface AccoladeBucket {
  accoladeIndex: number;
  systems: GuidedStaffSystem[];
}

export interface TrackMetadataPatch {
  partName?: string;
  partAbbreviation?: string;
  transpose?: GuidedStaffSystem['transpose'] | null;
  midiProgram?: number | null;
}

interface CanonicalTrackMeta {
  partName?: string;
  partAbbreviation?: string;
  transpose?: GuidedStaffSystem['transpose'];
  midiProgram?: number;
}

export interface NormalizeAccoladeOptions {
  /** System IDs whose metadata takes priority when merging conflicting metadata on the same track. */
  preferredSystemIds?: string[];
  /** Explicit per-track metadata overrides (including clearing fields to undefined). */
  authoritativeTrackMeta?: Map<number, CanonicalTrackMeta>;
}

function sortSystemsVertically(systems: GuidedStaffSystem[]): GuidedStaffSystem[] {
  const indexById = new Map<string, number>();
  systems.forEach((s, idx) => indexById.set(s.id, idx));
  return [...systems].sort((a, b) => {
    const yDiff = a.leftTopY - b.leftTopY;
    if (Math.abs(yDiff) > 4) return yDiff;
    const idxDiff = (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0);
    if (idxDiff !== 0) return idxDiff;
    return (a.trackIndex ?? 1) - (b.trackIndex ?? 1);
  });
}

/**
 * Partitions systems into strictly contiguous vertical runs sharing the same accoladeIndex.
 * Assigns sequential 1..M accoladeIndex values so non-adjacent staves can never merge.
 */
function groupOrderedAccolades(systems: GuidedStaffSystem[]): AccoladeBucket[] {
  const sorted = sortSystemsVertically(systems);
  const buckets: AccoladeBucket[] = [];
  let prevRawAcc: number | undefined;

  for (const sys of sorted) {
    const rawAcc =
      typeof sys.accoladeIndex === 'number' && Number.isFinite(sys.accoladeIndex)
        ? sys.accoladeIndex
        : undefined;
    const canJoinPrev =
      buckets.length > 0 && rawAcc !== undefined && prevRawAcc !== undefined && rawAcc === prevRawAcc;
    if (canJoinPrev) {
      buckets[buckets.length - 1].systems.push(sys);
    } else {
      buckets.push({
        accoladeIndex: buckets.length + 1,
        systems: [sys],
      });
    }
    prevRawAcc = rawAcc;
  }

  return buckets;
}

interface ResolvedPartUnit {
  systems: GuidedStaffSystem[];
  isGrand: boolean;
  grandStaffGroupId?: string;
  staffGroupType: StaffGroupType;
}

/**
 * Splits a contiguous accolade bucket into Part Units:
 * - Contiguous runs of >= 2 staves sharing the same grandStaffGroupId stay together as one '{ Brace' unit.
 * - Single-staff brace remnants dissolve to 'system' (or 'single' if alone in the accolade).
 * - Single-staff bracket remnants dissolve to 'system' (or 'single' if alone in the accolade).
 * - In multi-staff accolades (size >= 2), 'single' staves are promoted to 'system'.
 */
function resolveBucketPartUnits(bucketSystems: GuidedStaffSystem[]): ResolvedPartUnit[] {
  const n = bucketSystems.length;
  if (n === 0) return [];
  if (n === 1) {
    return [
      {
        systems: [bucketSystems[0]],
        isGrand: false,
        grandStaffGroupId: undefined,
        staffGroupType: 'single',
      },
    ];
  }

  const usedGsIds = new Set<string>();
  const units: ResolvedPartUnit[] = [];

  for (let i = 0; i < n; ) {
    const sys = bucketSystems[i];
    if (sys.staffGroupType === 'grand-staff' && sys.grandStaffGroupId) {
      let j = i + 1;
      while (
        j < n &&
        bucketSystems[j].staffGroupType === 'grand-staff' &&
        bucketSystems[j].grandStaffGroupId === sys.grandStaffGroupId
      ) {
        j++;
      }
      const run = bucketSystems.slice(i, j);
      if (run.length >= 2) {
        let gsId = sys.grandStaffGroupId;
        if (usedGsIds.has(gsId)) {
          let suffix = 2;
          while (usedGsIds.has(`${gsId}-${suffix}`)) suffix++;
          gsId = `${gsId}-${suffix}`;
        }
        usedGsIds.add(gsId);
        units.push({
          systems: run,
          isGrand: true,
          grandStaffGroupId: gsId,
          staffGroupType: 'grand-staff',
        });
        i = j;
        continue;
      }
      // Orphan length-1 brace dissolves to 'system' in a multi-staff accolade
      units.push({
        systems: [sys],
        isGrand: false,
        grandStaffGroupId: undefined,
        staffGroupType: 'system',
      });
      i++;
      continue;
    }

    if (sys.staffGroupType === 'bracket') {
      let j = i + 1;
      while (
        j < n &&
        bucketSystems[j].staffGroupType === 'bracket' &&
        !bucketSystems[j].grandStaffGroupId
      ) {
        j++;
      }
      const run = bucketSystems.slice(i, j);
      const nextType: StaffGroupType = run.length >= 2 ? 'bracket' : 'system';
      for (const s of run) {
        units.push({
          systems: [s],
          isGrand: false,
          grandStaffGroupId: undefined,
          staffGroupType: nextType,
        });
      }
      i = j;
      continue;
    }

    // Any 'single' or 'system' inside a multi-staff accolade is 'system'
    units.push({
      systems: [sys],
      isGrand: false,
      grandStaffGroupId: undefined,
      staffGroupType: 'system',
    });
    i++;
  }

  return units;
}

function sanitizeTrackNumber(val: number | undefined, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
    return Math.round(val);
  }
  return Math.max(1, fallback);
}

/**
 * Single Source of Truth normalizer enforcing MuseScore-aligned notation rules:
 * 1. Only adjacent vertical staves can share an accoladeIndex.
 * 2. Accolade numbers are contiguous 1..M top-to-bottom (+0 or +1).
 * 3. Accolade size 1 ⇔ staffGroupType 'single'; size >= 2 has no 'single' (uses 'system').
 * 4. '[ Bracket' and '{ Brace' require >= 2 contiguous staves in the same accolade.
 * 5. Distinct Part Units inside an accolade have strictly ascending unique trackIndex values;
 *    staves joined by '{ Brace' (grand-staff) share the same trackIndex (Option A).
 * 6. Instrument metadata (partName, partAbbreviation, transpose, midiProgram) stays synchronized
 *    across all staves sharing the same trackIndex.
 */
export function normalizeAccoladeSystems(
  systems: GuidedStaffSystem[],
  options?: NormalizeAccoladeOptions
): GuidedStaffSystem[] {
  if (systems.length === 0) return systems;
  const buckets = groupOrderedAccolades(systems);
  const normById = new Map<string, GuidedStaffSystem>();
  const orderedNorm: GuidedStaffSystem[] = [];

  buckets.forEach((bucket, bucketIdx) => {
    const normAcc = bucketIdx + 1;
    const units = resolveBucketPartUnits(bucket.systems);
    let prevUnitTrack = 0;

    for (const unit of units) {
      const rawTrack = unit.isGrand
        ? sanitizeTrackNumber(unit.systems[0]?.trackIndex, prevUnitTrack + 1)
        : sanitizeTrackNumber(unit.systems[0]?.trackIndex, prevUnitTrack + 1);
      const assignedTrack = Math.max(rawTrack, prevUnitTrack + 1);
      prevUnitTrack = assignedTrack;

      for (const sys of unit.systems) {
        const nextSys: GuidedStaffSystem = {
          ...sys,
          accoladeIndex: normAcc,
          trackIndex: assignedTrack,
          staffGroupType: unit.staffGroupType,
          grandStaffGroupId: unit.isGrand ? unit.grandStaffGroupId : undefined,
        };
        normById.set(sys.id, nextSys);
        orderedNorm.push(nextSys);
      }
    }
  });

  // Synchronize instrument metadata across all staves sharing the same trackIndex
  const preferredOrder = new Map<string, number>();
  (options?.preferredSystemIds ?? []).forEach((id, idx) => preferredOrder.set(id, idx));

  const byTrack = new Map<number, GuidedStaffSystem[]>();
  for (const sys of orderedNorm) {
    const t = sys.trackIndex ?? 1;
    const list = byTrack.get(t) ?? [];
    list.push(sys);
    byTrack.set(t, list);
  }

  for (const [trackNum, trackStaves] of byTrack.entries()) {
    const auth = options?.authoritativeTrackMeta?.get(trackNum);
    let meta: CanonicalTrackMeta;
    if (auth) {
      meta = auth;
    } else {
      const prioritized = [...trackStaves].sort((a, b) => {
        const pa = preferredOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const pb = preferredOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return 0; // preserve reading order
      });
      const firstName = prioritized.find((s) => Boolean(s.partName?.trim()))?.partName;
      const firstAbbr = prioritized.find((s) => Boolean(s.partAbbreviation?.trim()))?.partAbbreviation;
      const firstTranspose = prioritized.find((s) => s.transpose !== undefined)?.transpose;
      const firstMidi = prioritized.find((s) => typeof s.midiProgram === 'number')?.midiProgram;
      meta = {
        partName: firstName,
        partAbbreviation: firstAbbr,
        transpose: firstTranspose,
        midiProgram: firstMidi,
      };
    }

    for (const sys of trackStaves) {
      normById.set(sys.id, {
        ...sys,
        partName: meta.partName,
        partAbbreviation: meta.partAbbreviation,
        transpose: meta.transpose,
        midiProgram: meta.midiProgram,
      });
    }
  }

  return systems.map((sys) => normById.get(sys.id) ?? sys);
}

/**
 * Returns the track badge for a staff inside its accolade:
 * - "S1.1", "S1.2", ... when 2+ staves in the same accolade share trackIndex ('{ Brace').
 * - "S1", "S2", ... otherwise.
 */
export function formatStaffTrackBadge(
  sys: GuidedStaffSystem,
  allSystems: GuidedStaffSystem[]
): string {
  const trackNum = sys.trackIndex ?? 1;
  const buckets = groupOrderedAccolades(allSystems);
  const bucket = buckets.find((b) => b.systems.some((s) => s.id === sys.id));
  if (!bucket) return `S${trackNum}`;
  const siblings = bucket.systems.filter((s) => (s.trackIndex ?? 1) === trackNum);
  if (siblings.length >= 2) {
    const subIdx = siblings.findIndex((s) => s.id === sys.id);
    if (subIdx >= 0) return `S${trackNum}.${subIdx + 1}`;
  }
  return `S${trackNum}`;
}

/**
 * Groups staves across accolades into separate toggleable rows for Chord/Lyric track lists,
 * splitting '{ Brace' staves sharing the same trackIndex into distinct upper/lower sub-rows
 * so RH and LH can be toggled independently while keeping the '{' gutter in GroupedTrackList.
 */
export function buildTrackSlotEntries(
  systems: GuidedStaffSystem[]
): Array<[number, GuidedStaffSystem[]]> {
  const buckets = groupOrderedAccolades(systems);
  const slotMap = new Map<string, { trackNum: number; subSlot: number; systems: GuidedStaffSystem[] }>();

  for (const bucket of buckets) {
    const subCountByTrack = new Map<number, number>();
    for (const sys of bucket.systems) {
      const trackNum = sys.trackIndex ?? 1;
      const subSlot = subCountByTrack.get(trackNum) ?? 0;
      subCountByTrack.set(trackNum, subSlot + 1);
      const key = `${trackNum}:${subSlot}`;
      const existing = slotMap.get(key);
      if (existing) {
        existing.systems.push(sys);
      } else {
        slotMap.set(key, { trackNum, subSlot, systems: [sys] });
      }
    }
  }

  return Array.from(slotMap.values())
    .sort((a, b) => a.trackNum - b.trackNum || a.subSlot - b.subSlot)
    .map((entry) => [entry.trackNum, entry.systems]);
}

function getSelectedContiguousSpan(
  ordered: GuidedStaffSystem[],
  selectedIds: string[]
): { firstIdx: number; lastIdx: number; selIndices: number[] } | null {
  const sel = new Set(selectedIds);
  const selIndices: number[] = [];
  ordered.forEach((s, idx) => {
    if (sel.has(s.id)) selIndices.push(idx);
  });
  if (selIndices.length === 0) return null;
  return {
    firstIdx: selIndices[0],
    lastIdx: selIndices[selIndices.length - 1],
    selIndices,
  };
}

function findContiguousGroupRange(
  ordered: GuidedStaffSystem[],
  idx: number
): [number, number] | null {
  const sys = ordered[idx];
  if (!sys) return null;
  const acc = sys.accoladeIndex ?? 1;
  if (sys.staffGroupType === 'grand-staff' && sys.grandStaffGroupId) {
    let start = idx;
    let end = idx;
    while (
      start > 0 &&
      (ordered[start - 1].accoladeIndex ?? 1) === acc &&
      ordered[start - 1].staffGroupType === 'grand-staff' &&
      ordered[start - 1].grandStaffGroupId === sys.grandStaffGroupId
    ) {
      start--;
    }
    while (
      end < ordered.length - 1 &&
      (ordered[end + 1].accoladeIndex ?? 1) === acc &&
      ordered[end + 1].staffGroupType === 'grand-staff' &&
      ordered[end + 1].grandStaffGroupId === sys.grandStaffGroupId
    ) {
      end++;
    }
    return end > start ? [start, end] : null;
  }
  if (sys.staffGroupType === 'bracket') {
    let start = idx;
    let end = idx;
    while (
      start > 0 &&
      (ordered[start - 1].accoladeIndex ?? 1) === acc &&
      ordered[start - 1].staffGroupType === 'bracket' &&
      !ordered[start - 1].grandStaffGroupId
    ) {
      start--;
    }
    while (
      end < ordered.length - 1 &&
      (ordered[end + 1].accoladeIndex ?? 1) === acc &&
      ordered[end + 1].staffGroupType === 'bracket' &&
      !ordered[end + 1].grandStaffGroupId
    ) {
      end++;
    }
    return end > start ? [start, end] : null;
  }
  return null;
}

export function canApplySystemGroupAction(
  systems: GuidedStaffSystem[],
  selectedIds: string[],
  mode: StaffGroupType
): { enabled: boolean; reason?: 'min-two' | 'select-two' } {
  if (selectedIds.length === 0 || systems.length === 0) {
    return { enabled: false, reason: 'min-two' };
  }
  if (mode === 'single') {
    return { enabled: true };
  }
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  if (ordered.length < 2) {
    return { enabled: false, reason: 'min-two' };
  }
  if (mode === 'system') {
    return { enabled: true };
  }
  // 'bracket' or 'grand-staff'
  const span = getSelectedContiguousSpan(ordered, selectedIds);
  if (!span) return { enabled: false, reason: 'select-two' };
  if (span.selIndices.length >= 2) return { enabled: true };

  const idx = span.firstIdx;
  const sys = ordered[idx];
  const acc = sys.accoladeIndex ?? 1;
  const accIndices = ordered
    .map((s, i) => ((s.accoladeIndex ?? 1) === acc ? i : -1))
    .filter((i) => i >= 0);
  if (accIndices.length <= 2) {
    return { enabled: true };
  }
  // Inside a >= 3-staff accolade, allow 1-staff click only if converting an existing brace/bracket group
  return findContiguousGroupRange(ordered, idx)
    ? { enabled: true }
    : { enabled: false, reason: 'select-two' };
}

/**
 * Applies a Systems icon-bar action ('single' | 'system' | 'bracket' | 'grand-staff')
 * and returns a fully normalized, MuseScore-compliant staff array.
 */
export function applySystemGroupAction(
  systems: GuidedStaffSystem[],
  selectedIds: string[],
  mode: StaffGroupType
): GuidedStaffSystem[] {
  if (systems.length === 0 || selectedIds.length === 0) return systems;
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  const span = getSelectedContiguousSpan(ordered, selectedIds);
  if (!span) return normalized;

  if (mode === 'single') {
    const sel = new Set(selectedIds);
    let nextAcc = 0;
    let prevWasDetached = false;
    const updatedOrdered = ordered.map((s, i) => {
      if (sel.has(s.id)) {
        nextAcc++;
        prevWasDetached = true;
        return {
          ...s,
          accoladeIndex: nextAcc,
          staffGroupType: 'single' as const,
          grandStaffGroupId: undefined,
        };
      }
      const sameOrigAcc =
        i > 0 && (s.accoladeIndex ?? 1) === (ordered[i - 1].accoladeIndex ?? 1);
      if (!sameOrigAcc || prevWasDetached) {
        nextAcc++;
      }
      prevWasDetached = false;
      return {
        ...s,
        accoladeIndex: nextAcc,
      };
    });
    const byId = new Map(updatedOrdered.map((s) => [s.id, s]));
    return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
  }

  if (ordered.length < 2) return normalized;

  if (mode === 'system') {
    if (span.selIndices.length === 1) {
      const idx = span.firstIdx;
      const sys = ordered[idx];
      const acc = sys.accoladeIndex ?? 1;
      const accSize = ordered.filter((s) => (s.accoladeIndex ?? 1) === acc).length;
      if (accSize >= 2) {
        const nextOrdered = ordered.map((s, i) =>
          i === idx
            ? { ...s, staffGroupType: 'system' as const, grandStaffGroupId: undefined }
            : s
        );
        const byId = new Map(nextOrdered.map((s) => [s.id, s]));
        return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
      }
      // Single staff: pair with adjacent neighbor (prefer below, else above)
      const neighborIdx = idx < ordered.length - 1 ? idx + 1 : idx - 1;
      const sStart = Math.min(idx, neighborIdx);
      const sEnd = Math.max(idx, neighborIdx);
      const targetAcc = ordered[sStart].accoladeIndex ?? 1;
      const endOrigAcc = ordered[sEnd].accoladeIndex ?? 1;
      const nextOrdered = ordered.map((s, i) => {
        if (i >= sStart && i <= sEnd) {
          return {
            ...s,
            accoladeIndex: targetAcc,
            staffGroupType:
              s.staffGroupType === 'grand-staff' && s.grandStaffGroupId
                ? ('grand-staff' as const)
                : ('system' as const),
            grandStaffGroupId:
              s.staffGroupType === 'grand-staff' && s.grandStaffGroupId
                ? s.grandStaffGroupId
                : undefined,
          };
        }
        if (i > sEnd && (s.accoladeIndex ?? 1) === endOrigAcc) {
          return { ...s, accoladeIndex: targetAcc };
        }
        return s;
      });
      const byId = new Map(nextOrdered.map((s) => [s.id, s]));
      return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
    }

    // Multi-selection: merge contiguous span into one accolade; preserve nested valid braces
    // only when the span is larger than a single brace group itself.
    const { firstIdx, lastIdx } = span;
    const targetAcc = ordered[firstIdx].accoladeIndex ?? 1;
    const endOrigAcc = ordered[lastIdx].accoladeIndex ?? 1;
    const spanSlice = ordered.slice(firstIdx, lastIdx + 1);
    const gsCounts = new Map<string, number>();
    for (const s of spanSlice) {
      if (s.staffGroupType === 'grand-staff' && s.grandStaffGroupId) {
        gsCounts.set(s.grandStaffGroupId, (gsCounts.get(s.grandStaffGroupId) ?? 0) + 1);
      }
    }
    const isExactSingleBrace =
      gsCounts.size === 1 && Array.from(gsCounts.values())[0] === spanSlice.length;

    const nextOrdered = ordered.map((s, i) => {
      if (i >= firstIdx && i <= lastIdx) {
        const keepGrand =
          !isExactSingleBrace &&
          s.staffGroupType === 'grand-staff' &&
          Boolean(s.grandStaffGroupId) &&
          (gsCounts.get(s.grandStaffGroupId!) ?? 0) >= 2;
        return {
          ...s,
          accoladeIndex: targetAcc,
          staffGroupType: keepGrand ? ('grand-staff' as const) : ('system' as const),
          grandStaffGroupId: keepGrand ? s.grandStaffGroupId : undefined,
        };
      }
      if (i > lastIdx && (s.accoladeIndex ?? 1) === endOrigAcc) {
        return { ...s, accoladeIndex: targetAcc };
      }
      return s;
    });
    const byId = new Map(nextOrdered.map((s) => [s.id, s]));
    return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
  }

  // mode === 'bracket' || mode === 'grand-staff'
  let spanStart = span.firstIdx;
  let spanEnd = span.lastIdx;

  if (span.selIndices.length === 1) {
    const idx = span.firstIdx;
    const acc = ordered[idx].accoladeIndex ?? 1;
    const accIndices = ordered
      .map((s, i) => ((s.accoladeIndex ?? 1) === acc ? i : -1))
      .filter((i) => i >= 0);

    if (accIndices.length === 2) {
      spanStart = accIndices[0];
      spanEnd = accIndices[1];
    } else if (accIndices.length === 1) {
      const neighborIdx = idx < ordered.length - 1 ? idx + 1 : idx - 1;
      spanStart = Math.min(idx, neighborIdx);
      spanEnd = Math.max(idx, neighborIdx);
    } else {
      const existingRange = findContiguousGroupRange(ordered, idx);
      if (!existingRange) return normalized;
      [spanStart, spanEnd] = existingRange;
    }
  }

  const targetAcc = ordered[spanStart].accoladeIndex ?? 1;
  const endOrigAcc = ordered[spanEnd].accoladeIndex ?? 1;
  const spanSlice = ordered.slice(spanStart, spanEnd + 1);
  const topStaff = spanSlice[0];

  if (mode === 'grand-staff') {
    const gsId = `gs-${targetAcc}-${Date.now()}`;
    const sharedTrack = topStaff.trackIndex ?? 1;
    const nextOrdered = ordered.map((s, i) => {
      if (i >= spanStart && i <= spanEnd) {
        return {
          ...s,
          accoladeIndex: targetAcc,
          trackIndex: sharedTrack,
          staffGroupType: 'grand-staff' as const,
          grandStaffGroupId: gsId,
        };
      }
      if (i > spanEnd && (s.accoladeIndex ?? 1) === endOrigAcc) {
        return { ...s, accoladeIndex: targetAcc };
      }
      return s;
    });
    const byId = new Map(nextOrdered.map((s) => [s.id, s]));
    return normalizeAccoladeSystems(
      systems.map((s) => byId.get(s.id) ?? s),
      { preferredSystemIds: [topStaff.id] }
    );
  }

  // mode === 'bracket'
  const gsCounts = new Map<string, number>();
  for (const s of spanSlice) {
    if (s.staffGroupType === 'grand-staff' && s.grandStaffGroupId) {
      gsCounts.set(s.grandStaffGroupId, (gsCounts.get(s.grandStaffGroupId) ?? 0) + 1);
    }
  }
  const isExactSingleBrace =
    gsCounts.size === 1 && Array.from(gsCounts.values())[0] === spanSlice.length;

  const nextOrdered = ordered.map((s, i) => {
    if (i >= spanStart && i <= spanEnd) {
      const keepGrand =
        !isExactSingleBrace &&
        s.staffGroupType === 'grand-staff' &&
        Boolean(s.grandStaffGroupId) &&
        (gsCounts.get(s.grandStaffGroupId!) ?? 0) >= 2;
      return {
        ...s,
        accoladeIndex: targetAcc,
        staffGroupType: keepGrand ? ('grand-staff' as const) : ('bracket' as const),
        grandStaffGroupId: keepGrand ? s.grandStaffGroupId : undefined,
      };
    }
    if (i > spanEnd && (s.accoladeIndex ?? 1) === endOrigAcc) {
      return { ...s, accoladeIndex: targetAcc };
    }
    return s;
  });
  const byId = new Map(nextOrdered.map((s) => [s.id, s]));
  return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
}

export function getAccoladeEditBounds(
  systems: GuidedStaffSystem[],
  selectedIds: string[]
): { min: number; max: number } {
  if (systems.length === 0 || selectedIds.length === 0) return { min: 1, max: 1 };
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  const span = getSelectedContiguousSpan(ordered, selectedIds);
  if (!span) return { min: 1, max: 1 };
  if (span.firstIdx === 0) return { min: 1, max: 1 };
  const prevAcc = ordered[span.firstIdx - 1].accoladeIndex ?? 1;
  return { min: prevAcc, max: prevAcc + 1 };
}

/**
 * Changes the accolade index of the selected contiguous span while keeping
 * accolade numbers contiguous and strictly non-decreasing top-to-bottom.
 */
export function applyAccoladeChangeAction(
  systems: GuidedStaffSystem[],
  selectedIds: string[],
  targetAccolade: number
): GuidedStaffSystem[] {
  if (systems.length === 0 || selectedIds.length === 0) return systems;
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  const span = getSelectedContiguousSpan(ordered, selectedIds);
  if (!span) return normalized;

  const { min, max } = getAccoladeEditBounds(normalized, selectedIds);
  const clamped = Math.max(min, Math.min(max, Math.round(targetAccolade)));
  const origFirstAcc = ordered[span.firstIdx].accoladeIndex ?? 1;
  if (clamped === origFirstAcc && span.firstIdx === span.lastIdx) {
    return normalized;
  }

  let nextOrdered: GuidedStaffSystem[];
  if (clamped > origFirstAcc) {
    const delta = clamped - origFirstAcc;
    nextOrdered = ordered.map((s, i) => {
      if (i < span.firstIdx) return s;
      if (i <= span.lastIdx) {
        return { ...s, accoladeIndex: clamped };
      }
      return { ...s, accoladeIndex: (s.accoladeIndex ?? 1) + delta };
    });
  } else {
    nextOrdered = ordered.map((s, i) => {
      if (i >= span.firstIdx && i <= span.lastIdx) {
        return { ...s, accoladeIndex: clamped };
      }
      return s;
    });
  }

  const byId = new Map(nextOrdered.map((s) => [s.id, s]));
  return normalizeAccoladeSystems(systems.map((s) => byId.get(s.id) ?? s));
}

function expandSelectionWithBraceSiblings(
  ordered: GuidedStaffSystem[],
  selectedIds: string[]
): Set<string> {
  const expanded = new Set(selectedIds);
  const gsKeys = new Set<string>();
  for (const s of ordered) {
    if (expanded.has(s.id) && s.staffGroupType === 'grand-staff' && s.grandStaffGroupId) {
      gsKeys.add(`${s.accoladeIndex ?? 1}:${s.grandStaffGroupId}`);
    }
  }
  if (gsKeys.size > 0) {
    for (const s of ordered) {
      if (s.staffGroupType === 'grand-staff' && s.grandStaffGroupId) {
        if (gsKeys.has(`${s.accoladeIndex ?? 1}:${s.grandStaffGroupId}`)) {
          expanded.add(s.id);
        }
      }
    }
  }
  return expanded;
}

export function getTrackEditBounds(
  systems: GuidedStaffSystem[],
  selectedIds: string[]
): { min: number; max: number } {
  if (systems.length === 0 || selectedIds.length === 0) return { min: 1, max: 32 };
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  const expanded = expandSelectionWithBraceSiblings(ordered, selectedIds);
  const buckets = groupOrderedAccolades(normalized);

  let requiredMin = 1;
  for (const bucket of buckets) {
    const units = resolveBucketPartUnits(bucket.systems);
    const firstSelUnitIdx = units.findIndex((u) => u.systems.some((s) => expanded.has(s.id)));
    if (firstSelUnitIdx > 0) {
      const prevTrack = units[firstSelUnitIdx - 1].systems[0]?.trackIndex ?? 1;
      requiredMin = Math.max(requiredMin, prevTrack + 1);
    }
  }

  return { min: requiredMin, max: 32 };
}

/**
 * Updates trackIndex on the selected Part Unit(s) (expanding '{ Brace' siblings together).
 * Enforces strictly ascending trackIndex within each accolade and adopts existing instrument
 * metadata when assigning a track number that already exists in another accolade.
 */
export function applyTrackChangeAction(
  systems: GuidedStaffSystem[],
  selectedIds: string[],
  targetTrack: number
): GuidedStaffSystem[] {
  if (systems.length === 0 || selectedIds.length === 0) return systems;
  const normalized = normalizeAccoladeSystems(systems);
  const ordered = sortSystemsVertically(normalized);
  const expanded = expandSelectionWithBraceSiblings(ordered, selectedIds);
  const buckets = groupOrderedAccolades(normalized);
  const { min, max } = getTrackEditBounds(normalized, selectedIds);
  const clamped = Math.max(min, Math.min(max, Math.round(targetTrack)));

  const updatedById = new Map<string, GuidedStaffSystem>();
  const preferredSystemIds: string[] = [];

  for (const bucket of buckets) {
    const units = resolveBucketPartUnits(bucket.systems);
    let nextAssignedForSel = clamped;
    let prevTrack = 0;

    for (const unit of units) {
      const isUnitSelected = unit.systems.some((s) => expanded.has(s.id));
      let nextTrack: number;
      if (isUnitSelected) {
        nextTrack = Math.max(nextAssignedForSel, prevTrack + 1);
        nextAssignedForSel = nextTrack + 1;
        // Prefer an existing named staff on this target track (if one exists elsewhere)
        const existingOther = ordered.find(
          (cand) =>
            !expanded.has(cand.id) &&
            (cand.trackIndex ?? 1) === nextTrack &&
            Boolean(cand.partName?.trim() || cand.partAbbreviation?.trim())
        );
        if (existingOther) {
          preferredSystemIds.push(existingOther.id);
        } else {
          preferredSystemIds.push(unit.systems[0].id);
        }
      } else {
        const curTrack = unit.systems[0]?.trackIndex ?? prevTrack + 1;
        nextTrack = Math.max(curTrack, prevTrack + 1);
      }
      prevTrack = nextTrack;
      for (const s of unit.systems) {
        updatedById.set(s.id, { ...s, trackIndex: nextTrack });
      }
    }
  }

  return normalizeAccoladeSystems(
    systems.map((s) => updatedById.get(s.id) ?? s),
    { preferredSystemIds }
  );
}

/**
 * Updates instrument metadata (name, abbreviation, transposition, MIDI program)
 * and automatically propagates changes to ALL staves sharing each affected trackIndex.
 */
export function applyTrackInstrumentAction(
  systems: GuidedStaffSystem[],
  selectedIds: string[],
  patch: TrackMetadataPatch
): GuidedStaffSystem[] {
  if (systems.length === 0 || selectedIds.length === 0) return systems;
  const normalized = normalizeAccoladeSystems(systems);
  const sel = new Set(selectedIds);
  const affectedTracks = new Map<number, GuidedStaffSystem>();
  for (const s of normalized) {
    if (!sel.has(s.id)) continue;
    const t = s.trackIndex ?? 1;
    if (!affectedTracks.has(t)) affectedTracks.set(t, s);
  }
  if (affectedTracks.size === 0) return normalized;

  const authoritativeTrackMeta = new Map<number, CanonicalTrackMeta>();
  for (const [trackNum, rep] of affectedTracks.entries()) {
    let nextName = rep.partName;
    let nextAbbr = rep.partAbbreviation;
    let nextTranspose = rep.transpose;
    let nextMidi = rep.midiProgram;

    if (patch.partName !== undefined) {
      const trimmed = patch.partName.trim();
      if (!trimmed) {
        nextName = undefined;
      } else {
        const nextOpt = findInstrumentOption(patch.partName);
        if (!nextOpt) {
          nextName = patch.partName;
        } else {
          const prevAbbr = (rep.partAbbreviation ?? '').trim();
          const prevCatalogAbbr = findInstrumentOption(rep.partName)?.abbreviation ?? '';
          const shouldSyncAbbr =
            Boolean(nextOpt.abbreviation) && (!prevAbbr || prevAbbr === prevCatalogAbbr);
          nextName = patch.partName;
          nextAbbr = shouldSyncAbbr ? nextOpt.abbreviation : rep.partAbbreviation;
          nextTranspose = nextOpt.transpose ? { ...nextOpt.transpose } : undefined;
          nextMidi = nextOpt.midiProgram;
        }
      }
    }

    if (patch.partAbbreviation !== undefined) {
      nextAbbr = patch.partAbbreviation.trim() ? patch.partAbbreviation : undefined;
    }
    if (patch.transpose !== undefined) {
      nextTranspose = patch.transpose === null ? undefined : patch.transpose;
    }
    if (patch.midiProgram !== undefined) {
      nextMidi = patch.midiProgram === null ? undefined : patch.midiProgram;
    }

    authoritativeTrackMeta.set(trackNum, {
      partName: nextName,
      partAbbreviation: nextAbbr,
      transpose: nextTranspose,
      midiProgram: nextMidi,
    });
  }

  return normalizeAccoladeSystems(normalized, { authoritativeTrackMeta });
}

/**
 * Finds all barlines belonging to the same accolade as the given seed barline IDs
 * that are vertically aligned with them (at most one closest match per sibling staff).
 */
export function findAlignedAccoladeBarlines(
  systems: GuidedStaffSystem[],
  barlines: GuidedBarline[],
  seedBarlineIds: string[],
  customTolerancePx?: number
): GuidedBarline[] {
  if (seedBarlineIds.length === 0 || barlines.length === 0) return [];
  const seedSet = new Set(seedBarlineIds);
  const sysIndexById = new Map<string, number>();
  const sysById = new Map<string, GuidedStaffSystem>();
  systems.forEach((s, idx) => {
    sysIndexById.set(s.id, idx);
    sysById.set(s.id, s);
  });

  const getAccoladeKey = (systemId: string): number | null => {
    const sys = sysById.get(systemId);
    if (!sys) return null;
    const idx = sysIndexById.get(systemId) ?? 0;
    return sys.accoladeIndex ?? idx + 1;
  };

  const sysIdsByAcc = new Map<number, string[]>();
  for (const s of systems) {
    const acc = getAccoladeKey(s.id);
    if (acc === null) continue;
    const list = sysIdsByAcc.get(acc) ?? [];
    list.push(s.id);
    sysIdsByAcc.set(acc, list);
  }

  const matchedIds = new Set<string>(seedBarlineIds);

  for (const seed of barlines) {
    if (!seedSet.has(seed.id)) continue;
    const acc = getAccoladeKey(seed.systemId);
    const seedSys = sysById.get(seed.systemId);
    if (acc === null || !seedSys) continue;
    const siblingSysIds = sysIdsByAcc.get(acc) ?? [];
    if (siblingSysIds.length < 2) continue;

    const geom = getSystemGeometryAtX(seedSys, seed.x);
    const tolerance =
      customTolerancePx ?? Math.max(14, Math.min(36, Math.round(geom.lineGap * 2.2)));

    for (const sibSysId of siblingSysIds) {
      if (sibSysId === seed.systemId) continue;
      let bestBar: GuidedBarline | null = null;
      let bestDist = Infinity;
      for (const candidate of barlines) {
        if (candidate.systemId !== sibSysId) continue;
        const dist = Math.abs(candidate.x - seed.x);
        if (dist <= tolerance && dist < bestDist) {
          bestDist = dist;
          bestBar = candidate;
        }
      }
      if (bestBar) {
        matchedIds.add(bestBar.id);
      }
    }
  }

  return barlines.filter((b) => matchedIds.has(b.id));
}

export function resolveEffectiveTimeSignaturesBySystem(
  systems: GuidedStaffSystem[],
  timeSignature: GuidedTimeSignature,
  timeSignatures?: GuidedTimeSignature[]
): Map<string, { beats: number; beatType: number; expectedBeats: number; source: GuidedTimeSignature }> {
  const result = new Map<
    string,
    { beats: number; beatType: number; expectedBeats: number; source: GuidedTimeSignature }
  >();
  const buckets = groupOrderedAccolades(systems);
  const bySysId = new Map<string, GuidedTimeSignature>();
  for (const ts of timeSignatures ?? []) {
    if (ts.systemId) bySysId.set(ts.systemId, ts);
  }

  let activeBeats = Math.max(1, timeSignature?.beats || 4);
  let activeBeatType = Math.max(1, timeSignature?.beatType || 4);
  let activeSource: GuidedTimeSignature = timeSignature;

  for (const bucket of buckets) {
    for (const sys of bucket.systems) {
      const explicit = bySysId.get(sys.id);
      if (explicit && !explicit.cleared && explicit.detectedBy !== 'inherited') {
        activeBeats = Math.max(1, explicit.beats || 4);
        activeBeatType = Math.max(1, explicit.beatType || 4);
        activeSource = explicit;
      }
      result.set(sys.id, {
        beats: activeBeats,
        beatType: activeBeatType,
        expectedBeats: Number((activeBeats * (4 / activeBeatType)).toFixed(3)),
        source: explicit ?? activeSource,
      });
    }
  }
  return result;
}

export function analyzeGuidedMeasures(params: {
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  rests: GuidedRest[];
  clefs: GuidedClefItem[];
  keyFifths: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
}): {
  expectedBeats: number;
  hasAnyVoice2: boolean;
  hasMultiTrack: boolean;
  measureCount: number;
  okMeasureCount: number;
  measures: GuidedMeasureAnalysis[];
} {
  const {
    systems,
    barlines,
    noteheads,
    rests,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
  } = params;
  const meterMap = resolveEffectiveTimeSignaturesBySystem(systems, timeSignature, timeSignatures);
  const firstOrdered = groupOrderedAccolades(systems)[0]?.systems[0];
  const primaryMeter = firstOrdered ? meterMap.get(firstOrdered.id) : undefined;
  const expectedBeats =
    primaryMeter?.expectedBeats ??
    Number(((timeSignature.beats || 4) * (4 / (timeSignature.beatType || 4))).toFixed(3));
  const primaryClef: ClefType = clefs[0]?.clef ?? 'treble';
  const buckets = groupOrderedAccolades(systems);
  const hasMultiTrack = buckets.some((b) => b.systems.length >= 2);

  const hasAnyVoice2 =
    noteheads.some((n) => {
      const v = getNoteheadVoice(n);
      return v === 2 || v === 'both';
    }) ||
    rests.some((r) => {
      const v = getRestVoice(r);
      return v === 2 || v === 'both';
    });

  const out: GuidedMeasureAnalysis[] = [];
  let measureNum = 1;
  let measureCount = 0;
  let okMeasureCount = 0;

  buckets.forEach((bucket, bucketIdx) => {
    const perStaff = bucket.systems.map((sys, slotIdx) => {
      const sysClef = clefs.find((c) => c.systemId === sys.id)?.clef ?? primaryClef;
      const sysFifths = getSystemKeyFifths(sys.id, keyBoxes, keyFifths);
      const sysMeter = meterMap.get(sys.id);
      const sysExpectedBeats = sysMeter?.expectedBeats ?? expectedBeats;
      const sysTimeBeats = sysMeter?.beats ?? timeSignature.beats;
      const sysTimeBeatType = sysMeter?.beatType ?? timeSignature.beatType;
      const { avgGap, segments } = buildValidSegmentsForSystem(sys, barlines, noteheads, rests);
      return {
        sys,
        slotIdx,
        sysClef,
        sysFifths,
        sysExpectedBeats,
        sysTimeBeats,
        sysTimeBeatType,
        avgGap,
        segments,
      };
    });

    const maxCols = Math.max(...perStaff.map((p) => p.segments.length), 0);

    for (let colIdx = 0; colIdx < maxCols; colIdx++) {
      const colCells = perStaff.map((ps) => {
        const seg = ps.segments[colIdx];
        if (!seg) {
          return {
            ps,
            seg: null,
            v1Total: 0,
            v2Total: 0,
            v1Count: 0,
            segHasVoice2: false,
          };
        }
        const v1 = buildVoiceTimeline(seg.notes, seg.rests, 1, ps.sysClef, ps.sysFifths, ps.avgGap);
        const v2 = buildVoiceTimeline(seg.notes, seg.rests, 2, ps.sysClef, ps.sysFifths, ps.avgGap);
        const segHasVoice2 =
          v2.timeline.length > 0 ||
          seg.notes.some((n) => {
            const v = getNoteheadVoice(n);
            return v === 2 || v === 'both';
          }) ||
          seg.rests.some((r) => {
            const v = getRestVoice(r);
            return v === 2 || v === 'both';
          });
        return {
          ps,
          seg,
          v1Total: v1.totalBeats,
          v2Total: v2.totalBeats,
          v1Count: v1.timeline.length,
          segHasVoice2,
        };
      });

      const activeContentCells = colCells.filter(
        (c) => c.seg && (c.seg.notes.length > 0 || c.seg.rests.length > 0)
      );
      const isPickup =
        bucketIdx === 0 &&
        colIdx === 0 &&
        activeContentCells.length > 0 &&
        activeContentCells.some(
          (c) => c.seg!.notes.length > 0 && c.v1Total > 0 && c.v1Total < c.ps.sysExpectedBeats - 0.01
        ) &&
        activeContentCells.every(
          (c) =>
            c.v1Total < c.ps.sysExpectedBeats - 0.01 &&
            (!c.segHasVoice2 || c.v2Total <= 0 || c.v2Total < c.ps.sysExpectedBeats - 0.01)
        );

      const assignedNumber = isPickup ? 0 : measureNum;
      let colAllOk = true;

      for (const cell of colCells) {
        const { ps, seg, v1Total, v2Total, v1Count, segHasVoice2 } = cell;
        if (!seg) {
          const fallbackStart = Math.max(ps.sys.leftX, ps.sys.rightX - ps.avgGap * 4);
          const midX = (fallbackStart + ps.sys.rightX) / 2;
          const geom = getSystemGeometryAtX(ps.sys, midX);
          colAllOk = false;
          out.push({
            measureNumber: assignedNumber,
            systemId: ps.sys.id,
            accoladeIndex: bucket.accoladeIndex,
            trackIndex: ps.sys.trackIndex ?? ps.slotIdx + 1,
            partName: ps.sys.partName,
            colIndex: colIdx,
            missingSegment: true,
            startX: fallbackStart,
            endX: ps.sys.rightX,
            midX,
            badgeY: geom.topY - ps.avgGap * 1.4,
            startBar: undefined,
            endBar: 'single',
            notes: [],
            rests: [],
            hasVoice2: false,
            voice1Beats: 0,
            voice2Beats: 0,
            expectedBeats: ps.sysExpectedBeats,
            timeBeats: ps.sysTimeBeats,
            timeBeatType: ps.sysTimeBeatType,
            ok: false,
            isPickup,
          });
          continue;
        }

        const v1Ok =
          isPickup ||
          (v1Count === 0 && !segHasVoice2) ||
          Math.abs(v1Total - ps.sysExpectedBeats) < 0.01;
        const v2Ok = !segHasVoice2 || isPickup || Math.abs(v2Total - ps.sysExpectedBeats) < 0.01;
        const cellOk = v1Ok && v2Ok;
        if (!cellOk) colAllOk = false;

        const midX = (seg.startX + seg.endX) / 2;
        const geom = getSystemGeometryAtX(ps.sys, midX);

        out.push({
          measureNumber: assignedNumber,
          systemId: ps.sys.id,
          accoladeIndex: bucket.accoladeIndex,
          trackIndex: ps.sys.trackIndex ?? ps.slotIdx + 1,
          partName: ps.sys.partName,
          colIndex: colIdx,
          startX: seg.startX,
          endX: seg.endX,
          midX,
          badgeY: geom.topY - ps.avgGap * 1.4,
          startBar: seg.startBar,
          endBar: seg.endBar,
          notes: seg.notes,
          rests: seg.rests,
          hasVoice2: segHasVoice2,
          voice1Beats: v1Total,
          voice2Beats: v2Total,
          expectedBeats: ps.sysExpectedBeats,
          timeBeats: ps.sysTimeBeats,
          timeBeatType: ps.sysTimeBeatType,
          ok: cellOk,
          isPickup,
        });
      }

      measureCount += 1;
      if (colAllOk) okMeasureCount += 1;
      if (!isPickup) measureNum++;
    }
  });

  return {
    expectedBeats,
    hasAnyVoice2,
    hasMultiTrack,
    measureCount,
    okMeasureCount,
    measures: out,
  };
}

function buildOmrMeasureFromCells(params: {
  cells: GuidedMeasureAnalysis[];
  systems: GuidedStaffSystem[];
  clefs: GuidedClefItem[];
  primaryClef: ClefType;
  keyFifths: number;
  keyBoxes?: GuidedKeySignatureBox[];
  arcs: GuidedArc[];
  expectedBeats: number;
  timeSignature: GuidedTimeSignature;
  fallbackMeasureNumber: number;
  isMultiStaffPart: boolean;
  harmonies?: GuidedHarmonyItem[];
  effectiveChordNotation?: 'de' | 'en';
  lyrics?: GuidedLyricItem[];
  lang?: 'de' | 'en';
}): OmrMeasure {
  const {
    cells,
    systems,
    clefs,
    primaryClef,
    keyFifths,
    keyBoxes,
    arcs,
    expectedBeats,
    timeSignature,
    fallbackMeasureNumber,
    isMultiStaffPart,
    harmonies = [],
    effectiveChordNotation = 'en',
    lyrics = [],
    lang = 'de',
  } = params;

  const allNotes: OmrNote[] = [];
  const allHarmonies: OmrHarmony[] = [];
  const confidences: number[] = [];
  const hints: string[] = [];

  cells.forEach((m, staffIdx) => {
    const staffNum = isMultiStaffPart ? staffIdx + 1 : undefined;
    const sys = systems.find((s) => s.id === m.systemId);
    const sysClef = clefs.find((c) => c.systemId === m.systemId)?.clef ?? primaryClef;
    const sysFifths = getSystemKeyFifths(m.systemId, keyBoxes, keyFifths);
    const avgGap = sys
      ? Math.max(6, (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8)
      : 12;

    const v1 = buildVoiceTimeline(m.notes, m.rests, 1, sysClef, sysFifths, avgGap, arcs, staffNum);
    const v1Notes: OmrNote[] = v1.timeline.map((t) => t.note);

    let extraVoiceNotes: OmrNote[] = [];
    for (const vNum of [2, 3, 4] as const) {
      if (
        vNum === 2 &&
        !m.hasVoice2 &&
        !m.notes.some((n) => getNoteheadVoices(n).includes(2)) &&
        !m.rests.some((r) => getRestVoices(r).includes(2))
      ) {
        continue;
      }
      if (
        vNum >= 3 &&
        !m.notes.some((n) => getNoteheadVoices(n).includes(vNum)) &&
        !m.rests.some((r) => getRestVoices(r).includes(vNum))
      ) {
        continue;
      }
      const vt = buildVoiceTimeline(
        m.notes,
        m.rests,
        vNum,
        sysClef,
        sysFifths,
        avgGap,
        arcs,
        staffNum
      );
      extraVoiceNotes = extraVoiceNotes.concat(vt.timeline.map((t) => t.note));
    }

    const mExpectedBeats = m.expectedBeats ?? expectedBeats;
    const mTimeBeats = m.timeBeats ?? timeSignature.beats;
    const mTimeBeatType = m.timeBeatType ?? timeSignature.beatType;

    if (v1Notes.length === 0 && extraVoiceNotes.length === 0) {
      v1Notes.push({
        id: `guided-m${m.measureNumber}-${m.systemId}-rest`,
        isRest: true,
        type: 'whole',
        durationBeats: mExpectedBeats,
        voice: 1,
        staff: staffNum,
      });
    }

    allNotes.push(...v1Notes, ...extraVoiceNotes);

    // Map chord symbols positioned above this measure cell (only primary staff of a multi-staff part or single staff)
    if (staffIdx === 0 && harmonies.length > 0) {
      const cellHarmonies = harmonies
        .filter((h) => {
          if (h.systemId !== m.systemId) return false;
          const cx = h.x + h.width / 2;
          return cx >= m.startX - 4 && cx < m.endX + 4;
        })
        .sort((a, b) => a.x - b.x);

      if (cellHarmonies.length > 0) {
        // Compute beat offset for each voice-1 event inside this measure cell
        let cursorBeats = 0;
        const v1Timed = v1.timeline.map((t) => {
          const entry = { x: t.x, beat: cursorBeats };
          cursorBeats += t.note.durationBeats;
          return entry;
        });
        const span = Math.max(1, m.endX - m.startX);

        for (const h of cellHarmonies) {
          const cx = h.x + h.width / 2;
          let beatOffset = 0;
          if (v1Timed.length > 0) {
            let bestDist = Infinity;
            for (const ev of v1Timed) {
              const d = Math.abs(ev.x - cx);
              if (d < bestDist) {
                bestDist = d;
                beatOffset = ev.beat;
              }
            }
          } else {
            const rel = Math.max(0, Math.min(0.99, (cx - m.startX) / span));
            beatOffset = Math.round(rel * mExpectedBeats * 4) / 4;
          }

          allHarmonies.push({
            id: h.id,
            beatOffset,
            rootStep: h.rootStep,
            rootAlter: h.rootAlter,
            kind: h.kind,
            kindText: h.kindText,
            bassStep: h.bassStep,
            bassAlter: h.bassAlter,
            rawText: h.rawText,
            displayText: formatChordSymbol(h, effectiveChordNotation, 'unicode'),
            parenthesized: h.parenthesized || undefined,
            notationHint: effectiveChordNotation,
          });
        }
      }
    }

    // Map multi-verse / multi-repeat lyric rows onto voice-1 non-rest notes of primary vocal staff
    if (staffIdx === 0 && lyrics.length > 0) {
      const vocalEvents = v1.timeline.filter((t) => !t.note.isRest);
      if (vocalEvents.length > 0) {
        // Assign deterministic non-colliding MusicXML <lyric number="..."> per distinct row within this system
        const sysLyricsAll = lyrics.filter((ly) => ly.systemId === m.systemId);
        const rowKeyFor = (ly: GuidedLyricItem) => ly.rowId ?? `v-${ly.verse}`;
        const rowMeta = new Map<
          string,
          { minY: number; minX: number; firstId: string; preferredVerse: number }
        >();
        for (const ly of sysLyricsAll) {
          const rk = rowKeyFor(ly);
          const cur = rowMeta.get(rk);
          const prefV = Math.max(1, ly.verses?.[0] ?? ly.verse ?? 1);
          if (!cur) {
            rowMeta.set(rk, { minY: ly.y, minX: ly.x, firstId: ly.id, preferredVerse: prefV });
          } else {
            if (ly.y < cur.minY) cur.minY = ly.y;
            if (ly.x < cur.minX) {
              cur.minX = ly.x;
              cur.firstId = ly.id;
            }
          }
        }
        const sortedRowEntries = Array.from(rowMeta.entries()).sort(
          (a, b) => a[1].minY - b[1].minY || a[1].preferredVerse - b[1].preferredVerse
        );
        const rowNumberMap = new Map<string, number>();
        const usedNumbers = new Set<number>();
        for (const [rk, meta] of sortedRowEntries) {
          let candidate = meta.preferredVerse;
          while (usedNumbers.has(candidate)) {
            candidate += 1;
          }
          usedNumbers.add(candidate);
          rowNumberMap.set(rk, candidate);
        }

        const vocalIds = new Set(vocalEvents.map((t) => t.note.id));
        const allCellNoteIds = new Set(m.notes.map((n) => n.id));
        const cellLyrics = sysLyricsAll
          .filter((ly) => {
            if (ly.anchorNoteId && vocalIds.has(ly.anchorNoteId)) return true;
            if (ly.anchorNoteId && allCellNoteIds.has(ly.anchorNoteId)) return true;
            const cx = ly.x + ly.width / 2;
            return cx >= m.startX - 4 && cx < m.endX + 4;
          })
          .sort((a, b) => {
            const na = rowNumberMap.get(rowKeyFor(a)) ?? a.verse;
            const nb = rowNumberMap.get(rowKeyFor(b)) ?? b.verse;
            return na !== nb ? na - nb : a.x - b.x;
          });

        for (const ly of cellLyrics) {
          let targetEvent =
            (ly.anchorNoteId
              ? vocalEvents.find((ev) => ev.note.id === ly.anchorNoteId)
              : undefined) ?? null;
          if (!targetEvent) {
            const cx = ly.x + ly.width / 2;
            let bestDist = Infinity;
            for (const ev of vocalEvents) {
              const d = Math.abs(ev.x - cx);
              if (d < bestDist) {
                bestDist = d;
                targetEvent = ev;
              }
            }
          }
          if (targetEvent) {
            const rk = rowKeyFor(ly);
            const assignedNum = rowNumberMap.get(rk) ?? Math.max(1, ly.verse);
            const isCont = Boolean(
              ly.isExtendContinuation ||
                /^_+$/.test((ly.rawText || '').trim()) ||
                (ly.text.trim() === '' && ly.extend)
            );
            const hasMultiOrRepeat =
              (ly.verses && ly.verses.length > 1) || (ly.repeats && ly.repeats.length > 0);
            const isFirstInRow = !isCont && rowMeta.get(rk)?.firstId === ly.id;
            const labelPrefix =
              hasMultiOrRepeat && isFirstInRow
                ? `${formatLyricRowLabel(ly.verses ?? [ly.verse], ly.repeats ?? [], ly.rowLabel)} `
                : '';
            const exportText = isCont
              ? ''
              : labelPrefix && !ly.text.startsWith(labelPrefix.trim())
                ? `${labelPrefix}${ly.text}`
                : ly.text;

            const entry: OmrLyric = {
              verse: assignedNum,
              syllabic: isCont ? 'single' : ly.syllabic,
              text: exportText,
              ...(ly.extend || isCont ? { extend: true } : {}),
              ...(isCont ? { extendType: 'stop' as const } : {}),
            };
            const list = targetEvent.note.lyrics ?? [];
            const existingIdx = list.findIndex((item) => item.verse === assignedNum);
            if (existingIdx >= 0) {
              list[existingIdx] = entry;
            } else {
              list.push(entry);
            }
            list.sort((a, b) => a.verse - b.verse);
            targetEvent.note.lyrics = list;
          }
        }
      }
    }

    const v1Diff = Math.abs(m.voice1Beats - mExpectedBeats);
    const v2Diff = m.hasVoice2 ? Math.abs(m.voice2Beats - mExpectedBeats) : 0;
    const maxDiff = Math.max(v1Diff, v2Diff);
    const conf = m.missingSegment
      ? 68
      : m.isPickup
        ? 97
        : maxDiff < 0.01
          ? 99
          : maxDiff <= 0.5
            ? 88
            : maxDiff <= 1.0
              ? 74
              : 58;
    confidences.push(conf);

    const prefix = isMultiStaffPart ? `${lang === 'en' ? 'Stf.' : 'Sys.'}${staffIdx + 1}: ` : '';
    if (m.missingSegment) {
      hints.push(
        lang === 'en'
          ? `${prefix}Missing barline (filled with rest)`
          : `${prefix}Fehlender Taktstrich (mit Pause aufgefüllt)`
      );
    } else if (m.isPickup) {
      hints.push(
        m.hasVoice2
          ? lang === 'en'
            ? `${prefix}Pickup (V1: ${m.voice1Beats}/${mExpectedBeats} · V2: ${m.voice2Beats}/${mExpectedBeats})`
            : `${prefix}Auftakt (St. 1: ${m.voice1Beats}/${mExpectedBeats} · St. 2: ${m.voice2Beats}/${mExpectedBeats})`
          : lang === 'en'
            ? `${prefix}Pickup (${m.voice1Beats} / ${mExpectedBeats} beats)`
            : `${prefix}Auftakt (${m.voice1Beats} / ${mExpectedBeats} Schläge)`
      );
    } else if (!m.ok) {
      hints.push(
        m.hasVoice2
          ? lang === 'en'
            ? `${prefix}V1: ${m.voice1Beats}/${mExpectedBeats} · V2: ${m.voice2Beats}/${mExpectedBeats} beats`
            : `${prefix}St. 1: ${m.voice1Beats}/${mExpectedBeats} · St. 2: ${m.voice2Beats}/${mExpectedBeats} Schläge`
          : lang === 'en'
            ? `${prefix}Detected ${m.voice1Beats} beats (${mTimeBeats}/${mTimeBeatType} = ${mExpectedBeats})`
            : `${prefix}Erkannte Schlagzahl ${m.voice1Beats} (Takt ${mTimeBeats}/${mTimeBeatType} = ${mExpectedBeats})`
      );
    }
  });

  const primaryCell = cells[0];
  return {
    number: primaryCell?.measureNumber ?? fallbackMeasureNumber,
    notes: allNotes,
    harmonies: allHarmonies.length > 0 ? allHarmonies : undefined,
    confidence: confidences.length > 0 ? Math.min(...confidences) : 80,
    isPickup: primaryCell?.isPickup || undefined,
    implicit: primaryCell?.isPickup || undefined,
    startBarline: primaryCell?.startBar,
    endBarline: primaryCell?.endBar,
    voice1Beats: primaryCell?.voice1Beats,
    voice2Beats: primaryCell?.hasVoice2 ? primaryCell.voice2Beats : undefined,
    timeBeats: primaryCell?.timeBeats,
    timeBeatType: primaryCell?.timeBeatType,
    noteHint: hints.length > 0 ? hints.join(' · ') : undefined,
  };
}

export function buildFinalScoreFromGuided(params: {
  filename: string;
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  rests?: GuidedRest[];
  arcs?: GuidedArc[];
  clefs: GuidedClefItem[];
  keyFifths: number;
  keyBoxes?: GuidedKeySignatureBox[];
  timeSignature: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  harmonies?: GuidedHarmonyItem[];
  chordNotationMode?: ChordNotationMode;
  lyrics?: GuidedLyricItem[];
  tempoBpm?: number;
  lang?: 'de' | 'en';
}): OmrScoreResult {
  const {
    filename,
    systems,
    barlines,
    noteheads,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
    lang = 'de',
  } = params;
  const rests = params.rests ?? [];
  const arcs = params.arcs ?? [];
  const harmonies = params.harmonies ?? [];
  const lyrics = params.lyrics ?? [];
  const effectiveChordNotation = resolveEffectiveChordNotation(
    params.chordNotationMode,
    harmonies
  );
  const primaryClef: ClefType = clefs[0]?.clef ?? 'treble';
  const analysis = analyzeGuidedMeasures({
    systems,
    barlines,
    noteheads,
    rests,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
  });
  const expectedBeats = analysis.expectedBeats;
  const buckets = groupOrderedAccolades(systems);
  const orderedSystems = buckets.flatMap((b) => b.systems);

  const cleanTitle = deriveDefaultTitleFromFilename(filename);

  let measures: OmrMeasure[] = [];
  let parts: OmrScorePart[] | undefined;

  if (!analysis.hasMultiTrack) {
    measures = analysis.measures.map((m) =>
      buildOmrMeasureFromCells({
        cells: [m],
        systems,
        clefs,
        primaryClef,
        keyFifths,
        keyBoxes,
        arcs,
        expectedBeats,
        timeSignature,
        fallbackMeasureNumber: m.measureNumber,
        isMultiStaffPart: false,
        harmonies,
        effectiveChordNotation,
        lyrics,
        lang,
      })
    );

    if (measures.length >= 2 && measures[0].isPickup) {
      const last = measures[measures.length - 1];
      const lastV1 =
        last.voice1Beats ??
        last.notes.filter((n) => (n.voice ?? 1) === 1).reduce((a, n) => a + n.durationBeats, 0);
      if (lastV1 > 0 && lastV1 < expectedBeats - 0.01) {
        last.implicit = true;
        last.confidence = Math.max(last.confidence, 95);
        last.noteHint =
          lang === 'en'
            ? `Closing measure for pickup (${lastV1} / ${expectedBeats} beats)`
            : `Schlusstakt zum Auftakt (${lastV1} / ${expectedBeats} Schläge)`;
      }
    }
  } else {
    // Group systems within each accolade into part candidates (keeping grand-staff pairs atomic)
    interface BucketPartCandidate {
      slotIndices: number[];
      trackIndex: number;
      systems: GuidedStaffSystem[];
      isGrand: boolean;
      staffGroupType: GuidedStaffSystem['staffGroupType'];
      names: string[];
      abbreviations: string[];
      canonicalKeys: string[];
    }

    const extractBucketCandidates = (bucket: AccoladeBucket): BucketPartCandidate[] => {
      const out: BucketPartCandidate[] = [];
      const consumed = new Set<number>();

      for (let sIdx = 0; sIdx < bucket.systems.length; sIdx++) {
        if (consumed.has(sIdx)) continue;
        const sys = bucket.systems[sIdx];
        const isGrand = sys.staffGroupType === 'grand-staff' && Boolean(sys.grandStaffGroupId);

        let slotIndices: number[];
        if (isGrand) {
          const siblings: number[] = [];
          bucket.systems.forEach((cand, cIdx) => {
            if (
              !consumed.has(cIdx) &&
              cand.grandStaffGroupId &&
              cand.grandStaffGroupId === sys.grandStaffGroupId
            ) {
              siblings.push(cIdx);
            }
          });
          slotIndices = siblings.length >= 2 ? siblings : [sIdx];
        } else {
          slotIndices = [sIdx];
        }

        slotIndices.forEach((idx) => consumed.add(idx));
        const unitSystems = slotIndices.map((idx) => bucket.systems[idx]);
        const names = unitSystems
          .map((u) => u.partName?.trim() ?? '')
          .filter(Boolean);
        const abbreviations = unitSystems
          .map((u) => u.partAbbreviation?.trim() ?? '')
          .filter(Boolean);
        const keySet = new Set<string>();
        for (const label of [...names, ...abbreviations]) {
          const key = getCanonicalInstrumentKey(label);
          if (key) keySet.add(key);
        }

        out.push({
          slotIndices,
          trackIndex: sys.trackIndex ?? sIdx + 1,
          systems: unitSystems,
          isGrand: slotIndices.length >= 2,
          staffGroupType:
            slotIndices.length >= 2
              ? 'grand-staff'
              : sys.staffGroupType === 'bracket' || sys.staffGroupType === 'system'
                ? sys.staffGroupType
                : 'single',
          names,
          abbreviations,
          canonicalKeys: Array.from(keySet),
        });
      }
      return out;
    };

    const templateBucket = buckets.reduce(
      (best, b) => (b.systems.length > best.systems.length ? b : best),
      buckets[0]
    );

    interface PartSpec {
      id: string;
      name: string;
      abbreviation?: string;
      transpose?: GuidedStaffSystem['transpose'];
      midiProgram?: number;
      trackIndex: number;
      staffCount: number;
      isGrand: boolean;
      slotIndices: number[];
      staffGroupType: GuidedStaffSystem['staffGroupType'];
      staveClefs: ClefType[];
      staveKeyFifths: number[];
      canonicalKeys: Set<string>;
      collectedNames: string[];
      collectedAbbreviations: string[];
    }

    const templateCandidates = extractBucketCandidates(templateBucket);
    const partSpecs: PartSpec[] = templateCandidates.map((cand, idx) => {
      const initialName = cand.names[0] ?? '';
      const initialAbbr = cand.abbreviations[0] ?? '';
      return {
        id: `P${idx + 1}`,
        name: initialName,
        abbreviation: initialAbbr || undefined,
        trackIndex: cand.trackIndex,
        staffCount: cand.slotIndices.length,
        isGrand: cand.isGrand,
        slotIndices: cand.slotIndices,
        staffGroupType: cand.staffGroupType,
        staveClefs: cand.systems.map(
          (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
        ),
        staveKeyFifths: cand.systems.map((target) =>
          getSystemKeyFifths(target.id, keyBoxes, keyFifths)
        ),
        canonicalKeys: new Set(cand.canonicalKeys),
        collectedNames: [...cand.names],
        collectedAbbreviations: [...cand.abbreviations],
      };
    });

    // Two-phase matching per accolade:
    // Phase 1: Name/Alias/Abbreviation match (canonical key equivalence, e.g. "Flöte" ↔ "Fl.", "Piano" ↔ "Pno." ↔ "Klavier")
    // Phase 2: Positional fallback for unnamed/unmatched staves (respecting grand-staff parity first)
    const bucketSpecMatch = new Map<number, Map<string, BucketPartCandidate>>();

    const doesCandidateMatchSpec = (cand: BucketPartCandidate, spec: PartSpec): boolean => {
      if (cand.canonicalKeys.length === 0) return false;
      for (const ck of cand.canonicalKeys) {
        if (spec.canonicalKeys.has(ck)) return true;
      }
      for (const cLabel of [...cand.names, ...cand.abbreviations]) {
        for (const sLabel of [spec.name, spec.abbreviation, ...spec.collectedNames, ...spec.collectedAbbreviations]) {
          if (doInstrumentNamesMatch(cLabel, sLabel)) return true;
        }
      }
      return false;
    };

    const registerMatchedCandidate = (spec: PartSpec, cand: BucketPartCandidate) => {
      cand.names.forEach((n) => {
        if (!spec.collectedNames.includes(n)) spec.collectedNames.push(n);
      });
      cand.abbreviations.forEach((ab) => {
        if (!spec.collectedAbbreviations.includes(ab)) spec.collectedAbbreviations.push(ab);
      });
      cand.canonicalKeys.forEach((k) => spec.canonicalKeys.add(k));
    };

    // Process buckets in score reading order so earlier lines supply the preferred full name
    for (const bucket of buckets) {
      const candidates = extractBucketCandidates(bucket);
      const matchedMap = new Map<string, BucketPartCandidate>();
      const usedCandidateIndices = new Set<number>();
      const usedSpecIds = new Set<string>();

      // If this IS the template bucket, bind directly so slot order is preserved 1:1
      if (bucket.accoladeIndex === templateBucket.accoladeIndex) {
        candidates.forEach((cand, idx) => {
          const spec = partSpecs[idx];
          if (!spec) return;
          matchedMap.set(spec.id, cand);
          usedCandidateIndices.add(idx);
          usedSpecIds.add(spec.id);
        });
        bucketSpecMatch.set(bucket.accoladeIndex, matchedMap);
        continue;
      }

      // Phase 1: Match by canonical name / alias / abbreviation
      candidates.forEach((cand, cIdx) => {
        if (cand.canonicalKeys.length === 0) return;
        let bestSpec: PartSpec | null = null;
        let bestPenalty = Infinity;

        for (const spec of partSpecs) {
          if (usedSpecIds.has(spec.id)) continue;
          if (!doesCandidateMatchSpec(cand, spec)) continue;
          const grandPenalty = cand.isGrand === spec.isGrand ? 0 : 100;
          const trackPenalty =
            cand.trackIndex === spec.trackIndex ? 0 : 25 + Math.abs(cand.trackIndex - spec.trackIndex);
          const distPenalty = Math.abs(cand.slotIndices[0] - spec.slotIndices[0]);
          const penalty = grandPenalty + trackPenalty + distPenalty;
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            bestSpec = spec;
          }
        }

        if (bestSpec) {
          matchedMap.set(bestSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(bestSpec.id);
          registerMatchedCandidate(bestSpec, cand);
        }
      });

      // Phase 2: Positional fallback for unmatched candidates
      candidates.forEach((cand, cIdx) => {
        if (usedCandidateIndices.has(cIdx)) return;

        // If candidate has a distinctive instrument name that conflicts with every unused spec,
        // append it as a new PartSpec instead of merging two different named instruments.
        const hasUnusedCompatSpec = partSpecs.some((spec) => !usedSpecIds.has(spec.id));
        const hasExplicitUnmatchedName =
          cand.canonicalKeys.length > 0 &&
          partSpecs.every(
            (spec) => spec.canonicalKeys.size === 0 || !doesCandidateMatchSpec(cand, spec)
          ) &&
          partSpecs.every((spec) => spec.canonicalKeys.size > 0);

        if (hasExplicitUnmatchedName && !hasUnusedCompatSpec) {
          const newSpec: PartSpec = {
            id: `P${partSpecs.length + 1}`,
            name: cand.names[0] ?? `Instrument ${partSpecs.length + 1}`,
            abbreviation: cand.abbreviations[0] || undefined,
            trackIndex: cand.trackIndex,
            staffCount: cand.slotIndices.length,
            isGrand: cand.isGrand,
            slotIndices: cand.slotIndices,
            staffGroupType: cand.staffGroupType,
            staveClefs: cand.systems.map(
              (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
            ),
            staveKeyFifths: cand.systems.map((target) =>
              getSystemKeyFifths(target.id, keyBoxes, keyFifths)
            ),
            canonicalKeys: new Set(cand.canonicalKeys),
            collectedNames: [...cand.names],
            collectedAbbreviations: [...cand.abbreviations],
          };
          partSpecs.push(newSpec);
          matchedMap.set(newSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(newSpec.id);
          return;
        }

        // Only match by position when there's an unused spec that doesn't already conflict by name
        let fallbackSpec: PartSpec | null = null;
        let bestPenalty = Infinity;
        for (const spec of partSpecs) {
          if (usedSpecIds.has(spec.id)) continue;
          const bothNamedConflict =
            cand.canonicalKeys.length > 0 &&
            spec.canonicalKeys.size > 0 &&
            !doesCandidateMatchSpec(cand, spec);
          if (bothNamedConflict) continue;
          const grandPenalty = cand.isGrand === spec.isGrand ? 0 : 100;
          const trackPenalty =
            cand.trackIndex === spec.trackIndex ? 0 : 25 + Math.abs(cand.trackIndex - spec.trackIndex);
          const distPenalty = Math.abs(cand.slotIndices[0] - spec.slotIndices[0]);
          const penalty = grandPenalty + trackPenalty + distPenalty;
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            fallbackSpec = spec;
          }
        }

        if (fallbackSpec) {
          matchedMap.set(fallbackSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(fallbackSpec.id);
          registerMatchedCandidate(fallbackSpec, cand);
        } else {
          // Truly new instrument entering in a later accolade
          const newSpec: PartSpec = {
            id: `P${partSpecs.length + 1}`,
            name: cand.names[0] ?? `Instrument ${partSpecs.length + 1}`,
            abbreviation: cand.abbreviations[0] || undefined,
            trackIndex: cand.trackIndex,
            staffCount: cand.slotIndices.length,
            isGrand: cand.isGrand,
            slotIndices: cand.slotIndices,
            staffGroupType: cand.staffGroupType,
            staveClefs: cand.systems.map(
              (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
            ),
            staveKeyFifths: cand.systems.map((target) =>
              getSystemKeyFifths(target.id, keyBoxes, keyFifths)
            ),
            canonicalKeys: new Set(cand.canonicalKeys),
            collectedNames: [...cand.names],
            collectedAbbreviations: [...cand.abbreviations],
          };
          partSpecs.push(newSpec);
          matchedMap.set(newSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(newSpec.id);
        }
      });

      bucketSpecMatch.set(bucket.accoladeIndex, matchedMap);
    }

    // Finalize display name, abbreviation, transpose & MIDI program: prefer earliest non-empty value in reading order
    partSpecs.forEach((spec, idx) => {
      let chosenName = '';
      let chosenAbbr = '';
      let chosenTranspose: GuidedStaffSystem['transpose'] = undefined;
      let chosenMidi: number | undefined = undefined;
      for (const bucket of buckets) {
        const matched = bucketSpecMatch.get(bucket.accoladeIndex)?.get(spec.id);
        if (!matched) continue;
        if (!chosenName && matched.names.length > 0) chosenName = matched.names[0];
        if (!chosenAbbr && matched.abbreviations.length > 0) chosenAbbr = matched.abbreviations[0];
        if (!chosenTranspose) {
          const foundT = matched.systems.find((s) => s.transpose)?.transpose;
          if (foundT) chosenTranspose = foundT;
        }
        if (chosenMidi === undefined) {
          const foundM = matched.systems.find((s) => typeof s.midiProgram === 'number')?.midiProgram;
          if (foundM !== undefined) chosenMidi = foundM;
        }
      }
      spec.name =
        chosenName ||
        spec.collectedNames[0] ||
        (spec.isGrand ? (lang === 'en' ? 'Piano' : 'Klavier') : `Instrument ${idx + 1}`);
      spec.abbreviation =
        chosenAbbr ||
        spec.collectedAbbreviations[0] ||
        getInstrumentAbbreviation(spec.name) ||
        undefined;
      spec.transpose = chosenTranspose ?? getInstrumentTranspose(spec.name);
      spec.midiProgram = chosenMidi ?? getInstrumentMidiProgram(spec.name);
    });

    const partMeasuresMap = new Map<string, OmrMeasure[]>();
    partSpecs.forEach((spec) => partMeasuresMap.set(spec.id, []));

    // Group analysis cells by (accoladeIndex, colIndex) preserving piece measure order
    const colsByAccAndCol = new Map<string, { accoladeIndex: number; colIndex: number; cells: GuidedMeasureAnalysis[] }>();
    const orderedColKeys: string[] = [];
    for (const cell of analysis.measures) {
      const k = `${cell.accoladeIndex}:${cell.colIndex}`;
      if (!colsByAccAndCol.has(k)) {
        colsByAccAndCol.set(k, {
          accoladeIndex: cell.accoladeIndex,
          colIndex: cell.colIndex,
          cells: [],
        });
        orderedColKeys.push(k);
      }
      colsByAccAndCol.get(k)!.cells.push(cell);
    }

    for (const colKey of orderedColKeys) {
      const colGroup = colsByAccAndCol.get(colKey)!;
      const matchedInBucket = bucketSpecMatch.get(colGroup.accoladeIndex);
      const cellBySysId = new Map(colGroup.cells.map((c) => [c.systemId, c]));
      const refCell = colGroup.cells[0];

      for (const spec of partSpecs) {
        const matchedCand = matchedInBucket?.get(spec.id);
        const isMultiStaffPart = spec.staffCount >= 2;
        const matchedCells: GuidedMeasureAnalysis[] = [];

        for (let localStaffIdx = 0; localStaffIdx < spec.staffCount; localStaffIdx++) {
          const targetSys = matchedCand?.systems[localStaffIdx];
          const found = targetSys ? cellBySysId.get(targetSys.id) : undefined;
          if (found) {
            matchedCells.push(found);
          } else if (refCell) {
            matchedCells.push({
              ...refCell,
              systemId: targetSys?.id ?? `${refCell.systemId}-tacet-${spec.id}-s${localStaffIdx}`,
              trackIndex: spec.slotIndices[localStaffIdx] !== undefined ? spec.slotIndices[localStaffIdx] + 1 : localStaffIdx + 1,
              notes: [],
              rests: [],
              hasVoice2: false,
              voice1Beats: 0,
              voice2Beats: 0,
              ok: true,
              missingSegment: false,
            });
          }
        }

        const built = buildOmrMeasureFromCells({
          cells: matchedCells,
          systems,
          clefs,
          primaryClef: spec.staveClefs[0] ?? primaryClef,
          keyFifths: spec.staveKeyFifths[0] ?? keyFifths,
          keyBoxes,
          arcs,
          expectedBeats,
          timeSignature,
          fallbackMeasureNumber: refCell?.measureNumber ?? 1,
          isMultiStaffPart,
          harmonies,
          effectiveChordNotation,
          lyrics,
          lang,
        });
        partMeasuresMap.get(spec.id)!.push(built);
      }
    }

    parts = partSpecs.map((spec) => {
      const pMeasures = partMeasuresMap.get(spec.id) ?? [];
      if (pMeasures.length >= 2 && pMeasures[0].isPickup) {
        const last = pMeasures[pMeasures.length - 1];
        const lastV1 =
          last.voice1Beats ??
          last.notes
            .filter((n) => (n.staff ?? 1) === 1 && (n.voice ?? 1) === 1)
            .reduce((a, n) => a + n.durationBeats, 0);
        if (lastV1 > 0 && lastV1 < expectedBeats - 0.01) {
          last.implicit = true;
          last.confidence = Math.max(last.confidence, 95);
          last.noteHint =
            lang === 'en'
              ? `Closing measure for pickup (${lastV1} / ${expectedBeats} beats)`
              : `Schlusstakt zum Auftakt (${lastV1} / ${expectedBeats} Schläge)`;
        }
      }

      return {
        id: spec.id,
        name: spec.name,
        abbreviation: spec.abbreviation,
        transpose: spec.transpose,
        midiProgram: spec.midiProgram,
        staffCount: spec.staffCount,
        staffGroupType: spec.staffGroupType ?? 'single',
        clef: spec.staveClefs[0] ?? primaryClef,
        staveClefs: spec.staveClefs.length >= 2 ? spec.staveClefs : undefined,
        keyFifths: spec.staveKeyFifths[0] ?? keyFifths,
        staveKeyFifths: spec.staveKeyFifths.length >= 2 ? spec.staveKeyFifths : undefined,
        measures: pMeasures,
      };
    });

    measures = parts[0]?.measures ?? [];
  }

  // Normalize MusicXML 4.0 melisma spans (start / continue / stop) across measures and systems
  const normalizeMelismaExtendTypesOnMeasures = (partMeasures: OmrMeasure[]) => {
    const byTrack = new Map<string, Array<{ note: OmrNote; ly: OmrLyric }>>();
    for (const m of partMeasures) {
      for (const n of m.notes) {
        if (n.isRest || !n.lyrics || n.lyrics.length === 0) continue;
        const staffNum = n.staff ?? 1;
        for (const ly of n.lyrics) {
          const key = `${staffNum}::${ly.verse}`;
          const list = byTrack.get(key) ?? [];
          list.push({ note: n, ly });
          byTrack.set(key, list);
        }
      }
    }

    const toDrop = new Map<OmrNote, Set<OmrLyric>>();
    for (const seq of byTrack.values()) {
      let i = 0;
      while (i < seq.length) {
        const cur = seq[i].ly;
        const isCont =
          cur.extendType === 'continue' ||
          cur.extendType === 'stop' ||
          (cur.text.trim() === '' && Boolean(cur.extend));
        if (isCont) {
          // Drop orphan '_' continuation that has no preceding syllable
          const set = toDrop.get(seq[i].note) ?? new Set<OmrLyric>();
          set.add(cur);
          toDrop.set(seq[i].note, set);
          i += 1;
          continue;
        }
        // Look ahead for consecutive '_' continuation notes belonging to this syllable
        let end = i;
        while (end + 1 < seq.length) {
          const nxt = seq[end + 1].ly;
          const nxtIsCont =
            nxt.extendType === 'continue' ||
            nxt.extendType === 'stop' ||
            (nxt.text.trim() === '' && Boolean(nxt.extend));
          if (!nxtIsCont) break;
          end += 1;
        }
        if (end > i) {
          cur.extend = true;
          cur.extendType = 'start';
          for (let j = i + 1; j < end; j++) {
            seq[j].ly.text = '';
            seq[j].ly.extend = true;
            seq[j].ly.extendType = 'continue';
          }
          seq[end].ly.text = '';
          seq[end].ly.extend = true;
          seq[end].ly.extendType = 'stop';
        } else if (cur.extend) {
          // Explicit single-note extender (e.g. "neu_")
          delete cur.extendType;
        }
        i = end + 1;
      }
    }

    for (const [note, dropSet] of toDrop.entries()) {
      if (!note.lyrics) continue;
      const filtered = note.lyrics.filter((item) => !dropSet.has(item));
      note.lyrics = filtered.length > 0 ? filtered : undefined;
    }
  };

  if (parts && parts.length > 0) {
    for (const p of parts) {
      normalizeMelismaExtendTypesOnMeasures(p.measures);
    }
    measures = parts[0]?.measures ?? [];
  } else {
    normalizeMelismaExtendTypesOnMeasures(measures);
  }

  const initialTimeBeats = measures[0]?.timeBeats ?? timeSignature.beats;
  const initialTimeBeatType = measures[0]?.timeBeatType ?? timeSignature.beatType;
  const scoreBase = {
    title: cleanTitle,
    subtitle: '',
    composer: '',
    lyricist: '',
    arranger: '',
    copyright: '',
    tempoBpm: params.tempoBpm ?? 108,
    keyFifths,
    timeBeats: initialTimeBeats,
    timeBeatType: initialTimeBeatType,
    clef: primaryClef,
    measures,
    parts,
  };

  const musicXml = buildMusicXml(scoreBase);

  return {
    ...scoreBase,
    musicXml,
    sourceFilename: filename,
    diagnostics:
      lang === 'en'
        ? [
            `Guided offline workflow completed (${buckets.length} accolade(s), ${orderedSystems.length} staff/staves${parts ? `, ${parts.length} instruments/parts` : ''}, ${barlines.length} barline(s)${analysis.hasAnyVoice2 ? ', two-voice' : ''}).`,
            `${noteheads.length} noteheads, ${rests.length} rests, and ${arcs.length} arcs verified across ${measures.length} measure(s).`,
            `Final metadata: ${primaryClef === 'bass' ? 'Bass clef' : primaryClef === 'alto' ? 'Alto clef' : 'Treble clef'} · ${keyFifths} accidental(s) · ${timeSignature.beats}/${timeSignature.beatType} time${measures[0]?.isPickup ? ' (with pickup)' : ''}.`,
          ]
        : [
            `Geführter Offline-Workflow abgeschlossen (${buckets.length} Akkolade(n), ${orderedSystems.length} Notenzeile(n)${parts ? `, ${parts.length} Instrumente/Stimmen` : ''}, ${barlines.length} Takt-/Wiederholungsstriche${analysis.hasAnyVoice2 ? ', zweistimmig' : ''}).`,
            `${noteheads.length} Notenköpfe, ${rests.length} Pausen und ${arcs.length} Bögen über ${measures.length} Takt(e) geprüft und verifiziert.`,
            `Endgültige Metadaten: ${primaryClef === 'bass' ? 'Bassschlüssel' : primaryClef === 'alto' ? 'Altschlüssel' : 'Violinschlüssel'} · ${keyFifths} Vorzeichen · ${timeSignature.beats}/${timeSignature.beatType}-Takt${measures[0]?.isPickup ? ' (mit Auftakt)' : ''}.`,
          ],
  };
}

export function isSystemPolyphonicNotes(
  sys: GuidedStaffSystem,
  sysNotes: GuidedNotehead[]
): boolean {
  if (getSystemVoiceCount(sys) === 1) {
    return false;
  }
  if (
    sysNotes.some(
      (n) =>
        n.stemDirection === 'both' ||
        n.voice === 2 ||
        n.voice === 'both' ||
        (n.voices && n.voices.some((v) => v !== 1))
    )
  ) {
    return true;
  }
  const avgGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  for (let i = 0; i < sysNotes.length; i++) {
    const a = sysNotes[i];
    if (a.stemDirection !== 'up' && a.stemDirection !== 'down') continue;
    for (let j = i + 1; j < sysNotes.length; j++) {
      const b = sysNotes[j];
      if (Math.abs(a.x - b.x) <= avgGap * 1.65) {
        if (
          (a.stemDirection === 'up' && b.stemDirection === 'down') ||
          (a.stemDirection === 'down' && b.stemDirection === 'up')
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function buildBeamForNoteGroup(
  sys: GuidedStaffSystem,
  rawGroup: GuidedNotehead[],
  stemSide: 'up' | 'down',
  beamLevel: 1 | 2 | 3 | 4,
  beamId?: string
): GuidedBeam | null {
  const group = rawGroup
    .filter((n) => n.systemId === sys.id && n.fill === 'filled')
    .sort((a, b) => a.x - b.x);
  if (group.length < 2) return null;

  const first = group[0];
  const last = group[group.length - 1];
  const g = getSystemGeometryAtX(sys, first.x).lineGap;
  if (last.x - first.x < g * 0.45) return null;

  const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
  const startX = Math.round(getNoteheadStemX(first, stemSide, g));
  const endX = Math.round(getNoteheadStemX(last, stemSide, lastG));
  const baseOffset = Math.round(g * (beamLevel >= 3 ? 3.5 + (beamLevel - 3) * 0.45 : beamLevel === 2 ? 3.2 : 3.0));

  let startY = stemSide === 'up' ? Math.round(first.y - baseOffset) : Math.round(first.y + baseOffset);
  let endY = stemSide === 'up' ? Math.round(last.y - baseOffset) : Math.round(last.y + baseOffset);
  const maxSlope = Math.round(g * 1.4);
  if (endY - startY > maxSlope) endY = startY + maxSlope;
  if (startY - endY > maxSlope) endY = startY - maxSlope;

  const spanX = Math.max(1, endX - startX);
  for (const nh of group) {
    const nhG = getSystemGeometryAtX(sys, nh.x).lineGap;
    const sx = getNoteheadStemX(nh, stemSide, nhG);
    const lineY = startY + ((endY - startY) * (sx - startX)) / spanX;
    if (stemSide === 'up') {
      const minTip = nh.y - nhG * 1.9;
      if (lineY > minTip) {
        const shift = Math.ceil(lineY - minTip);
        startY -= shift;
        endY -= shift;
      }
    } else {
      const minTip = nh.y + nhG * 1.9;
      if (lineY < minTip) {
        const shift = Math.ceil(minTip - lineY);
        startY += shift;
        endY += shift;
      }
    }
  }

  return {
    id: beamId ?? `beam-${sys.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    systemId: sys.id,
    noteIds: group.map((n) => n.id),
    stemSide,
    beamLevel,
    startX,
    startY,
    endX,
    endY,
  };
}

export function autoBeamFlaggedNotesByRules(params: {
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  beams: GuidedBeam[];
  rests?: GuidedRest[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  clefs?: GuidedClefItem[];
  keyFifths?: number;
  keyBoxes?: GuidedKeySignatureBox[];
  onlyForNoteIds?: Set<string>;
}): { noteheads: GuidedNotehead[]; beams: GuidedBeam[] } {
  const {
    systems,
    barlines,
    noteheads,
    beams,
    rests = [],
    timeSignature,
    timeSignatures,
    clefs = [],
    keyFifths = 0,
    keyBoxes,
    onlyForNoteIds,
  } = params;

  const fallbackTs: GuidedTimeSignature = timeSignature ?? {
    beats: 4,
    beatType: 4,
    x: 0,
    yTop: 0,
    yBottom: 0,
    detectedBy: 'rhythm-fallback',
  };
  const meterMap = resolveEffectiveTimeSignaturesBySystem(systems, fallbackTs, timeSignatures);

  let workingBeams = [...beams];
  let seq = 1;

  for (const sys of systems) {
    const sysMeter = meterMap.get(sys.id);
    const tsBeats = sysMeter?.beats ?? fallbackTs.beats;
    const tsBeatType = sysMeter?.beatType ?? fallbackTs.beatType;
    const groupBeats =
      !fallbackTs.cleared || (sysMeter && !sysMeter.source.cleared)
        ? tsBeatType === 8 && tsBeats >= 6 && tsBeats % 3 === 0
          ? 1.5
          : tsBeatType === 2
            ? 2
            : 1
        : 1;
    const avgGap = Math.max(
      6,
      (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8
    );
    const sysNotes = noteheads
      .filter((n) => n.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysRests = rests
      .filter((r) => r.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    const sysBars = barlines
      .filter((b) => b.systemId === sys.id)
      .sort((a, b) => a.x - b.x);
    if (sysNotes.length < 2) continue;

    const isPolySys = isSystemPolyphonicNotes(sys, sysNotes);

    // Build measure X intervals separated by barlines
    const segments: { startX: number; endX: number }[] = [];
    let cursorX = sys.leftX;
    for (const bar of sysBars) {
      if (bar.x - cursorX < avgGap * 2.2) {
        cursorX = bar.x;
        continue;
      }
      segments.push({ startX: cursorX, endX: bar.x });
      cursorX = bar.x;
    }
    segments.push({ startX: cursorX, endX: sys.rightX });

    const tracks: ('single' | 1 | 2)[] = isPolySys ? [1, 2] : ['single'];

    for (const seg of segments) {
      const segNotes = sysNotes.filter((n) => n.x >= seg.startX && n.x <= seg.endX);
      const segRests = sysRests.filter((r) => r.x >= seg.startX && r.x <= seg.endX);
      if (segNotes.length < 2) continue;

      for (const track of tracks) {
        const trackNotes =
          track === 'single'
            ? segNotes
            : segNotes.filter((n) => {
                const v = getNoteheadVoice(n);
                return v === track || v === 'both';
              });
        const trackRests =
          track === 'single'
            ? segRests
            : segRests.filter((r) => {
                const v = getRestVoice(r);
                return v === track || v === 'both';
              });
        if (trackNotes.length < 2) continue;

        type TimelineSlot =
          | { kind: 'rest'; x: number; durationBeats: number }
          | {
              kind: 'notes';
              x: number;
              notes: GuidedNotehead[];
              durationBeats: number;
              beamLevel: 0 | 1 | 2 | 3 | 4;
              existingBeam?: GuidedBeam;
            };

        const slots: TimelineSlot[] = [];
        let idx = 0;
        while (idx < trackNotes.length) {
          const first = trackNotes[idx];
          const chord = [first];
          while (
            idx + 1 < trackNotes.length &&
            belongsToChordGroup(trackNotes[idx + 1], chord, track, avgGap)
          ) {
            idx++;
            chord.push(trackNotes[idx]);
          }
          const primary = chord[0];
          const effDir: StemDirection =
            track === 'single'
              ? primary.stemDirection
              : primary.stemDirection === 'both'
                ? track === 1
                  ? 'up'
                  : 'down'
                : primary.stemDirection;
          const effBeam: 0 | 1 | 2 | 3 | 4 =
            primary.fill === 'filled' && effDir !== 'none'
              ? track === 2 && primary.stemDirection === 'both'
                ? (primary.downBeamLevel ?? primary.beamLevel)
                : primary.beamLevel
              : 0;
          const noteType = deriveNoteType(primary.fill, effDir, effBeam);
          const durationBeats = noteTypeToBeats(noteType, primary.dots);

          const existingBeam =
            effBeam >= 1
              ? workingBeams.find((bm) => {
                  if (bm.systemId !== sys.id) return false;
                  if (track === 1 && bm.stemSide !== 'up') return false;
                  if (track === 2 && bm.stemSide !== 'down') return false;
                  return chord.some((cn) => bm.noteIds.includes(cn.id));
                })
              : undefined;

          slots.push({
            kind: 'notes',
            x: primary.x,
            notes: chord,
            durationBeats,
            beamLevel: effBeam,
            existingBeam,
          });
          idx++;
        }

        for (const r of trackRests) {
          slots.push({
            kind: 'rest',
            x: r.x,
            durationBeats: r.durationBeats || noteTypeToBeats(r.restType, r.dots),
          });
        }

        slots.sort((a, b) => a.x - b.x);

        let beatPos = 0;
        type RunEntry = {
          notes: GuidedNotehead[];
          x: number;
          existingBeam?: GuidedBeam;
        };
        let run: RunEntry[] = [];
        let runLevel: 1 | 2 | 3 | 4 | null = null;
        let runBeatGroup = -1;

        const flushRun = () => {
          if (run.length >= 2 && runLevel !== null) {
            const allNotes = run.flatMap((e) => e.notes);
            const allIds = new Set(allNotes.map((n) => n.id));
            const touchesScope =
              !onlyForNoteIds || allNotes.some((n) => onlyForNoteIds.has(n.id));

            // Preserve any multi-beat existing beams unless every member of that beam is inside this beat run
            const existingIds = new Set<string>();
            for (const entry of run) {
              if (entry.existingBeam) existingIds.add(entry.existingBeam.id);
            }
            const canMergeExisting = Array.from(existingIds).every((bmId) => {
              const bm = workingBeams.find((item) => item.id === bmId);
              return bm ? bm.noteIds.every((id) => allIds.has(id)) : true;
            });

            if (touchesScope && canMergeExisting) {
              const targetSide: 'up' | 'down' =
                track === 1
                  ? 'up'
                  : track === 2
                    ? 'down'
                    : (() => {
                        const existingSide = run.find((e) => e.existingBeam)?.existingBeam?.stemSide;
                        if (existingSide) return existingSide;
                        const downVotes = allNotes.filter((n) => n.stemDirection === 'down').length;
                        const upVotes = allNotes.filter((n) => n.stemDirection === 'up').length;
                        if (downVotes > upVotes) return 'down';
                        if (upVotes > downVotes) return 'up';
                        const avgPos = allNotes.reduce((s, n) => s + n.staffPos, 0) / allNotes.length;
                        return avgPos >= 4 ? 'down' : 'up';
                      })();

              const needsNewBeam =
                existingIds.size !== 1 ||
                run.some((e) => !e.existingBeam);

              if (needsNewBeam) {
                workingBeams = workingBeams.filter((bm) => !existingIds.has(bm.id));
                workingBeams = detachNoteheadsFromBeams(
                  workingBeams,
                  allIds,
                  systems,
                  noteheads,
                  [targetSide]
                );
                const created = buildBeamForNoteGroup(
                  sys,
                  allNotes,
                  targetSide,
                  runLevel,
                  `beam-rule-${sys.id}-${Date.now()}-${seq++}`
                );
                if (created) {
                  workingBeams.push(created);
                }
              }
            }
          }
          run = [];
          runLevel = null;
          runBeatGroup = -1;
        };

        for (const slot of slots) {
          const beatGroup = Math.floor((beatPos + 1e-4) / groupBeats);
          if (slot.kind === 'rest' || slot.beamLevel === 0) {
            flushRun();
            beatPos += slot.durationBeats;
            continue;
          }

          const g = getSystemGeometryAtX(sys, slot.x).lineGap;
          const prevEntry = run[run.length - 1];
          const hugeVisualGap = prevEntry ? slot.x - prevEntry.x > g * 6.5 : false;
          const matchesRun =
            run.length > 0 &&
            runLevel === slot.beamLevel &&
            runBeatGroup === beatGroup &&
            !hugeVisualGap;

          if (!matchesRun) {
            flushRun();
            runLevel = slot.beamLevel;
            runBeatGroup = beatGroup;
          }
          run.push({
            notes: slot.notes,
            x: slot.x,
            existingBeam: slot.existingBeam,
          });
          beatPos += slot.durationBeats;
        }
        flushRun();
      }
    }
  }

  return reconcileBeamsAndNoteheads(noteheads, workingBeams, systems, clefs, keyFifths, keyBoxes);
}

/**
 * Finds the next notehead to the right in the same system for one-click arc creation.
 * In polyphonic systems, prefers the next note sharing a voice with the start note.
 */
export function findNextArcTargetNote(
  startNh: GuidedNotehead,
  systems: GuidedStaffSystem[],
  noteheads: GuidedNotehead[]
): GuidedNotehead | null {
  const sys = systems.find((s) => s.id === startNh.systemId);
  const sysNotes = noteheads.filter((n) => n.systemId === startNh.systemId);
  const candidates = sysNotes
    .filter((n) => n.id !== startNh.id && n.x > startNh.x + 2)
    .sort((a, b) => a.x - b.x || Math.abs(a.y - startNh.y) - Math.abs(b.y - startNh.y));
  if (candidates.length === 0) return null;

  const isPolySys = sys ? isSystemPolyphonicNotes(sys, sysNotes) : false;
  if (isPolySys) {
    const startVoices = getNoteheadVoices(startNh);
    const sameVoice = candidates.find((cand) => {
      const candVoices = getNoteheadVoices(cand);
      return candVoices.some((v) => startVoices.includes(v));
    });
    if (sameVoice) return sameVoice;
  }

  return candidates[0];
}
