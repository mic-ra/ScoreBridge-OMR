export type NoteType = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd' | '64th';

export type ClefType = 'treble' | 'bass' | 'alto';

export type BarlineKind = 'single' | 'double' | 'final' | 'repeat-start' | 'repeat-end';

export type VoiceNumber = 1 | 2 | 3 | 4;

export type VoiceAssignment = 1 | 2 | 'both';

export type StemDirection = 'up' | 'down' | 'none' | 'both';

export interface Pitch {
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  alter?: number; // -1 = flat, 0 = natural, 1 = sharp
  octave: number; // e.g., 4 for middle C4
}

export type LyricSyllabic = 'single' | 'begin' | 'middle' | 'end';

export interface OmrLyric {
  verse: number; // 1-based verse / Strophe number
  syllabic: LyricSyllabic;
  text: string;
  extend?: boolean;
}

export interface OmrNote {
  id: string;
  isRest: boolean;
  pitch?: Pitch;
  chordPitches?: Pitch[];
  type: NoteType;
  dots?: number;
  durationBeats: number; // in quarter-note beats (e.g., 1 = quarter, 0.5 = eighth, 2 = half, 4 = whole)
  voice?: VoiceNumber;
  staff?: number; // 1-based staff number inside a multi-staff part (e.g. Piano RH=1, LH=2)
  stemDirection?: 'up' | 'down' | 'none';
  tie?: 'start' | 'stop' | 'continue';
  slur?: 'start' | 'stop' | 'continue';
  dynamic?: string;
  lyrics?: OmrLyric[];
}

export type ChordNotationMode = 'auto' | 'de' | 'en';

export type ChordKind =
  | 'major'
  | 'minor'
  | 'dominant'
  | 'major-seventh'
  | 'minor-seventh'
  | 'diminished'
  | 'diminished-seventh'
  | 'half-diminished'
  | 'augmented'
  | 'augmented-seventh'
  | 'suspended-second'
  | 'suspended-fourth'
  | 'major-sixth'
  | 'minor-sixth'
  | 'dominant-ninth'
  | 'major-ninth'
  | 'minor-ninth'
  | 'power'
  | 'other';

export interface OmrHarmony {
  id: string;
  beatOffset: number; // quarter-note offset inside the measure (0-based)
  rootStep: Pitch['step'];
  rootAlter: number; // -2..2
  kind: ChordKind;
  kindText?: string; // display suffix (e.g. "m7", "maj7", "sus4", "dim")
  bassStep?: Pitch['step'];
  bassAlter?: number;
  rawText: string;
  displayText: string;
  parenthesized?: boolean;
  notationHint?: 'de' | 'en';
}

export interface OmrMeasure {
  number: number;
  notes: OmrNote[];
  harmonies?: OmrHarmony[];
  confidence: number; // 0..100
  noteHint?: string;
  isPickup?: boolean;
  implicit?: boolean;
  startBarline?: BarlineKind;
  endBarline?: BarlineKind;
  voice1Beats?: number;
  voice2Beats?: number;
  timeBeats?: number;
  timeBeatType?: number;
}

export interface InstrumentTranspose {
  diatonic: number;
  chromatic: number;
  octaveChange?: number;
}

export interface OmrScorePart {
  id: string;
  name: string;
  abbreviation?: string;
  transpose?: InstrumentTranspose;
  midiProgram?: number;
  staffCount: number;
  staffGroupType: StaffGroupType;
  clef: ClefType;
  staveClefs?: ClefType[];
  keyFifths: number;
  staveKeyFifths?: number[];
  measures: OmrMeasure[];
}

export interface OmrScoreResult {
  title: string;
  composer: string;
  tempoBpm: number;
  keyFifths: number; // -7..+7 (0 = C major, 1 = G major, -1 = F major)
  timeBeats: number;
  timeBeatType: number;
  clef: ClefType;
  measures: OmrMeasure[];
  parts?: OmrScorePart[];
  musicXml: string;
  diagnostics: string[];
  sourceFilename?: string;
}

export type GuidedStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type StaffGroupType = 'single' | 'bracket' | 'grand-staff';

export interface GuidedStaffSystem {
  id: string;
  leftX: number;
  rightX: number;
  leftTopY: number;
  leftBottomY: number;
  rightTopY: number;
  rightBottomY: number;
  lineThickness: number;
  accoladeIndex?: number;
  trackIndex?: number;
  partName?: string;
  partAbbreviation?: string;
  transpose?: InstrumentTranspose;
  midiProgram?: number;
  staffGroupType?: StaffGroupType;
  grandStaffGroupId?: string;
}

export interface GuidedBarline {
  id: string;
  systemId: string;
  x: number;
  kind: BarlineKind;
}

export interface GuidedNotehead {
  id: string;
  systemId: string;
  x: number;
  y: number;
  fill: 'filled' | 'hollow';
  staffPos: number; // 0 = bottom staff line, +1 per half-space up
  preliminaryPitch: Pitch;
  stemDirection: StemDirection;
  stemLength: number;
  beamLevel: 0 | 1 | 2 | 3 | 4;
  upStemSide?: 'right' | 'left';
  downStemSide?: 'left' | 'right';
  downStemLength?: number;
  downBeamLevel?: 0 | 1 | 2 | 3 | 4;
  dots: 0 | 1 | 2;
  noteType: NoteType;
  durationBeats: number;
  localAccidental: 'none' | 'sharp' | 'flat' | 'natural';
  finalPitch?: Pitch;
  voice?: VoiceAssignment;
  voices?: VoiceNumber[];
}

export interface GuidedBeam {
  id: string;
  systemId: string;
  noteIds: string[];
  stemSide: 'up' | 'down';
  beamLevel: 1 | 2 | 3 | 4;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export type ArcKind = 'tie' | 'slur';
export type ArcPlacement = 'above' | 'below';

export interface GuidedArc {
  id: string;
  systemId: string;
  kind: ArcKind;
  startNoteId: string;
  endNoteId: string;
  placement: ArcPlacement;
  archHeight: number;
  voice?: VoiceAssignment;
  voices?: VoiceNumber[];
}

export interface GuidedRest {
  id: string;
  systemId: string;
  x: number;
  y: number;
  restType: NoteType;
  dots: 0 | 1 | 2;
  durationBeats: number;
  voice?: VoiceAssignment;
  voices?: VoiceNumber[];
}

export interface GuidedClefItem {
  systemId: string;
  clef: ClefType;
  x: number;
  yTop: number;
  yBottom: number;
  width?: number;
}

export interface GuidedTimeSignature {
  systemId?: string;
  beats: number;
  beatType: number;
  x: number;
  yTop: number;
  yBottom: number;
  detectedBy: 'header-cv' | 'rhythm-fallback' | 'manual' | 'inherited';
  cleared?: boolean;
}

export interface GuidedKeySignatureBox {
  systemId: string;
  fifths?: number;
  x: number;
  endX: number;
  yTop: number;
  yBottom: number;
}

export interface ChordSearchBand {
  topY: number;
  bottomY: number;
}

export interface LyricRowBand {
  id: string;
  systemId: string;
  yTop: number;
  yBottom: number;
  verses: number[]; // e.g. [1] or [1, 2] for "1.+2."
  repeats?: number[]; // e.g. [1] for "1. Mal", [2] for "2. Mal"; empty = all passes
  label?: string;
}

export interface LyricSearchBand {
  topY: number;
  bottomY: number;
  rows?: LyricRowBand[];
}

export interface GuidedHarmonyItem {
  id: string;
  systemId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rawText: string;
  displayText: string;
  parenthesized?: boolean;
  rootStep: Pitch['step'];
  rootAlter: number;
  kind: ChordKind;
  kindText?: string;
  bassStep?: Pitch['step'];
  bassAlter?: number;
  anchorNoteId?: string;
  confidence?: number;
  source: 'ocr' | 'manual';
}

export interface GuidedLyricItem {
  id: string;
  systemId: string;
  rowId?: string;
  verse: number; // primary verse / row order (1 = top row)
  verses?: number[];
  repeats?: number[];
  rowLabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rawText: string;
  displayText: string;
  syllabic: LyricSyllabic;
  text: string;
  extend?: boolean;
  anchorNoteId?: string;
  confidence?: number;
  source: 'ocr' | 'manual';
}

export interface GuidedOmrSessionState {
  sessionId: string;
  filename: string;
  imageWidth: number;
  imageHeight: number;
  normalizedPngDataUrl: string;
  preprocessingInfo: string;
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  beams?: GuidedBeam[];
  rests: GuidedRest[];
  arcs?: GuidedArc[];
  clefs: GuidedClefItem[];
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  harmonies?: GuidedHarmonyItem[];
  chordNotationMode?: ChordNotationMode;
  harmonySearchBands?: Record<string, ChordSearchBand>;
  lyrics?: GuidedLyricItem[];
  lyricSearchBands?: Record<string, LyricSearchBand>;
  lyricOcrLanguage?: LyricOcrLanguage;
}

export type LyricOcrLanguage = 'deu+eng' | 'deu' | 'eng';

export type UiLanguage = 'en' | 'de';

export interface PluginConfig {
  targetMuseScore: '4.4+' | '4.0-4.3' | '3.6';
  engineMode: 'classical-cv-offline' | 'audiveris-cli';
  importBehavior: 'new-score' | 'current-score-append';
  autoQuantize: boolean;
  includeDynamics: boolean;
  bridgeEndpoint: string;
  dpiTarget: number;
  uiLanguage?: UiLanguage;
}

export type RequirementCategory =
  | 'OMR-Pipeline'
  | 'MuseScore-Plugin'
  | 'Import-Export'
  | 'Qualität & UX';

export type RequirementPriority = 'Muss' | 'Soll' | 'Kann';

export type RequirementStatus = 'Offen' | 'In Arbeit' | 'Implementiert' | 'Verifiziert';

export interface RequirementItem {
  id: string;
  code: string;
  title: string;
  category: RequirementCategory;
  priority: RequirementPriority;
  status: RequirementStatus;
  description: string;
  acceptanceCriteria: string;
  museScoreRef?: string;
  updatedAt: string;
}

export interface ChangelogEntry {
  id: string;
  timestamp: string;
  version: string;
  summary: string;
  author: string;
}

export interface PrdMilestone {
  id: string;
  title: string;
  target: string;
  status: 'Geplant' | 'Aktiv' | 'Abgeschlossen';
}

export interface ProjectState {
  prdVersion: string;
  lastUpdated: string;
  productName: string;
  vision: string;
  musescoreRepoUrl: string;
  architectureSummary: string;
  nonFunctionalReqs: string[];
  milestones: PrdMilestone[];
  requirements: RequirementItem[];
  changelog: ChangelogEntry[];
  pluginConfig: PluginConfig;
}
