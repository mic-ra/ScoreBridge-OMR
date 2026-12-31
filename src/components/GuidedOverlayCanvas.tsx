import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  MoveHorizontal,
  MoveVertical,
  Undo2,
  Redo2,
  Hand,
  MousePointer2,
  PanelRightOpen,
  Plus,
  Eraser,
  Trash2,
  ScanSearch,
} from 'lucide-react';
import type {
  ArcKind,
  ArcPlacement,
  BarlineKind,
  ChordSearchBand,
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedBeamSpan,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedLedgerLine,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedRest,
  GuidedStaffSystem,
  GuidedStepId,
  GuidedTimeSignature,
  LyricRowBand,
  LyricSearchBand,
  NoteType,
  StemDirection,
  VoiceNumber,
} from '../types/omr.ts';
import {
  formatLyricRowLabel,
  getLyricNoteSlotsForSystem,
  type LyricNoteSlot,
} from '../utils/lyricSyllableParser.ts';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';
import { getWorkbenchStrings } from '../utils/i18n.ts';
import {
  analyzeGuidedMeasures,
  deriveStemDirectionFromVoices,
  findAlignedAccoladeBarlines,
  findNextArcTargetNote,
  formatStaffTrackBadge,
  getNoteheadStemX,
  getNoteheadVoice,
  getNoteheadVoices,
  getRestVoice,
  getRestVoices,
  getSystemGeometryAtX,
  getSystemVoiceCount,
  isSystemPolyphonicNotes,
  normalizeAccoladeSystems,
  resolveSingleVoiceStemDirection,
  staffPosToY,
  yToStaffPos,
} from '../utils/guidedScoreBuilder.ts';

export type OverlayToolMode = 'select' | 'pan' | 'add' | 'erase' | 'zoom';
export type CanvasZoomMode = 'fit-page' | 'fit-width' | 'fit-height' | 'custom';
export type ControlInputMode =
  | 'note'
  | 'rest'
  | 'arc'
  | 'clef'
  | 'key'
  | 'time'
  | 'accidental'
  | 'harmony';

const getMinDisplayStemLen = (lineGap: number, flagLevel: number) =>
  lineGap *
  (flagLevel >= 4
    ? 4.8
    : flagLevel === 3
      ? 4.2
      : flagLevel === 2
        ? 3.7
        : flagLevel === 1
          ? 3.2
          : 2.8);

export interface LyricCellTarget {
  rowId: string;
  systemId: string;
  slotIndex: number;
  lyricId?: string | null;
}

export type LyricCellNav = 'stay' | 'next' | 'prev' | 'up' | 'down';

export interface EraseTarget {
  kind: 'system' | 'barline' | 'notehead' | 'beam' | 'rest' | 'arc' | 'timesig' | 'keybox' | 'lyric';
  id: string;
}

export interface SelectionModifierOpts {
  shiftKey?: boolean;
  ctrlKey?: boolean;
}

export interface FocusTarget {
  x: number;
  y: number;
  seq: number;
}

export interface StemInputPreset {
  noteType: NoteType;
  voices: VoiceNumber[];
  stemSide?: 'auto' | 'left' | 'right';
  dots?: 0 | 1 | 2;
}

export interface RestInputPreset {
  restType: NoteType;
  dots: 0 | 1 | 2;
  voices: VoiceNumber[];
}

interface GuidedOverlayCanvasProps {
  imageWidth: number;
  imageHeight: number;
  normalizedPngDataUrl: string;
  activeStep: GuidedStepId;
  savedOmrSteps?: GuidedStepId[];
  isLocked: boolean;
  toolMode: OverlayToolMode;
  onChangeToolMode: (mode: OverlayToolMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canDeleteSelected?: boolean;
  selectedDeleteCount?: number;
  deleteSelectedLabel?: string;
  onDeleteSelected?: () => void;
  onEraseElement?: (target: EraseTarget) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  focusTarget?: FocusTarget | null;
  voiceFilter?: 'all' | VoiceNumber;
  voiceDisplayMode?: 'filter' | 'highlight';
  barlineInputPreset?: BarlineKind;
  coupleAccoladeBarlines?: boolean;
  stemAddToolKind?: 'stem' | 'beam';
  stemInputPreset?: StemInputPreset;
  beamInputPreset?: { beamLevel: 1 | 2; stemSide: 'auto' | 'up' | 'down' };
  dotInputPreset?: 0 | 1 | 2;
  restInputPreset?: RestInputPreset;
  controlInputMode?: ControlInputMode;
  arcInputPreset?: { kind: 'auto' | ArcKind; placement: 'auto' | ArcPlacement };
  accidentalInputPreset?: 'none' | 'sharp' | 'flat' | 'natural';
  pendingBeamStartNoteId?: string | null;
  onApplyNoteheadInput?: (noteheadId: string) => void;
  onPickBeamNote?: (noteheadId: string) => void;
  onAddArcBetween?: (startNoteId: string, endNoteId?: string | null) => void;
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  ledgerLines?: GuidedLedgerLine[];
  showLedgerLines?: boolean;
  beamSpans?: GuidedBeamSpan[];
  showBeamSpans?: boolean;
  eraseTargetOverlay?: 'none' | 'ledger' | 'beam';
  onEraseLedgerLine?: (id: string) => void;
  onEraseBeamSpan?: (id: string) => void;
  beams?: GuidedBeam[];
  rests: GuidedRest[];
  arcs?: GuidedArc[];
  clefs: GuidedClefItem[];
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  selectedSystemIds: string[];
  selectedBarlineIds: string[];
  selectedNoteheadIds: string[];
  selectedBeamIds?: string[];
  selectedRestIds: string[];
  selectedArcIds?: string[];
  selectedClefSystemIds?: string[];
  selectedKeyBoxSystemIds?: string[];
  selectedTimeSignatureSystemIds?: string[];
  onSelectSystem: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectBarline: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectNotehead: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectBeam?: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectRest: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectArc?: (id: string | null, opts?: SelectionModifierOpts) => void;
  onSelectClef?: (systemId: string | null, opts?: SelectionModifierOpts) => void;
  onSelectKeyBox?: (systemId: string | null, opts?: SelectionModifierOpts) => void;
  onSelectTimeSignature?: (systemId: string | null, opts?: SelectionModifierOpts) => void;
  onSelectMarquee?: (
    selection: {
      systems?: string[];
      barlines?: string[];
      noteheads?: string[];
      beams?: string[];
      rests?: string[];
      arcs?: string[];
      clefs?: string[];
      keyBoxes?: string[];
      timeSignatures?: string[];
      lyricBands?: string[];
    },
    opts: { additive: boolean }
  ) => void;
  onChangeSystems: (next: GuidedStaffSystem[]) => void;
  onChangeBarlines: (next: GuidedBarline[]) => void;
  onChangeNoteheads: (next: GuidedNotehead[]) => void;
  onChangeBeams?: (next: GuidedBeam[]) => void;
  onChangeRests: (next: GuidedRest[]) => void;
  onChangeArcs?: (next: GuidedArc[]) => void;
  onChangeClefs?: (next: GuidedClefItem[]) => void;
  onChangeKeyBoxes?: (next: GuidedKeySignatureBox[]) => void;
  onChangeTimeSignatures?: (
    next: GuidedTimeSignature[],
    nextPrimary?: GuidedTimeSignature
  ) => void;
  onAddSystemAtRect: (leftX: number, rightX: number, topY: number, bottomY: number) => void;
  onAddBarlineAt: (systemId: string, x: number) => void;
  onAddNoteheadAt: (systemId: string, x: number, staffPos: number) => void;
  onAddRestAt: (systemId: string, x: number) => void;
  isHarmonyMode?: boolean;
  harmonies?: GuidedHarmonyItem[];
  selectedHarmonyId?: string | null;
  onSelectHarmony?: (id: string | null) => void;
  onChangeHarmonies?: (next: GuidedHarmonyItem[]) => void;
  onAddHarmonyAt?: (
    systemId: string,
    x: number,
    y: number,
    anchorNoteId?: string
  ) => void;
  harmonyDraftText?: string;
  editingHarmonyId?: string | null;
  harmonyEditError?: string | null;
  onStartEditHarmony?: (id: string) => void;
  onCommitEditHarmony?: (id: string, rawText: string) => boolean;
  onCancelEditHarmony?: () => void;
  showHarmonySearchBands?: boolean;
  harmonySearchBands?: Record<string, ChordSearchBand>;
  onChangeHarmonySearchBands?: (next: Record<string, ChordSearchBand>) => void;
  onAddHarmonyBandForSystem?: (systemId: string) => void;
  onDeleteHarmonyBand?: (systemId: string) => void;
  onAddKeyBoxForSystem?: (systemId: string) => void;
  onAddTimeSignatureForSystem?: (systemId: string, x: number) => void;
  timeSignatureInputPreset?: { beats: number; beatType: number };
  isLyricsMode?: boolean;
  lyrics?: GuidedLyricItem[];
  selectedLyricId?: string | null;
  onSelectLyric?: (id: string | null) => void;
  onChangeLyrics?: (next: GuidedLyricItem[]) => void;
  lyricEditError?: string | null;
  showLyricSearchBands?: boolean;
  lyricSearchBands?: Record<string, LyricSearchBand>;
  onChangeLyricSearchBands?: (next: Record<string, LyricSearchBand>) => void;
  selectedLyricRowIds?: string[];
  onSelectLyricRow?: (rowId: string | null, opts?: SelectionModifierOpts) => void;
  selectedLyricBandIds?: string[];
  onSelectLyricBand?: (systemId: string | null, opts?: SelectionModifierOpts) => void;
  onResizeLyricBandEnd?: (affectedSystemIds: string[]) => void;
  onAddLyricBandForSystem?: (systemId: string) => void;
  onDeleteLyricBand?: (systemId: string) => void;
  editingLyricCell?: LyricCellTarget | null;
  onStartEditLyricCell?: (cell: LyricCellTarget) => void;
  onCommitEditLyricCell?: (
    cell: LyricCellTarget,
    rawText: string,
    nav?: LyricCellNav
  ) => boolean;
  onCancelEditLyricCell?: () => void;
  fitCommand?: { mode: CanvasZoomMode; seq: number } | null;
  isFullscreenPanelOpen?: boolean;
  onToggleFullscreenPanel?: () => void;
}

type DragTarget =
  | {
      kind: 'sys-left';
      systemId: string;
      startX: number;
      startY: number;
      origById: Record<string, GuidedStaffSystem>;
      didMove: boolean;
    }
  | {
      kind: 'group-left';
      startX: number;
      origById: Record<string, GuidedStaffSystem>;
      didMove: boolean;
    }
  | {
      kind: 'sys-right';
      systemId: string;
      startX: number;
      startY: number;
      origById: Record<string, GuidedStaffSystem>;
      didMove: boolean;
    }
  | {
      kind: 'sys-move';
      systemId: string;
      startX: number;
      startY: number;
      origById: Record<string, GuidedStaffSystem>;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | { kind: 'sys-left-top'; systemId: string; startY: number; orig: GuidedStaffSystem; didMove: boolean }
  | { kind: 'sys-left-bot'; systemId: string; startY: number; orig: GuidedStaffSystem; didMove: boolean }
  | { kind: 'sys-right-top'; systemId: string; startY: number; orig: GuidedStaffSystem; didMove: boolean }
  | { kind: 'sys-right-bot'; systemId: string; startY: number; orig: GuidedStaffSystem; didMove: boolean }
  | {
      kind: 'barline';
      barlineId: string;
      systemId: string;
      offsetX: number;
      origX: number;
      origById: Record<string, { systemId: string; x: number }>;
      currentDx?: number;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | {
      kind: 'notehead';
      noteheadId: string;
      systemId: string;
      offsetX: number;
      offsetY: number;
      origX: number;
      origStaffPos: number;
      origById: Record<string, { systemId: string; x: number; staffPos: number }>;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | { kind: 'stem-tip'; noteheadId: string; systemId: string; handleSide?: 'up' | 'down'; didMove: boolean }
  | { kind: 'beam-end'; beamId: string; end: 'start' | 'end'; systemId: string; didMove: boolean }
  | {
      kind: 'arc-apex';
      arcId: string;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      didMove: boolean;
    }
  | {
      kind: 'rest';
      restId: string;
      systemId: string;
      offsetX: number;
      origX: number;
      origById: Record<string, { systemId: string; x: number; yOffset: number }>;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | {
      kind: 'clef';
      systemId: string;
      offsetX: number;
      origX: number;
      origById: Record<string, { systemId: string; x: number; padTop: number; padBottom: number }>;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | {
      kind: 'keybox';
      systemId: string;
      offsetX: number;
      origX: number;
      origById: Record<
        string,
        { systemId: string; x: number; width: number; padTop: number; padBottom: number }
      >;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | {
      kind: 'keybox-edge';
      systemId: string;
      edge: 'left' | 'right';
      origX: number;
      origEndX: number;
      didMove: boolean;
    }
  | {
      kind: 'timesig';
      systemId: string;
      offsetX: number;
      origX: number;
      origById: Record<string, { systemId: string; x: number; padTop: number; padBottom: number }>;
      didMove: boolean;
      collapseOnNoMove?: boolean;
    }
  | {
      kind: 'timesig-edge';
      systemId: string;
      edge: 'left' | 'right';
      origLeft: number;
      origRight: number;
      didMove: boolean;
    }
  | { kind: 'draw-system'; startX: number; startY: number; currX: number; currY: number }
  | {
      kind: 'draw-arc';
      startNoteId: string;
      currX: number;
      currY: number;
      hoverEndNoteId: string | null;
      didMove: boolean;
    }
  | {
      kind: 'harmony';
      harmonyId: string;
      systemId: string;
      offsetX: number;
      offsetY: number;
      origX: number;
      origY: number;
      origWidth: number;
      didMove: boolean;
    }
  | {
      kind: 'harmony-band';
      systemId: string;
      mode: 'move' | 'top' | 'bottom';
      startY: number;
      origTopY: number;
      origBottomY: number;
      didMove: boolean;
    }
  | {
      kind: 'lyric';
      lyricId: string;
      systemId: string;
      offsetX: number;
      offsetY: number;
      origX: number;
      origY: number;
      origWidth: number;
      didMove: boolean;
    }
  | {
      kind: 'lyric-band';
      systemId: string;
      mode: 'move' | 'top' | 'bottom';
      startY: number;
      origById: Record<string, LyricSearchBand>;
      didMove: boolean;
    }
  | {
      kind: 'lyric-row';
      systemId: string;
      rowId: string;
      dragRowIds: string[];
      startY: number;
      origRows: LyricRowBand[];
      collapseOnNoMove?: boolean;
      didMove: boolean;
    }
  | {
      kind: 'marquee';
      startX: number;
      startY: number;
      startClientX: number;
      startClientY: number;
      currX: number;
      currY: number;
      ctrlKey: boolean;
      didMove: boolean;
      pointerId: number;
    }
  | {
      kind: 'zoom-box';
      startX: number;
      startY: number;
      startClientX: number;
      startClientY: number;
      currX: number;
      currY: number;
      didMove: boolean;
      pointerId: number;
    };

interface MarqueeRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const rectsIntersect = (a: MarqueeRect, b: MarqueeRect): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

const segmentIntersectsRect = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: MarqueeRect
): boolean => {
  const segMinX = Math.min(x1, x2);
  const segMaxX = Math.max(x1, x2);
  const segMinY = Math.min(y1, y2);
  const segMaxY = Math.max(y1, y2);
  if (segMaxX < r.minX || segMinX > r.maxX || segMaxY < r.minY || segMinY > r.maxY) {
    return false;
  }
  const inside = (x: number, y: number) =>
    x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY;
  if (inside(x1, y1) || inside(x2, y2)) return true;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const checkX = (rx: number) => {
    if (Math.abs(dx) < 1e-6) return false;
    const t = (rx - x1) / dx;
    if (t < 0 || t > 1) return false;
    const y = y1 + dy * t;
    return y >= r.minY && y <= r.maxY;
  };
  const checkY = (ry: number) => {
    if (Math.abs(dy) < 1e-6) return false;
    const t = (ry - y1) / dy;
    if (t < 0 || t > 1) return false;
    const x = x1 + dx * t;
    return x >= r.minX && x <= r.maxX;
  };
  return checkX(r.minX) || checkX(r.maxX) || checkY(r.minY) || checkY(r.maxY);
};

const distToSegment = (
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

const CLEF_LABELS: Record<string, string> = {
  treble: '𝄞 Violin',
  bass: '𝄢 Bass',
  alto: '𝄡 Alt',
};

const REST_SHORT_LABELS: Record<NoteType, string> = {
  whole: '1/1',
  half: '1/2',
  quarter: '1/4',
  eighth: '1/8',
  '16th': '1/16',
  '32nd': '1/32',
  '64th': '1/64',
};

export const GuidedOverlayCanvas: React.FC<GuidedOverlayCanvasProps> = ({
  imageWidth,
  imageHeight,
  normalizedPngDataUrl,
  activeStep,
  savedOmrSteps = [],
  isLocked,
  toolMode,
  onChangeToolMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  canDeleteSelected = false,
  selectedDeleteCount = 0,
  deleteSelectedLabel,
  onDeleteSelected,
  onEraseElement,
  onInteractionStart,
  onInteractionEnd,
  focusTarget,
  voiceFilter = 'all',
  voiceDisplayMode = 'filter',
  barlineInputPreset = 'single',
  coupleAccoladeBarlines = true,
  stemAddToolKind = 'stem',
  stemInputPreset = { noteType: 'quarter', voices: [1] },
  beamInputPreset = { beamLevel: 1, stemSide: 'auto' },
  dotInputPreset = 1,
  restInputPreset = { restType: 'quarter', dots: 0, voices: [1] },
  controlInputMode = 'note',
  arcInputPreset = { kind: 'auto', placement: 'auto' },
  accidentalInputPreset = 'sharp',
  pendingBeamStartNoteId = null,
  onApplyNoteheadInput,
  onPickBeamNote,
  onAddArcBetween,
  systems,
  barlines,
  noteheads,
  ledgerLines = [],
  showLedgerLines = false,
  beamSpans = [],
  showBeamSpans = false,
  eraseTargetOverlay = 'none',
  onEraseLedgerLine,
  onEraseBeamSpan,
  beams = [],
  rests,
  arcs = [],
  clefs,
  keyFifths,
  keyBoxes,
  timeSignature,
  timeSignatures,
  selectedSystemIds,
  selectedBarlineIds,
  selectedNoteheadIds,
  selectedBeamIds = [],
  selectedRestIds,
  selectedArcIds = [],
  selectedClefSystemIds = [],
  selectedKeyBoxSystemIds = [],
  selectedTimeSignatureSystemIds = [],
  onSelectSystem,
  onSelectBarline,
  onSelectNotehead,
  onSelectBeam,
  onSelectRest,
  onSelectArc,
  onSelectClef,
  onSelectKeyBox,
  onSelectTimeSignature,
  onSelectMarquee,
  onChangeSystems,
  onChangeBarlines,
  onChangeNoteheads,
  onChangeBeams,
  onChangeRests,
  onChangeArcs,
  onChangeClefs,
  onChangeKeyBoxes,
  onChangeTimeSignatures,
  onAddSystemAtRect,
  onAddBarlineAt,
  onAddNoteheadAt,
  onAddRestAt,
  isHarmonyMode = false,
  harmonies = [],
  selectedHarmonyId = null,
  onSelectHarmony,
  onChangeHarmonies,
  onAddHarmonyAt,
  harmonyDraftText = 'C',
  editingHarmonyId = null,
  harmonyEditError = null,
  onStartEditHarmony,
  onCommitEditHarmony,
  onCancelEditHarmony,
  showHarmonySearchBands = false,
  harmonySearchBands = {},
  onChangeHarmonySearchBands,
  onAddHarmonyBandForSystem,
  onDeleteHarmonyBand,
  onAddKeyBoxForSystem,
  onAddTimeSignatureForSystem,
  timeSignatureInputPreset = { beats: 4, beatType: 4 },
  isLyricsMode = false,
  lyrics = [],
  selectedLyricId = null,
  onSelectLyric,
  onChangeLyrics,
  lyricEditError = null,
  showLyricSearchBands = false,
  lyricSearchBands = {},
  onChangeLyricSearchBands,
  selectedLyricRowIds = [],
  onSelectLyricRow,
  selectedLyricBandIds = [],
  onSelectLyricBand,
  onResizeLyricBandEnd,
  onAddLyricBandForSystem,
  onDeleteLyricBand,
  editingLyricCell = null,
  onStartEditLyricCell,
  onCommitEditLyricCell,
  onCancelEditLyricCell,
  fitCommand = null,
  isFullscreenPanelOpen = true,
  onToggleFullscreenPanel,
}) => {
  const uiLanguage = useUiLanguage();
  const wt = getWorkbenchStrings(uiLanguage);
  const isControlMode = activeStep === 12 && !isLyricsMode;
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 780,
    height: 600,
  });
  const [zoomMode, setZoomMode] = useState<CanvasZoomMode>('fit-width');
  const [customZoom, setCustomZoom] = useState(1);
  const [overlayOpacity, setOverlayOpacity] = useState(0.92);
  const [drag, setDrag] = useState<DragTarget | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; y: number } | null>(null);
  const [hoveredNoteheadId, setHoveredNoteheadId] = useState<string | null>(null);
  const [isShiftPressed, setIsShiftPressed] = useState(false);
  const suppressNextClickRef = useRef(false);
  const [panDrag, setPanDrag] = useState<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);

  const [inlineHarmonyText, setInlineHarmonyText] = useState('');
  const inlineHarmonyInputRef = useRef<HTMLInputElement>(null);
  const inlineHarmonyCommittedRef = useRef(false);
  const pendingSelectHarmonyRef = useRef(false);
  const harmonySelectTimerRef = useRef<number | null>(null);
  const lastHarmonyClickRef = useRef<{ id: string; time: number; x: number; y: number } | null>(null);

  const cancelPendingHarmonySelect = () => {
    pendingSelectHarmonyRef.current = false;
    if (harmonySelectTimerRef.current !== null) {
      window.clearTimeout(harmonySelectTimerRef.current);
      harmonySelectTimerRef.current = null;
    }
  };

  useEffect(() => {
    cancelPendingHarmonySelect();
    if (!editingHarmonyId) {
      setInlineHarmonyText('');
      inlineHarmonyCommittedRef.current = false;
      return;
    }
    const found = harmonies.find((item) => item.id === editingHarmonyId);
    setInlineHarmonyText(found?.rawText ?? '');
    inlineHarmonyCommittedRef.current = false;
    pendingSelectHarmonyRef.current = true;
    // Only reset when the target harmony being edited changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingHarmonyId]);

  useEffect(() => {
    if (!editingHarmonyId || !pendingSelectHarmonyRef.current) return;
    const found = harmonies.find((item) => item.id === editingHarmonyId);
    const targetText = found?.rawText ?? '';
    if (inlineHarmonyText !== targetText) return;

    const selectAll = () => {
      const el = inlineHarmonyInputRef.current;
      if (!el || !pendingSelectHarmonyRef.current) return;
      if (el.value !== targetText) return;
      el.focus();
      el.setSelectionRange(0, el.value.length);
    };

    const rafId = window.requestAnimationFrame(selectAll);
    // Re-apply once after trailing pointerup/mouseup/click from add or double-click settles.
    harmonySelectTimerRef.current = window.setTimeout(() => {
      selectAll();
      pendingSelectHarmonyRef.current = false;
      harmonySelectTimerRef.current = null;
    }, 30);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (harmonySelectTimerRef.current !== null) {
        window.clearTimeout(harmonySelectTimerRef.current);
        harmonySelectTimerRef.current = null;
      }
    };
    // Only run auto-select when the active harmony or its synced text updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingHarmonyId, inlineHarmonyText]);

  const [inlineLyricText, setInlineLyricText] = useState('');
  const [hoveredLyricCellKey, setHoveredLyricCellKey] = useState<string | null>(null);
  const [hoveredLyricBandId, setHoveredLyricBandId] = useState<string | null>(null);
  const [hoveredHarmonyBandId, setHoveredHarmonyBandId] = useState<string | null>(null);
  const inlineLyricInputRef = useRef<HTMLInputElement>(null);
  const inlineLyricCommittedRef = useRef(false);
  const activeEditCellKey = editingLyricCell
    ? `${editingLyricCell.systemId}::${editingLyricCell.rowId}::${editingLyricCell.slotIndex}`
    : null;

  useEffect(() => {
    if (!editingLyricCell) {
      setInlineLyricText('');
      inlineLyricCommittedRef.current = false;
      return;
    }
    const found = editingLyricCell.lyricId
      ? lyrics.find((item) => item.id === editingLyricCell.lyricId)
      : undefined;
    setInlineLyricText(found?.rawText ?? '');
    inlineLyricCommittedRef.current = false;
    const rafId = window.requestAnimationFrame(() => {
      const el = inlineLyricInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
    // Only reset/focus/select when the target lyric cell changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEditCellKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setIsShiftPressed(false);
    };
    const onBlur = () => setIsShiftPressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const isEditingHarmonyBands = isHarmonyMode && showHarmonySearchBands;
  const isEditingLyricBands = isLyricsMode && showLyricSearchBands;

  const isMarqueeStep =
    activeStep === 1 ||
    activeStep === 2 ||
    activeStep === 3 ||
    activeStep === 4 ||
    activeStep === 5 ||
    activeStep === 6 ||
    activeStep === 7 ||
    activeStep === 8 ||
    activeStep === 9 ||
    activeStep === 10 ||
    (activeStep === 11 && !isHarmonyMode) ||
    isControlMode ||
    isEditingLyricBands;

  const savedOmrSet = React.useMemo(() => new Set<GuidedStepId>(savedOmrSteps), [savedOmrSteps]);

  const resolvedTimeSignatureEntries = React.useMemo(() => {
    const raw =
      timeSignatures && timeSignatures.length > 0
        ? timeSignatures
        : systems[0]
          ? [{ ...timeSignature, systemId: timeSignature.systemId ?? systems[0].id }]
          : [timeSignature];
    return raw.map((ts, idx) => ({
      sysId: ts.systemId ?? systems[idx]?.id ?? systems[0]?.id ?? 'sys-1',
      ts,
    }));
  }, [timeSignatures, timeSignature, systems]);

  const visibleTimeSignatureEntries = React.useMemo(
    () =>
      resolvedTimeSignatureEntries.filter(
        ({ ts }) => !ts.cleared && ts.detectedBy !== 'inherited'
      ),
    [resolvedTimeSignatureEntries]
  );

  // Beaming UI/rendering is intentionally removed in favor of flags (MuseScore auto-beams on import).
  const beamedUpByNoteId = React.useMemo(() => new Map<string, GuidedBeam>(), []);
  const beamedDownByNoteId = React.useMemo(() => new Map<string, GuidedBeam>(), []);
  const beamedUpNoteIds = React.useMemo(() => new Set<string>(), []);
  const beamedDownNoteIds = React.useMemo(() => new Set<string>(), []);

  const getArcEndpointAnchor = (
    nh: GuidedNotehead,
    placement: ArcPlacement,
    kind: ArcKind,
    edge: 'start' | 'end'
  ): { x: number; y: number } => {
    const sys = systems.find((s) => s.id === nh.systemId);
    const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
    const rx = Math.max(4.5, g * 0.54);
    const dir = placement === 'above' ? -1 : 1;
    const upBeamRef = beamedUpByNoteId.get(nh.id);
    const downBeamRef = beamedDownByNoteId.get(nh.id);

    if (placement === 'above') {
      const hasUp =
        Boolean(upBeamRef) || nh.stemDirection === 'up' || nh.stemDirection === 'both';
      if (upBeamRef) {
        const sx = nh.x + rx * 0.9;
        const sp = upBeamRef.endX - upBeamRef.startX;
        const t = Math.abs(sp) > 1 ? (sx - upBeamRef.startX) / sp : 0;
        const beamY = upBeamRef.startY + (upBeamRef.endY - upBeamRef.startY) * t;
        return {
          x: sx + (edge === 'start' ? 1 : -1),
          y: Math.min(nh.y - g * 0.65, beamY - g * 0.42),
        };
      }
      if (hasUp && kind === 'slur') {
        const sx = nh.x + rx * 0.9;
        return {
          x: sx + (edge === 'start' ? 1 : -1),
          y: Math.min(nh.y - g * 0.65, nh.y - nh.stemLength - g * 0.28),
        };
      }
      if (hasUp && kind === 'tie' && edge === 'start') {
        return {
          x: nh.x + rx + 2,
          y: nh.y - g * 0.65,
        };
      }
    } else {
      const hasDown =
        Boolean(downBeamRef) || nh.stemDirection === 'down' || nh.stemDirection === 'both';
      if (downBeamRef) {
        const sx = nh.x - rx * 0.9;
        const sp = downBeamRef.endX - downBeamRef.startX;
        const t = Math.abs(sp) > 1 ? (sx - downBeamRef.startX) / sp : 0;
        const beamY = downBeamRef.startY + (downBeamRef.endY - downBeamRef.startY) * t;
        return {
          x: sx + (edge === 'start' ? 1 : -1),
          y: Math.max(nh.y + g * 0.65, beamY + g * 0.42),
        };
      }
      if (hasDown && kind === 'slur') {
        const sx = nh.x - rx * 0.9;
        const dLen =
          nh.stemDirection === 'both' ? (nh.downStemLength ?? nh.stemLength) : nh.stemLength;
        return {
          x: sx + (edge === 'start' ? 1 : -1),
          y: Math.max(nh.y + g * 0.65, nh.y + dLen + g * 0.28),
        };
      }
      if (hasDown && kind === 'tie' && edge === 'end') {
        return {
          x: nh.x - rx - 2,
          y: nh.y + g * 0.65,
        };
      }
    }

    return {
      x: nh.x + (edge === 'start' ? 2 : -2),
      y: nh.y + dir * g * 0.65,
    };
  };

  const isLayerVisible = (layerStep: GuidedStepId) =>
    activeStep >= layerStep || savedOmrSet.has(layerStep);

  // 5-Color Convention:
  // - Selected: Red (#dc2626)
  // - Current step: Green (#16a34a)
  // - Previous steps (< activeStep): Blue (#2563eb)
  // - Subsequent already-edited steps (> activeStep): High-contrast Yellow on white (#ca8a04)
  // - Active input / Mouseover preview: Violet (#7c3aed)
  const getLayerPalette = (layerStep: GuidedStepId, isSelected = false) => {
    if (isSelected) {
      return {
        stroke: '#dc2626',
        softFill: 'rgba(220, 38, 38, 0.14)',
        filledHead: 'rgba(220, 38, 38, 0.92)',
        badgeBg: '#fef2f2',
        badgeText: '#b91c1c',
        solidBadge: '#dc2626',
        opacity: 0.98,
        strokeBoost: 0.4,
      };
    }
    if (isHarmonyMode || isLyricsMode) {
      // In Step 13 (Akkorde) & Step 15 (Liedtext), all earlier OMR layers count as previous steps (Blue)
      return {
        stroke: '#2563eb',
        softFill: 'rgba(37, 99, 235, 0.10)',
        filledHead: 'rgba(37, 99, 235, 0.88)',
        badgeBg: '#eff6ff',
        badgeText: '#1d4ed8',
        solidBadge: '#1d4ed8',
        opacity: 0.68,
        strokeBoost: 0,
      };
    }
    if (layerStep === activeStep) {
      return {
        stroke: '#16a34a',
        softFill: 'rgba(22, 163, 74, 0.12)',
        filledHead: 'rgba(22, 163, 74, 0.90)',
        badgeBg: '#f0fdf4',
        badgeText: '#15803d',
        solidBadge: '#15803d',
        opacity: 0.96,
        strokeBoost: 0,
      };
    }
    if (layerStep < activeStep) {
      return {
        stroke: '#2563eb',
        softFill: 'rgba(37, 99, 235, 0.10)',
        filledHead: 'rgba(37, 99, 235, 0.88)',
        badgeBg: '#eff6ff',
        badgeText: '#1d4ed8',
        solidBadge: '#1d4ed8',
        opacity: 0.68,
        strokeBoost: 0,
      };
    }
    return {
      stroke: '#ca8a04',
      softFill: 'rgba(234, 179, 8, 0.20)',
      filledHead: 'rgba(202, 138, 4, 0.92)',
      badgeBg: '#fef9c3',
      badgeText: '#854d0e',
      solidBadge: '#a16207',
      opacity: 0.88,
      strokeBoost: 0.35,
    };
  };
  const isVoiceHighlightMode =
    isControlMode && voiceFilter !== 'all' && voiceDisplayMode === 'highlight';
  const isVoiceFilterMode =
    isControlMode && voiceFilter !== 'all' && voiceDisplayMode === 'filter';
  const highlightGreenPalette = {
    stroke: '#16a34a',
    softFill: 'rgba(22, 163, 74, 0.12)',
    filledHead: 'rgba(22, 163, 74, 0.92)',
    badgeBg: '#f0fdf4',
    badgeText: '#15803d',
    solidBadge: '#15803d',
    opacity: 0.98,
    strokeBoost: 0.25,
  };

  useEffect(() => {
    if (toolMode !== 'add' || isLocked) {
      setHoverPt(null);
      setHoveredNoteheadId(null);
    }
  }, [toolMode, isLocked]);

  useEffect(() => {
    setHoveredNoteheadId(null);
  }, [activeStep]);

  useEffect(() => {
    if (!fitCommand) return;
    setZoomMode(fitCommand.mode);
  }, [fitCommand]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const availW = Math.max(240, el.clientWidth - 24);
      const availH = Math.max(240, el.clientHeight - 24);
      setViewportSize((prev) =>
        prev.width === availW && prev.height === availH ? prev : { width: availW, height: availH }
      );
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const safeImgW = Math.max(1, imageWidth);
  const safeImgH = Math.max(1, imageHeight);
  const fitWidthScale = viewportSize.width / safeImgW;
  const fitHeightScale = viewportSize.height / safeImgH;
  const fitPageScale = Math.min(fitWidthScale, fitHeightScale);

  const effectiveZoom =
    zoomMode === 'fit-page'
      ? fitPageScale
      : zoomMode === 'fit-width'
        ? fitWidthScale
        : zoomMode === 'fit-height'
          ? fitHeightScale
          : customZoom;

  const clampedZoom = Math.max(0.15, Math.min(4.0, effectiveZoom));
  const displayWidth = Math.max(80, Math.round(safeImgW * clampedZoom));
  const displayHeight = Math.max(80, Math.round(safeImgH * clampedZoom));

  const clampedZoomRef = useRef(clampedZoom);
  clampedZoomRef.current = clampedZoom;

  const prevToolModeRef = useRef<OverlayToolMode>('select');
  useEffect(() => {
    if (toolMode !== 'zoom') {
      prevToolModeRef.current = toolMode;
    }
  }, [toolMode]);

  const pendingZoomCenterRef = useRef<{ x: number; y: number } | null>(null);
  const pendingZoomAnchorRef = useRef<{
    imgX: number;
    imgY: number;
    vpOffsetX: number;
    vpOffsetY: number;
  } | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  const activeTouchPointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchSessionRef = useRef<{
    source: 'pointer' | 'touch';
    initialDistance: number;
    initialZoom: number;
    prevMidX: number;
    prevMidY: number;
  } | null>(null);

  useLayoutEffect(() => {
    pendingZoomRef.current = null;
    const vp = viewportRef.current;
    const box = canvasBoxRef.current;
    if (!vp || !box) return;
    const anchor = pendingZoomAnchorRef.current;
    if (anchor) {
      pendingZoomAnchorRef.current = null;
      const px = box.offsetLeft + anchor.imgX * clampedZoom;
      const py = box.offsetTop + anchor.imgY * clampedZoom;
      vp.scrollLeft = Math.max(0, px - anchor.vpOffsetX);
      vp.scrollTop = Math.max(0, py - anchor.vpOffsetY);
      return;
    }
    const target = pendingZoomCenterRef.current;
    if (!target) return;
    pendingZoomCenterRef.current = null;
    const px = box.offsetLeft + target.x * clampedZoom;
    const py = box.offsetTop + target.y * clampedZoom;
    vp.scrollTo({
      left: Math.max(0, px - vp.clientWidth / 2),
      top: Math.max(0, py - vp.clientHeight / 2),
      behavior: 'auto',
    });
  }, [displayWidth, displayHeight, clampedZoom]);

  useEffect(() => {
    if (zoomMode !== 'custom') {
      pendingZoomRef.current = null;
    }
  }, [zoomMode]);

  useEffect(() => {
    if (!focusTarget) return;
    const vp = viewportRef.current;
    const box = canvasBoxRef.current;
    if (!vp || !box) return;
    const zoom = clampedZoomRef.current;
    const px = box.offsetLeft + focusTarget.x * zoom;
    const py = box.offsetTop + focusTarget.y * zoom;
    const marginX = Math.min(48, vp.clientWidth * 0.15);
    const marginY = Math.min(48, vp.clientHeight * 0.15);
    const visibleX = px >= vp.scrollLeft + marginX && px <= vp.scrollLeft + vp.clientWidth - marginX;
    const visibleY = py >= vp.scrollTop + marginY && py <= vp.scrollTop + vp.clientHeight - marginY;
    if (!visibleX || !visibleY) {
      vp.scrollTo({
        left: Math.max(0, px - vp.clientWidth / 2),
        top: Math.max(0, py - vp.clientHeight / 2),
        behavior: 'smooth',
      });
    }
  }, [focusTarget]);

  const adjustZoomBy = (factor: number, baseScale?: number) => {
    const current = baseScale ?? pendingZoomRef.current ?? clampedZoomRef.current;
    const nextRaw = Math.max(0.15, Math.min(4.0, current * factor));
    pendingZoomRef.current = nextRaw;
    const next = Number(nextRaw.toFixed(3));
    setZoomMode('custom');
    setCustomZoom(next);
  };

  const releaseAllTouchCaptures = () => {
    for (const pid of activeTouchPointersRef.current.keys()) {
      try {
        if (svgRef.current?.hasPointerCapture(pid)) {
          svgRef.current.releasePointerCapture(pid);
        }
      } catch {
        // Pointer capture may already have been released by WebView2.
      }
      try {
        if (viewportRef.current?.hasPointerCapture(pid)) {
          viewportRef.current.releasePointerCapture(pid);
        }
      } catch {
        // Pointer capture may already have been released by WebView2.
      }
    }
  };

  const beginPinchSession = (
    p0: { clientX: number; clientY: number },
    p1: { clientX: number; clientY: number },
    source: 'pointer' | 'touch'
  ) => {
    const dist = Math.hypot(p1.clientX - p0.clientX, p1.clientY - p0.clientY);
    const midX = (p0.clientX + p1.clientX) / 2;
    const midY = (p0.clientY + p1.clientY) / 2;
    pinchSessionRef.current = {
      source,
      initialDistance: Math.max(8, dist),
      initialZoom: pendingZoomRef.current ?? clampedZoomRef.current,
      prevMidX: midX,
      prevMidY: midY,
    };
    suppressNextClickRef.current = true;
    releaseAllTouchCaptures();
    setDrag(null);
    setPanDrag(null);
  };

  const updatePinchSession = (
    p0: { clientX: number; clientY: number },
    p1: { clientX: number; clientY: number },
    source: 'pointer' | 'touch'
  ) => {
    const sessionPinch = pinchSessionRef.current;
    if (!sessionPinch || sessionPinch.source !== source) return;
    const dist = Math.max(8, Math.hypot(p1.clientX - p0.clientX, p1.clientY - p0.clientY));
    const midX = (p0.clientX + p1.clientX) / 2;
    const midY = (p0.clientY + p1.clientY) / 2;
    const ratio = dist / sessionPinch.initialDistance;
    const nextRaw = Math.max(0.15, Math.min(4.0, sessionPinch.initialZoom * ratio));
    const nextZoom = Number(nextRaw.toFixed(3));
    const vp = viewportRef.current;
    const box = canvasBoxRef.current;
    if (vp && box) {
      const renderedZoom = Math.max(0.01, clampedZoomRef.current);
      const boxRect = box.getBoundingClientRect();
      const vpRect = vp.getBoundingClientRect();
      const imgX = (sessionPinch.prevMidX - boxRect.left) / renderedZoom;
      const imgY = (sessionPinch.prevMidY - boxRect.top) / renderedZoom;
      const vpOffsetX = midX - vpRect.left;
      const vpOffsetY = midY - vpRect.top;
      pendingZoomAnchorRef.current = { imgX, imgY, vpOffsetX, vpOffsetY };
      if (nextZoom === renderedZoom && pendingZoomRef.current === null) {
        vp.scrollLeft = Math.max(0, vp.scrollLeft - (midX - sessionPinch.prevMidX));
        vp.scrollTop = Math.max(0, vp.scrollTop - (midY - sessionPinch.prevMidY));
        pendingZoomAnchorRef.current = null;
      }
    }
    sessionPinch.prevMidX = midX;
    sessionPinch.prevMidY = midY;
    pendingZoomRef.current = nextRaw;
    setZoomMode('custom');
    setCustomZoom(nextZoom);
  };

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const target = e.target;
      const vpRect = vp.getBoundingClientRect();
      const insideViewport =
        target instanceof Node && vp.contains(target)
          ? true
          : (target === null ||
              target === window ||
              target === document ||
              target === document.documentElement ||
              target === document.body ||
              (target instanceof Element && target.id === 'root')) &&
            e.clientX >= vpRect.left &&
            e.clientX <= vpRect.right &&
            e.clientY >= vpRect.top &&
            e.clientY <= vpRect.bottom;
      if (!insideViewport) return;
      e.preventDefault();
      e.stopPropagation();
      let deltaY = e.deltaY;
      if (e.deltaMode === 1) deltaY *= 16;
      else if (e.deltaMode === 2) deltaY *= Math.max(100, vp.clientHeight);
      if (deltaY === 0) return;

      const box = canvasBoxRef.current;
      const renderedZoom = Math.max(0.01, clampedZoomRef.current);
      const baseZoom = Math.max(0.01, pendingZoomRef.current ?? renderedZoom);
      if (box) {
        const boxRect = box.getBoundingClientRect();
        const vpRect = vp.getBoundingClientRect();
        pendingZoomAnchorRef.current = {
          imgX: (e.clientX - boxRect.left) / renderedZoom,
          imgY: (e.clientY - boxRect.top) / renderedZoom,
          vpOffsetX: e.clientX - vpRect.left,
          vpOffsetY: e.clientY - vpRect.top,
        };
      }
      const absDelta = Math.abs(deltaY);
      const factor =
        absDelta < 40 ? Math.exp(-deltaY * 0.008) : deltaY < 0 ? 1.12 : 1 / 1.12;
      adjustZoomBy(factor, baseZoom);
    };
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      if (!pinchSessionRef.current) {
        beginPinchSession(e.touches[0], e.touches[1], 'touch');
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      if (!pinchSessionRef.current) {
        beginPinchSession(e.touches[0], e.touches[1], 'touch');
        return;
      }
      if (pinchSessionRef.current.source === 'touch') {
        updatePinchSession(e.touches[0], e.touches[1], 'touch');
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchSessionRef.current?.source === 'touch') {
        pinchSessionRef.current = null;
      }
      if (e.touches.length === 0) {
        activeTouchPointersRef.current.clear();
        pinchSessionRef.current = null;
      }
    };

    vp.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
    vp.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    vp.addEventListener('touchend', onTouchEndOrCancel, { capture: true });
    vp.addEventListener('touchcancel', onTouchEndOrCancel, { capture: true });
    return () => {
      vp.removeEventListener('touchstart', onTouchStart, { capture: true });
      vp.removeEventListener('touchmove', onTouchMove, { capture: true });
      vp.removeEventListener('touchend', onTouchEndOrCancel, { capture: true });
      vp.removeEventListener('touchcancel', onTouchEndOrCancel, { capture: true });
    };
  }, []);

  useEffect(() => {
    const clearTouchState = () => {
      activeTouchPointersRef.current.clear();
      pinchSessionRef.current = null;
    };
    const onVisibilityChange = () => {
      if (document.hidden) clearTouchState();
    };
    window.addEventListener('blur', clearTouchState);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', clearTouchState);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const onZoomKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        adjustZoomBy(1.15);
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        adjustZoomBy(1 / 1.15);
      }
    };
    window.addEventListener('keydown', onZoomKeyDown);
    return () => window.removeEventListener('keydown', onZoomKeyDown);
  }, []);

  const handleViewportPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    activeTouchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (activeTouchPointersRef.current.size >= 2) {
      const pts = Array.from(activeTouchPointersRef.current.values());
      if (!pinchSessionRef.current) {
        beginPinchSession(pts[0], pts[1], 'pointer');
      }
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleViewportPointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' || !activeTouchPointersRef.current.has(e.pointerId)) return;
    activeTouchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const sessionPinch = pinchSessionRef.current;
    if (activeTouchPointersRef.current.size >= 2 && sessionPinch?.source === 'pointer') {
      e.preventDefault();
      e.stopPropagation();
      const pts = Array.from(activeTouchPointersRef.current.values());
      updatePinchSession(pts[0], pts[1], 'pointer');
    }
  };

  const handleViewportPointerEndCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    activeTouchPointersRef.current.delete(e.pointerId);
    if (pinchSessionRef.current?.source === 'pointer') {
      if (activeTouchPointersRef.current.size < 2) {
        pinchSessionRef.current = null;
      }
      e.stopPropagation();
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchSessionRef.current) return;
    const isMiddlePan = e.button === 1;
    if (toolMode !== 'pan' && !isMiddlePan) return;
    const vp = viewportRef.current;
    if (!vp) return;
    e.preventDefault();
    e.stopPropagation();
    vp.setPointerCapture(e.pointerId);
    setPanDrag({
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startScrollLeft: vp.scrollLeft,
      startScrollTop: vp.scrollTop,
    });
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDrag || pinchSessionRef.current) return;
    const vp = viewportRef.current;
    if (!vp) return;
    const dx = e.clientX - panDrag.startClientX;
    const dy = e.clientY - panDrag.startClientY;
    vp.scrollLeft = panDrag.startScrollLeft - dx;
    vp.scrollTop = panDrag.startScrollTop - dy;
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDrag) return;
    const vp = viewportRef.current;
    if (vp && vp.hasPointerCapture(e.pointerId)) {
      vp.releasePointerCapture(e.pointerId);
    }
    setPanDrag(null);
  };

  const clientToImageCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * imageWidth;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * imageHeight;
    return {
      x: Math.max(0, Math.min(imageWidth, x)),
      y: Math.max(0, Math.min(imageHeight, y)),
    };
  };

  const findNearestSystemAtPoint = (x: number, y: number): GuidedStaffSystem | null => {
    if (isLyricsMode) {
      const preferWithoutBand = isEditingLyricBands && toolMode === 'add';
      let best: GuidedStaffSystem | null = null;
      let bestScore = Infinity;
      for (const sys of systems) {
        if (x < sys.leftX - 24 || x > sys.rightX + 24) continue;
        const hasBand = sys.lyricsEnabled !== false && Boolean(lyricSearchBands[sys.id]);
        if (preferWithoutBand && hasBand) continue;
        const geom = getSystemGeometryAtX(sys, x);
        const band = lyricSearchBands[sys.id];
        const bandBottom = band
          ? Math.max(band.bottomY, geom.bottomY + geom.lineGap * 2)
          : geom.bottomY + geom.lineGap * 8.5;
        const minY = geom.topY - geom.lineGap * 2.5;
        const maxY = Math.max(bandBottom + 16, geom.bottomY + geom.lineGap * 11.5);
        if (y < minY || y > maxY) continue;
        const score =
          y >= geom.bottomY - 4 && y <= bandBottom + 12
            ? Math.max(0, y - geom.bottomY) * 0.05
            : Math.abs(y - (geom.topY + geom.bottomY) / 2);
        if (score < bestScore) {
          bestScore = score;
          best = sys;
        }
      }
      return best;
    }

    if (isEditingHarmonyBands && toolMode === 'add') {
      let bestH: GuidedStaffSystem | null = null;
      let bestScore = Infinity;
      for (const sys of systems) {
        if (x < sys.leftX - 24 || x > sys.rightX + 24) continue;
        const hasBand = sys.chordsEnabled !== false && Boolean(harmonySearchBands[sys.id]);
        if (hasBand) continue;
        const geom = getSystemGeometryAtX(sys, x);
        const minY = Math.max(0, geom.topY - geom.lineGap * 7.5);
        const maxY = geom.bottomY + geom.lineGap * 1.5;
        if (y < minY || y > maxY) continue;
        const score =
          y <= geom.topY + 4
            ? Math.max(0, geom.topY - y) * 0.05
            : Math.abs(y - (geom.topY + geom.bottomY) / 2);
        if (score < bestScore) {
          bestScore = score;
          bestH = sys;
        }
      }
      return bestH;
    }

    let best: GuidedStaffSystem | null = null;
    let bestDist = Infinity;
    for (const sys of systems) {
      if (x < sys.leftX - 24 || x > sys.rightX + 24) continue;
      const geom = getSystemGeometryAtX(sys, x);
      const midY = (geom.topY + geom.bottomY) / 2;
      const dist = Math.abs(y - midY);
      const maxReach = Math.max(40, (geom.bottomY - geom.topY) * 1.45);
      if (dist <= maxReach && dist < bestDist) {
        bestDist = dist;
        best = sys;
      }
    }
    return best;
  };

  const getArcCurvePoints = (arc: GuidedArc): Array<{ x: number; y: number }> | null => {
    const startNh = noteheads.find((n) => n.id === arc.startNoteId);
    const endNh = noteheads.find((n) => n.id === arc.endNoteId);
    if (!startNh || !endNh) return null;
    const dir = arc.placement === 'above' ? -1 : 1;
    const aStart = getArcEndpointAnchor(startNh, arc.placement, arc.kind, 'start');
    const aEnd = getArcEndpointAnchor(endNh, arc.placement, arc.kind, 'end');
    const sx = aEnd.x - aStart.x >= 6 ? aStart.x : startNh.x;
    const sy = aEnd.x - aStart.x >= 6 ? aStart.y : startNh.y + dir * 8;
    const ex = aEnd.x - aStart.x >= 6 ? aEnd.x : endNh.x;
    const ey = aEnd.x - aStart.x >= 6 ? aEnd.y : endNh.y + dir * 8;
    const midX = (sx + ex) / 2;
    const midY = (sy + ey) / 2;
    const cy = midY + dir * arc.archHeight * 1.45;
    const pts: Array<{ x: number; y: number }> = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * sx + 2 * mt * t * midX + t * t * ex,
        y: mt * mt * sy + 2 * mt * t * cy + t * t * ey,
      });
    }
    return pts;
  };

  const getMarqueeMatches = (rect: MarqueeRect) => {
    if (activeStep === 1) {
      const ids = systems
        .filter((s) =>
          rectsIntersect(rect, {
            minX: s.leftX,
            maxX: s.rightX,
            minY: Math.min(s.leftTopY, s.rightTopY),
            maxY: Math.max(s.leftBottomY, s.rightBottomY),
          })
        )
        .map((s) => s.id);
      return { systems: ids };
    }

    if (activeStep === 2) {
      const ids = barlines
        .filter((b) => {
          const sys = systems.find((s) => s.id === b.systemId);
          if (!sys) return false;
          const g = getSystemGeometryAtX(sys, b.x);
          return rectsIntersect(rect, {
            minX: b.x - 4,
            maxX: b.x + 4,
            minY: g.topY - 6,
            maxY: g.bottomY + 6,
          });
        })
        .map((b) => b.id);
      return { barlines: ids };
    }

    const noteheadHits = (respectVoiceFilter: boolean) =>
      noteheads
        .filter((nh) => {
          if (respectVoiceFilter && isVoiceFilterMode) {
            if (!getNoteheadVoices(nh).includes(voiceFilter as VoiceNumber)) return false;
          }
          const sys = systems.find((s) => s.id === nh.systemId);
          const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
          const rx = Math.max(4.5, g * 0.54);
          const ry = Math.max(3.4, g * 0.4);
          if (
            rectsIntersect(rect, {
              minX: nh.x - rx,
              maxX: nh.x + rx,
              minY: nh.y - ry,
              maxY: nh.y + ry,
            })
          ) {
            return true;
          }
          if (activeStep === 7 && nh.stemDirection !== 'none') {
            const upX = getNoteheadStemX(nh, 'up', g);
            const downX = getNoteheadStemX(nh, 'down', g);
            const upVisLen = Math.max(nh.stemLength, getMinDisplayStemLen(g, nh.beamLevel));
            if (
              nh.stemDirection === 'up' &&
              segmentIntersectsRect(upX, nh.y, upX, nh.y - upVisLen, rect)
            ) {
              return true;
            }
            if (
              nh.stemDirection === 'down' &&
              segmentIntersectsRect(downX, nh.y, downX, nh.y + upVisLen, rect)
            ) {
              return true;
            }
            if (nh.stemDirection === 'both') {
              const dBeam = nh.downBeamLevel ?? nh.beamLevel;
              const dLen = Math.max(
                nh.downStemLength ?? nh.stemLength,
                getMinDisplayStemLen(g, dBeam)
              );
              if (
                segmentIntersectsRect(upX, nh.y, upX, nh.y - upVisLen, rect) ||
                segmentIntersectsRect(downX, nh.y, downX, nh.y + dLen, rect)
              ) {
                return true;
              }
            }
          }
          return false;
        })
        .map((nh) => nh.id);

    if (activeStep === 3) {
      const clefSysIds = clefs
        .filter((c) =>
          rectsIntersect(rect, {
            minX: Math.max(4, c.x - 22),
            maxX: c.x + 36,
            minY: c.yTop - 22,
            maxY: Math.max(c.yTop + 24, c.yBottom + 8),
          })
        )
        .map((c) => c.systemId);
      return { clefs: clefSysIds };
    }

    if (activeStep === 4) {
      const kbSysIds = keyBoxes
        .filter((kb) =>
          rectsIntersect(rect, {
            minX: kb.x,
            maxX: Math.max(kb.endX, kb.x + 42),
            minY: kb.yTop - 18,
            maxY: kb.yBottom + 4,
          })
        )
        .map((kb) => kb.systemId);
      return { keyBoxes: kbSysIds };
    }

    if (activeStep === 5) {
      const tsSysIds = visibleTimeSignatureEntries
        .filter(({ ts }) =>
          rectsIntersect(rect, {
            minX: Math.max(4, ts.x - 16),
            maxX: ts.x + 26,
            minY: ts.yTop - 22,
            maxY: Math.max(ts.yTop + 24, ts.yBottom + 8),
          })
        )
        .map(({ sysId }) => sysId);
      return { timeSignatures: tsSysIds };
    }

    if (activeStep === 6) {
      return { noteheads: noteheadHits(false) };
    }

    if (activeStep === 7) {
      const nhIds = noteheadHits(false);
      if (nhIds.length > 0) return { noteheads: nhIds, beams: [] };
      const bmIds = beams
        .filter((bm) => segmentIntersectsRect(bm.startX, bm.startY, bm.endX, bm.endY, rect))
        .map((bm) => bm.id);
      return { noteheads: [], beams: bmIds };
    }

    if (activeStep === 8) {
      return { noteheads: noteheadHits(false) };
    }

    if (activeStep === 9) {
      const ids = rests
        .filter((r) => {
          const sys = systems.find((s) => s.id === r.systemId);
          const g = sys ? getSystemGeometryAtX(sys, r.x).lineGap : 12;
          return rectsIntersect(rect, {
            minX: r.x - g * 0.65,
            maxX: r.x + g * 0.65,
            minY: r.y - g * 1.15,
            maxY: r.y + g * 1.15,
          });
        })
        .map((r) => r.id);
      return { rests: ids };
    }

    if (activeStep === 10) {
      const ids = arcs
        .filter((arc) => {
          const pts = getArcCurvePoints(arc);
          if (!pts) return false;
          for (let i = 0; i < pts.length - 1; i++) {
            if (segmentIntersectsRect(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rect)) {
              return true;
            }
          }
          return false;
        })
        .map((a) => a.id);
      return { arcs: ids };
    }

    if (activeStep === 11 && !isHarmonyMode) {
      return { noteheads: noteheadHits(false) };
    }

    if (isEditingLyricBands) {
      const bandIds = systems
        .filter((sys) => {
          if (sys.lyricsEnabled === false) return false;
          const band = lyricSearchBands[sys.id];
          if (!band) return false;
          return rectsIntersect(rect, {
            minX: sys.leftX,
            maxX: sys.rightX,
            minY: band.topY,
            maxY: band.bottomY,
          });
        })
        .map((sys) => sys.id);
      return { lyricBands: bandIds };
    }

    if (isControlMode) {
      if (controlInputMode === 'arc') {
        const arcIds = arcs
          .filter((arc) => {
            const pts = getArcCurvePoints(arc);
            if (!pts) return false;
            for (let i = 0; i < pts.length - 1; i++) {
              if (segmentIntersectsRect(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rect)) {
                return true;
              }
            }
            return false;
          })
          .map((a) => a.id);
        return { arcs: arcIds };
      }
      const nhIds = noteheadHits(true);
      const restIds = rests
        .filter((r) => {
          if (isVoiceFilterMode && !getRestVoices(r).includes(voiceFilter as VoiceNumber)) return false;
          const sys = systems.find((s) => s.id === r.systemId);
          const g = sys ? getSystemGeometryAtX(sys, r.x).lineGap : 12;
          return rectsIntersect(rect, {
            minX: r.x - g * 0.65,
            maxX: r.x + g * 0.65,
            minY: r.y - g * 1.15,
            maxY: r.y + g * 1.15,
          });
        })
        .map((r) => r.id);
      return { noteheads: nhIds, rests: restIds };
    }

    return {};
  };

  const handleShiftClickHit = (x: number, y: number, ctrlKey: boolean) => {
    const opts = { shiftKey: true, ctrlKey };
    if (activeStep === 1) {
      const hit = systems.find((s) => {
        if (x < s.leftX || x > s.rightX) return false;
        const g = getSystemGeometryAtX(s, x);
        return y >= g.topY && y <= g.bottomY;
      });
      if (hit) onSelectSystem(hit.id, opts);
      return;
    }
    if (activeStep === 2) {
      const hit = barlines.find((b) => {
        const sys = systems.find((s) => s.id === b.systemId);
        if (!sys) return false;
        const g = getSystemGeometryAtX(sys, b.x);
        return Math.abs(x - b.x) <= Math.max(8, g.lineGap * 0.9) && y >= g.topY - 12 && y <= g.bottomY + 12;
      });
      if (hit) onSelectBarline(hit.id, opts);
      return;
    }
    const hitNotehead = (respectVoiceFilter: boolean) =>
      noteheads.find((nh) => {
        if (respectVoiceFilter && isVoiceFilterMode && !getNoteheadVoices(nh).includes(voiceFilter as VoiceNumber)) {
          return false;
        }
        const sys = systems.find((s) => s.id === nh.systemId);
        const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
        const rx = Math.max(4.5, g * 0.54);
        const ry = Math.max(3.4, g * 0.4);
        const hitScale = 1 / Math.max(0.35, clampedZoom);
        const hitRx = Math.min(Math.max(rx * 1.9, 10 * hitScale), Math.max(rx * 2.1, g * 1.25));
        const hitRy = Math.min(Math.max(ry * 2.1, 9 * hitScale), Math.max(ry * 2.3, g * 1.25));
        return Math.abs(x - nh.x) <= hitRx && Math.abs(y - nh.y) <= hitRy;
      });
    const hitRest = (respectVoiceFilter: boolean) =>
      rests.find((r) => {
        if (respectVoiceFilter && isVoiceFilterMode && !getRestVoices(r).includes(voiceFilter as VoiceNumber)) {
          return false;
        }
        const sys = systems.find((s) => s.id === r.systemId);
        const g = sys ? getSystemGeometryAtX(sys, r.x).lineGap : 12;
        return Math.abs(x - r.x) <= Math.max(10, g * 1.1) && Math.abs(y - r.y) <= Math.max(14, g * 1.5);
      });
    if (activeStep === 3) {
      const hit = clefs.find((c) => {
        return x >= Math.max(4, c.x - 22) && x <= c.x + 36 && y >= c.yTop - 22 && y <= c.yBottom + 8;
      });
      if (hit) onSelectClef?.(hit.systemId, opts);
      return;
    }
    if (activeStep === 4) {
      const kb = keyBoxes.find((k) => {
        return x >= k.x - 4 && x <= Math.max(k.endX, k.x + 42) + 4 && y >= k.yTop - 18 && y <= k.yBottom + 4;
      });
      if (kb) onSelectKeyBox?.(kb.systemId, opts);
      return;
    }
    if (activeStep === 5) {
      const hit = visibleTimeSignatureEntries.find(({ ts }) => {
        return (
          x >= Math.max(4, ts.x - 16) &&
          x <= ts.x + 26 &&
          y >= ts.yTop - 22 &&
          y <= ts.yBottom + 8
        );
      });
      if (hit) onSelectTimeSignature?.(hit.sysId, opts);
      return;
    }
    if (activeStep === 6) {
      const nh = hitNotehead(false);
      if (nh) onSelectNotehead(nh.id, opts);
      return;
    }
    if (activeStep === 7) {
      const nh = hitNotehead(false);
      if (nh) {
        onSelectNotehead(nh.id, opts);
        return;
      }
      const bm = beams.find((b) => {
        const sys = systems.find((s) => s.id === b.systemId);
        const g = sys ? getSystemGeometryAtX(sys, (b.startX + b.endX) / 2).lineGap : 12;
        return distToSegment(x, y, b.startX, b.startY, b.endX, b.endY) <= Math.max(10, g * 0.9);
      });
      if (bm) onSelectBeam?.(bm.id, opts);
      return;
    }
    if (activeStep === 8) {
      const nh = hitNotehead(false);
      if (nh) onSelectNotehead(nh.id, opts);
      return;
    }
    if (activeStep === 9) {
      const r = hitRest(false);
      if (r) onSelectRest(r.id, opts);
      return;
    }
    if (activeStep === 10) {
      const hit = arcs.find((arc) => {
        const pts = getArcCurvePoints(arc);
        if (!pts) return false;
        for (let i = 0; i < pts.length - 1; i++) {
          if (distToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= 10) {
            return true;
          }
        }
        return false;
      });
      if (hit) onSelectArc?.(hit.id, opts);
      return;
    }
    if (activeStep === 11 && !isHarmonyMode) {
      const nh = hitNotehead(false);
      if (nh) onSelectNotehead(nh.id, opts);
      return;
    }
    if (isEditingLyricBands) {
      const hitSys = systems.find((sys) => {
        if (x < sys.leftX || x > sys.rightX) return false;
        const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
        const staffBot = Math.max(sys.leftBottomY, sys.rightBottomY);
        const fallbackTop = Math.round(staffBot + g.lineGap * 0.55);
        const fallbackBot = Math.min(
          imageHeight - 4,
          Math.max(fallbackTop + 28, Math.round(staffBot + g.lineGap * 7.5))
        );
        const band = lyricSearchBands[sys.id] ?? { topY: fallbackTop, bottomY: fallbackBot };
        return y >= band.topY - 6 && y <= band.bottomY + 6;
      });
      if (hitSys) onSelectLyricBand?.(hitSys.id, opts);
      return;
    }
    if (isControlMode) {
      if (controlInputMode === 'arc') {
        const hitArc = arcs.find((arc) => {
          const pts = getArcCurvePoints(arc);
          if (!pts) return false;
          for (let i = 0; i < pts.length - 1; i++) {
            if (distToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= 10) {
              return true;
            }
          }
          return false;
        });
        if (hitArc) {
          onSelectArc?.(hitArc.id, opts);
          return;
        }
      }
      const nh = hitNotehead(true);
      if (nh) {
        onSelectNotehead(nh.id, opts);
        return;
      }
      const r = hitRest(true);
      if (r) onSelectRest(r.id, opts);
    }
  };

  const handleSvgPointerDownCapture = (e: React.PointerEvent<SVGSVGElement>) => {
    if (toolMode === 'zoom' && e.button === 0) {
      const pt = clientToImageCoords(e.clientX, e.clientY);
      e.stopPropagation();
      e.preventDefault();
      svgRef.current?.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'zoom-box',
        startX: pt.x,
        startY: pt.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        currX: pt.x,
        currY: pt.y,
        didMove: false,
        pointerId: e.pointerId,
      });
      return;
    }
    if (
      isLocked ||
      toolMode === 'pan' ||
      toolMode === 'erase' ||
      e.button !== 0 ||
      !e.shiftKey ||
      !isMarqueeStep
    )
      return;
    const pt = clientToImageCoords(e.clientX, e.clientY);
    e.stopPropagation();
    e.preventDefault();
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({
      kind: 'marquee',
      startX: pt.x,
      startY: pt.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      currX: pt.x,
      currY: pt.y,
      ctrlKey: e.ctrlKey || e.metaKey,
      didMove: false,
      pointerId: e.pointerId,
    });
  };

  const handleSvgClickCapture = (e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const isBgTarget =
      e.target === svgRef.current || (e.target as Element).getAttribute('data-bg') === 'true';
    if (!isBgTarget) return;

    if (toolMode === 'select' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      if (activeStep === 1) onSelectSystem(null);
      else if (activeStep === 2) onSelectBarline(null);
      else if (activeStep === 3) {
        onSelectClef?.(null);
      } else if (activeStep === 4) {
        onSelectKeyBox?.(null);
      } else if (activeStep === 5) {
        onSelectTimeSignature?.(null);
      } else if (activeStep === 6) {
        onSelectNotehead(null);
      } else if (activeStep === 7) {
        onSelectNotehead(null);
        onSelectBeam?.(null);
      } else if (activeStep === 8) {
        onSelectNotehead(null);
      } else if (activeStep === 9) {
        onSelectRest(null);
      } else if (activeStep === 10) {
        onSelectArc?.(null);
      } else if (activeStep === 11) {
        onSelectNotehead(null);
      } else if (isLyricsMode) {
        if (showLyricSearchBands) {
          onSelectLyricBand?.(null);
        } else {
          onCancelEditLyricCell?.();
          onSelectLyric?.(null);
          onSelectLyricRow?.(null);
        }
      } else if (isControlMode) {
        onSelectNotehead(null);
        onSelectRest(null);
        onSelectArc?.(null);
        onSelectClef?.(null);
        onSelectKeyBox?.(null);
        onSelectTimeSignature?.(null);
        onSelectHarmony?.(null);
      }
      if (isHarmonyMode) {
        onSelectHarmony?.(null);
      }
      return;
    }

    if (isLocked || toolMode !== 'add') return;
    const pt = clientToImageCoords(e.clientX, e.clientY);

    if (activeStep === 1 && !isHarmonyMode) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'draw-system',
        startX: pt.x,
        startY: pt.y,
        currX: pt.x,
        currY: pt.y,
      });
      return;
    }

    const sys = findNearestSystemAtPoint(pt.x, pt.y);
    if (!sys) return;

    if (isHarmonyMode || (isControlMode && controlInputMode === 'harmony')) {
      if (isHarmonyMode && isEditingHarmonyBands) {
        if (sys.chordsEnabled === false || !harmonySearchBands[sys.id]) {
          e.preventDefault();
          onAddHarmonyBandForSystem?.(sys.id);
        }
        return;
      }
      e.preventDefault();
      const clampedX = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, pt.x)));
      const geom = getSystemGeometryAtX(sys, clampedX);
      const chipH = Math.max(18, Math.round(geom.lineGap * 1.55));
      const targetY = Math.max(
        4,
        Math.min(Math.round(geom.topY - 8), Math.round(pt.y - chipH / 2))
      );
      onAddHarmonyAt?.(sys.id, clampedX, targetY);
      return;
    }

    if (isLyricsMode) {
      if (isEditingLyricBands && (sys.lyricsEnabled === false || !lyricSearchBands[sys.id])) {
        e.preventDefault();
        onAddLyricBandForSystem?.(sys.id);
      }
      return;
    }

    if (activeStep === 2) {
      const clampedX = Math.round(Math.max(sys.leftX + 4, Math.min(sys.rightX - 4, pt.x)));
      onAddBarlineAt(sys.id, clampedX);
    } else if (activeStep === 4 || (isControlMode && controlInputMode === 'key')) {
      if (!keyBoxes.some((kb) => kb.systemId === sys.id)) {
        e.preventDefault();
        onAddKeyBoxForSystem?.(sys.id);
      }
    } else if (activeStep === 5 || (isControlMode && controlInputMode === 'time')) {
      const existing = resolvedTimeSignatureEntries.find((entry) => entry.sysId === sys.id)?.ts;
      if (!existing || existing.cleared || existing.detectedBy === 'inherited') {
        e.preventDefault();
        const clampedX = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, pt.x)));
        onAddTimeSignatureForSystem?.(sys.id, clampedX);
      }
    } else if (activeStep === 6 || (isControlMode && controlInputMode === 'note')) {
      const clampedX = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, pt.x)));
      const staffPos = yToStaffPos(sys, clampedX, pt.y);
      onAddNoteheadAt(sys.id, clampedX, staffPos);
    } else if (activeStep === 9 || (isControlMode && controlInputMode === 'rest')) {
      const clampedX = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, pt.x)));
      onAddRestAt(sys.id, clampedX);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToImageCoords(e.clientX, e.clientY);
    if (toolMode === 'add' && !isLocked) {
      setHoverPt(pt);
    }
    if (!drag) return;

    if (drag.kind === 'zoom-box') {
      const moved =
        drag.didMove ||
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) >= 5;
      setDrag({ ...drag, currX: pt.x, currY: pt.y, didMove: moved });
      return;
    }

    if (isLocked) return;

    if (drag.kind === 'marquee') {
      const moved =
        drag.didMove ||
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) >= 5;
      setDrag({ ...drag, currX: pt.x, currY: pt.y, didMove: moved });
      return;
    }

    if (drag.kind === 'draw-system') {
      setDrag({ ...drag, currX: pt.x, currY: pt.y });
      return;
    }

    if (drag.kind === 'draw-arc') {
      const startNh = noteheads.find((n) => n.id === drag.startNoteId);
      if (!startNh) {
        setDrag(null);
        return;
      }
      const sys = systems.find((s) => s.id === startNh.systemId);
      const g = sys ? getSystemGeometryAtX(sys, pt.x).lineGap : 12;
      const snapX = Math.max(g * 1.45, 16);
      const snapY = Math.max(g * 2.2, 20);
      let bestId: string | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const n of noteheads) {
        if (n.systemId !== startNh.systemId || n.id === startNh.id) continue;
        const dx = Math.abs(n.x - pt.x);
        const dy = Math.abs(n.y - pt.y);
        if (dx <= snapX && dy <= snapY) {
          const dist = Math.hypot(dx, dy);
          if (dist < bestDist) {
            bestDist = dist;
            bestId = n.id;
          }
        }
      }
      const didMove =
        drag.didMove || Math.hypot(pt.x - startNh.x, pt.y - startNh.y) > Math.max(8, g * 0.65);
      setDrag({
        ...drag,
        currX: pt.x,
        currY: pt.y,
        hoverEndNoteId: bestId,
        didMove,
      });
      return;
    }

    if (drag.kind === 'sys-left') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      onChangeSystems(
        systems.map((s) => {
          const orig = drag.origById[s.id];
          if (!orig) return s;
          const nextLeftX = Math.max(4, Math.min(orig.rightX - 60, orig.leftX + dx));
          return {
            ...s,
            leftX: Math.round(nextLeftX),
            leftTopY: Math.round(orig.leftTopY + dy),
            leftBottomY: Math.round(orig.leftBottomY + dy),
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'group-left') {
      const dx = pt.x - drag.startX;
      if (Math.abs(dx) < 0.5 && !drag.didMove) return;
      onChangeSystems(
        systems.map((s) => {
          const orig = drag.origById[s.id];
          if (!orig) return s;
          const nextLeftX = Math.max(4, Math.min(orig.rightX - 60, orig.leftX + dx));
          return {
            ...s,
            leftX: Math.round(nextLeftX),
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-right') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      onChangeSystems(
        systems.map((s) => {
          const orig = drag.origById[s.id];
          if (!orig) return s;
          const nextRightX = Math.min(imageWidth - 4, Math.max(orig.leftX + 60, orig.rightX + dx));
          return {
            ...s,
            rightX: Math.round(nextRightX),
            rightTopY: Math.round(orig.rightTopY + dy),
            rightBottomY: Math.round(orig.rightBottomY + dy),
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-move') {
      const rawDx = pt.x - drag.startX;
      const rawDy = pt.y - drag.startY;
      if (!drag.didMove && Math.hypot(rawDx, rawDy) < 2) return;
      const origValues = Object.values(drag.origById);
      if (origValues.length === 0) return;
      let minDx = -Infinity;
      let maxDx = Infinity;
      let minDy = -Infinity;
      let maxDy = Infinity;
      for (const orig of origValues) {
        minDx = Math.max(minDx, 4 - orig.leftX);
        maxDx = Math.min(maxDx, imageWidth - 4 - orig.rightX);
        minDy = Math.max(minDy, 4 - Math.min(orig.leftTopY, orig.rightTopY));
        maxDy = Math.min(maxDy, imageHeight - 4 - Math.max(orig.leftBottomY, orig.rightBottomY));
      }
      const dx = Math.round(Math.max(minDx, Math.min(maxDx, rawDx)));
      const dy = Math.round(Math.max(minDy, Math.min(maxDy, rawDy)));
      onChangeSystems(
        systems.map((s) => {
          const orig = drag.origById[s.id];
          if (!orig) return s;
          return {
            ...s,
            leftX: orig.leftX + dx,
            rightX: orig.rightX + dx,
            leftTopY: orig.leftTopY + dy,
            leftBottomY: orig.leftBottomY + dy,
            rightTopY: orig.rightTopY + dy,
            rightBottomY: orig.rightBottomY + dy,
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-left-top') {
      const dy = pt.y - drag.startY;
      onChangeSystems(
        systems.map((s) =>
          s.id === drag.systemId
            ? { ...s, leftTopY: Math.round(Math.min(s.leftBottomY - 16, drag.orig.leftTopY + dy)) }
            : s
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-left-bot') {
      const dy = pt.y - drag.startY;
      onChangeSystems(
        systems.map((s) =>
          s.id === drag.systemId
            ? { ...s, leftBottomY: Math.round(Math.max(s.leftTopY + 16, drag.orig.leftBottomY + dy)) }
            : s
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-right-top') {
      const dy = pt.y - drag.startY;
      onChangeSystems(
        systems.map((s) =>
          s.id === drag.systemId
            ? { ...s, rightTopY: Math.round(Math.min(s.rightBottomY - 16, drag.orig.rightTopY + dy)) }
            : s
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'sys-right-bot') {
      const dy = pt.y - drag.startY;
      onChangeSystems(
        systems.map((s) =>
          s.id === drag.systemId
            ? { ...s, rightBottomY: Math.round(Math.max(s.rightTopY + 16, drag.orig.rightBottomY + dy)) }
            : s
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'barline') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetLeadX = pt.x + drag.offsetX;
      const clampedLeadX = Math.round(Math.max(sys.leftX + 2, Math.min(sys.rightX - 2, targetLeadX)));
      const dx = clampedLeadX - drag.origX;
      if (Math.abs(dx) < 1 && !drag.didMove) return;
      onChangeBarlines(
        barlines.map((b) => {
          const orig = drag.origById[b.id];
          if (!orig) return b;
          const bSys = systems.find((s) => s.id === orig.systemId);
          if (!bSys) return b;
          const nextX = Math.round(Math.max(bSys.leftX + 2, Math.min(bSys.rightX - 2, orig.x + dx)));
          return { ...b, x: nextX };
        })
      );
      if (!drag.didMove || drag.currentDx !== dx) {
        setDrag({ ...drag, didMove: true, currentDx: dx });
      }
      return;
    }

    if (drag.kind === 'notehead') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetX = pt.x + drag.offsetX;
      const targetY = pt.y + drag.offsetY;
      const nextLeadX = Math.round(Math.max(sys.leftX + 4, Math.min(sys.rightX - 4, targetX)));
      const nextLeadStaffPos = yToStaffPos(sys, nextLeadX, targetY);
      const dx = nextLeadX - drag.origX;
      const dStaffPos = nextLeadStaffPos - drag.origStaffPos;
      if (Math.abs(dx) < 1 && dStaffPos === 0 && !drag.didMove) return;

      onChangeNoteheads(
        noteheads.map((nh) => {
          const orig = drag.origById[nh.id];
          if (!orig) return nh;
          const nSys = systems.find((s) => s.id === orig.systemId);
          if (!nSys) return nh;
          const nx = Math.round(Math.max(nSys.leftX + 4, Math.min(nSys.rightX - 4, orig.x + dx)));
          const nStaffPos = Math.max(-8, Math.min(16, orig.staffPos + dStaffPos));
          const ny = staffPosToY(nSys, nx, nStaffPos);
          return { ...nh, x: nx, y: ny, staffPos: nStaffPos };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'stem-tip') {
      const sys = systems.find((s) => s.id === drag.systemId);
      const target = noteheads.find((n) => n.id === drag.noteheadId);
      if (!sys || !target) return;
      if (
        (drag.handleSide === 'up' && beamedUpNoteIds.has(target.id)) ||
        (drag.handleSide === 'down' && beamedDownNoteIds.has(target.id)) ||
        (!drag.handleSide &&
          ((target.stemDirection === 'up' && beamedUpNoteIds.has(target.id)) ||
            (target.stemDirection === 'down' && beamedDownNoteIds.has(target.id))))
      ) {
        return;
      }
      const dy = pt.y - target.y;
      const g = getSystemGeometryAtX(sys, target.x).lineGap;
      const rx = Math.max(4.5, g * 0.54);
      const activeFlagLevel =
        drag.handleSide === 'down'
          ? (target.downBeamLevel ?? target.beamLevel)
          : target.beamLevel;
      const minLen = Math.round(getMinDisplayStemLen(g, activeFlagLevel));
      const maxLen = Math.round(Math.max(g * 5.2, minLen + g * 1.5));
      const nextHorizontalSide: 'left' | 'right' | null =
        pt.x < target.x - rx * 0.35 ? 'left' : pt.x > target.x + rx * 0.35 ? 'right' : null;

      if (target.stemDirection === 'both') {
        if (drag.handleSide === 'down') {
          if (dy < g * 0.9) {
            // Collapsed downward stem -> keep upward stem only
            onChangeNoteheads(
              noteheads.map((nh) =>
                nh.id === drag.noteheadId
                  ? {
                      ...nh,
                      stemDirection: 'up',
                      downStemLength: undefined,
                      downBeamLevel: undefined,
                      voice: nh.voice === 'both' ? 1 : nh.voice,
                    }
                  : nh
              )
            );
          } else {
            const downStemLength = Math.min(maxLen, Math.max(minLen, Math.round(dy)));
            onChangeNoteheads(
              noteheads.map((nh) =>
                nh.id === drag.noteheadId
                  ? {
                      ...nh,
                      downStemLength,
                      downStemSide: nextHorizontalSide ?? nh.downStemSide,
                    }
                  : nh
              )
            );
          }
        } else {
          if (dy > -g * 0.9) {
            // Collapsed upward stem -> keep downward stem only
            onChangeNoteheads(
              noteheads.map((nh) =>
                nh.id === drag.noteheadId
                  ? {
                      ...nh,
                      stemDirection: 'down',
                      stemLength: nh.downStemLength ?? nh.stemLength,
                      beamLevel: nh.downBeamLevel ?? nh.beamLevel,
                      downStemLength: undefined,
                      downBeamLevel: undefined,
                      voice: nh.voice === 'both' ? 2 : nh.voice,
                    }
                  : nh
              )
            );
          } else {
            const stemLength = Math.min(maxLen, Math.max(minLen, Math.round(-dy)));
            onChangeNoteheads(
              noteheads.map((nh) =>
                nh.id === drag.noteheadId
                  ? {
                      ...nh,
                      stemLength,
                      upStemSide: nextHorizontalSide ?? nh.upStemSide,
                    }
                  : nh
              )
            );
          }
        }
        if (!drag.didMove) setDrag({ ...drag, didMove: true });
        return;
      }

      let stemDirection: StemDirection = 'none';
      let stemLength = 0;
      if (dy < -g * 0.9) {
        stemDirection = 'up';
        stemLength = Math.min(maxLen, Math.max(minLen, Math.round(-dy)));
      } else if (dy > g * 0.9) {
        stemDirection = 'down';
        stemLength = Math.min(maxLen, Math.max(minLen, Math.round(dy)));
      }
      onChangeNoteheads(
        noteheads.map((nh) =>
          nh.id === drag.noteheadId
            ? {
                ...nh,
                stemDirection,
                stemLength,
                ...(getSystemVoiceCount(sys) === 1
                  ? {
                      downStemLength: undefined,
                      downBeamLevel: undefined,
                      voices: [1] as VoiceNumber[],
                      voice: 1 as const,
                    }
                  : {}),
                upStemSide:
                  stemDirection === 'up' ? (nextHorizontalSide ?? nh.upStemSide) : nh.upStemSide,
                downStemSide:
                  stemDirection === 'down' ? (nextHorizontalSide ?? nh.downStemSide) : nh.downStemSide,
              }
            : nh
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'beam-end') {
      const bm = beams.find((b) => b.id === drag.beamId);
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!bm || !sys) return;
      const refX = drag.end === 'start' ? bm.startX : bm.endX;
      const g = getSystemGeometryAtX(sys, refX).lineGap;
      const beamNotes = noteheads.filter((n) => bm.noteIds.includes(n.id));
      let clampedY = Math.max(12, Math.min(imageHeight - 12, Math.round(pt.y)));
      if (beamNotes.length > 0) {
        if (bm.stemSide === 'up') {
          const maxUpY = Math.min(...beamNotes.map((n) => Math.round(n.y - g * 1.3)));
          clampedY = Math.min(clampedY, maxUpY);
        } else {
          const minDownY = Math.max(...beamNotes.map((n) => Math.round(n.y + g * 1.3)));
          clampedY = Math.max(clampedY, minDownY);
        }
      }
      const nextStartY = drag.end === 'start' ? clampedY : bm.startY;
      const nextEndY = drag.end === 'end' ? clampedY : bm.endY;
      const spanX = bm.endX - bm.startX;

      onChangeBeams?.(
        beams.map((item) =>
          item.id === bm.id ? { ...item, startY: nextStartY, endY: nextEndY } : item
        )
      );

      const beamIdSet = new Set(bm.noteIds);
      onChangeNoteheads(
        noteheads.map((nh) => {
          if (!beamIdSet.has(nh.id)) return nh;
          const nhG = getSystemGeometryAtX(sys, nh.x).lineGap;
          const sx = getNoteheadStemX(nh, bm.stemSide, nhG);
          const t = Math.abs(spanX) > 1 ? (sx - bm.startX) / spanX : 0;
          const beamY = nextStartY + (nextEndY - nextStartY) * t;
          if (bm.stemSide === 'up') {
            return {
              ...nh,
              stemDirection: nh.stemDirection === 'both' ? 'both' : 'up',
              stemLength: Math.max(Math.round(nhG * 1.25), Math.round(nh.y - beamY)),
              beamLevel: bm.beamLevel,
            };
          }
          if (nh.stemDirection === 'both') {
            return {
              ...nh,
              downStemLength: Math.max(Math.round(nhG * 1.25), Math.round(beamY - nh.y)),
              downBeamLevel: bm.beamLevel,
            };
          }
          return {
            ...nh,
            stemDirection: 'down',
            stemLength: Math.max(Math.round(nhG * 1.25), Math.round(beamY - nh.y)),
            beamLevel: bm.beamLevel,
          };
        })
      );

      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'arc-apex') {
      const midY = (drag.startY + drag.endY) / 2;
      const dy = pt.y - midY;
      const placement: ArcPlacement = dy <= 0 ? 'above' : 'below';
      const archHeight = Math.min(72, Math.max(8, Math.round(Math.abs(dy) * 1.35)));
      onChangeArcs?.(
        arcs.map((a) =>
          a.id === drag.arcId ? { ...a, placement, archHeight } : a
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'rest') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetLeadX = pt.x + drag.offsetX;
      const clampedLeadX = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, targetLeadX)));
      const dx = clampedLeadX - drag.origX;
      if (Math.abs(dx) < 1 && !drag.didMove) return;
      onChangeRests(
        rests.map((r) => {
          const orig = drag.origById[r.id];
          if (!orig) return r;
          const rSys = systems.find((s) => s.id === orig.systemId);
          if (!rSys) return r;
          const nextX = Math.round(Math.max(rSys.leftX + 6, Math.min(rSys.rightX - 6, orig.x + dx)));
          const g = getSystemGeometryAtX(rSys, nextX);
          const nextY = Math.round(
            (r.restType === 'whole'
              ? g.lines[1] + g.lineGap * 0.25
              : r.restType === 'half'
                ? g.lines[2] - g.lineGap * 0.25
                : g.lines[2]) + orig.yOffset
          );
          return { ...r, x: nextX, y: nextY };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'clef') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetLeadX = pt.x + drag.offsetX;
      const clampedLeadX = Math.round(Math.max(sys.leftX + 4, Math.min(sys.rightX - 4, targetLeadX)));
      const dx = clampedLeadX - drag.origX;
      if (Math.abs(dx) < 1 && !drag.didMove) return;
      onChangeClefs?.(
        clefs.map((c) => {
          const orig = drag.origById[c.systemId];
          if (!orig) return c;
          const cSys = systems.find((s) => s.id === orig.systemId);
          if (!cSys) return c;
          const nextX = Math.round(Math.max(cSys.leftX + 4, Math.min(cSys.rightX - 4, orig.x + dx)));
          const g = getSystemGeometryAtX(cSys, nextX);
          return {
            ...c,
            x: nextX,
            yTop: Math.round(g.topY + orig.padTop),
            yBottom: Math.round(g.bottomY + orig.padBottom),
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'harmony-band') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const dy = Math.round(pt.y - drag.startY);
      if (Math.abs(dy) < 1 && !drag.didMove) return;
      const minBandH = 14;
      const maxBottomY = Math.max(minBandH + 4, Math.round(Math.min(sys.leftTopY, sys.rightTopY) - 2));
      let nextTop = drag.origTopY;
      let nextBottom = drag.origBottomY;

      if (drag.mode === 'move') {
        const bandH = Math.max(minBandH, drag.origBottomY - drag.origTopY);
        nextTop = Math.max(2, Math.min(maxBottomY - bandH, drag.origTopY + dy));
        nextBottom = nextTop + bandH;
      } else if (drag.mode === 'top') {
        nextTop = Math.max(2, Math.min(drag.origBottomY - minBandH, drag.origTopY + dy));
      } else {
        nextBottom = Math.max(drag.origTopY + minBandH, Math.min(maxBottomY, drag.origBottomY + dy));
      }

      onChangeHarmonySearchBands?.({
        ...harmonySearchBands,
        [drag.systemId]: { topY: Math.round(nextTop), bottomY: Math.round(nextBottom) },
      });
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'harmony') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetX = Math.round(
        Math.max(sys.leftX + 4, Math.min(sys.rightX - Math.max(12, drag.origWidth), pt.x + drag.offsetX))
      );
      const cx = targetX + drag.origWidth / 2;
      const g = getSystemGeometryAtX(sys, cx);
      const maxY = Math.max(4, Math.round(g.topY - 8));
      const targetY = Math.round(Math.max(4, Math.min(maxY, pt.y + drag.offsetY)));
      if (Math.abs(targetX - drag.origX) < 1 && Math.abs(targetY - drag.origY) < 1 && !drag.didMove) {
        return;
      }
      let bestAnchorId: string | undefined;
      let bestDist = g.lineGap * 5.5;
      for (const nh of noteheads) {
        if (nh.systemId !== sys.id) continue;
        const d = Math.abs(nh.x - cx);
        if (d < bestDist) {
          bestDist = d;
          bestAnchorId = nh.id;
        }
      }
      if (!bestAnchorId) {
        for (const r of rests) {
          if (r.systemId !== sys.id) continue;
          const d = Math.abs(r.x - cx);
          if (d < bestDist) {
            bestDist = d;
            bestAnchorId = r.id;
          }
        }
      }
      onChangeHarmonies?.(
        harmonies.map((h) =>
          h.id === drag.harmonyId
            ? { ...h, x: targetX, y: targetY, anchorNoteId: bestAnchorId }
            : h
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'lyric-band') {
      const dyRaw = Math.round(pt.y - drag.startY);
      if (Math.abs(dyRaw) < 1 && !drag.didMove) return;
      const minBandH = 18;
      const nextBands: Record<string, LyricSearchBand> = { ...lyricSearchBands };

      for (const [sysId, orig] of Object.entries(drag.origById)) {
        const sys = systems.find((s) => s.id === sysId);
        if (!sys) continue;
        const minTopY = Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 1);
        const maxBottomY = Math.max(minTopY + minBandH, imageHeight - 4);
        let nextTop = orig.topY;
        let nextBottom = orig.bottomY;
        let appliedDy = 0;

        if (drag.mode === 'move') {
          const bandH = Math.max(minBandH, orig.bottomY - orig.topY);
          nextTop = Math.max(minTopY, Math.min(maxBottomY - bandH, orig.topY + dyRaw));
          nextBottom = nextTop + bandH;
          appliedDy = Math.round(nextTop - orig.topY);
        } else if (drag.mode === 'top') {
          nextTop = Math.max(minTopY, Math.min(orig.bottomY - minBandH, orig.topY + dyRaw));
        } else {
          nextBottom = Math.max(orig.topY + minBandH, Math.min(maxBottomY, orig.bottomY + dyRaw));
        }

        const nextRows = (orig.rows ?? []).map((row) => {
          const rowH = Math.max(12, row.yBottom - row.yTop);
          const rawTop = drag.mode === 'move' ? row.yTop + appliedDy : row.yTop;
          const clampedTop = Math.max(
            nextTop + 1,
            Math.min(Math.max(nextTop + 1, nextBottom - rowH - 1), rawTop)
          );
          return {
            ...row,
            yTop: Math.round(clampedTop),
            yBottom: Math.round(Math.min(nextBottom - 1, clampedTop + rowH)),
          };
        });

        nextBands[sysId] = {
          topY: Math.round(nextTop),
          bottomY: Math.round(nextBottom),
          ...(orig.rows ? { rows: nextRows } : {}),
        };
      }

      onChangeLyricSearchBands?.(nextBands);
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'lyric-row') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const dy = Math.round(pt.y - drag.startY);
      if (Math.abs(dy) < 1 && !drag.didMove) return;
      const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
      const staffBot = Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 1);
      const dragSet = new Set(drag.dragRowIds.length > 0 ? drag.dragRowIds : [drag.rowId]);
      const movingRows = drag.origRows.filter((r) => dragSet.has(r.id));
      if (movingRows.length === 0) return;
      const existingBand = lyricSearchBands[sys.id];
      const minY = existingBand ? Math.min(existingBand.topY + 1, staffBot) : staffBot;
      const minMovingTop = Math.min(...movingRows.map((r) => r.yTop));
      const maxMovingBottom = Math.max(...movingRows.map((r) => r.yBottom));
      const maxBottomY = existingBand
        ? Math.max(existingBand.bottomY - 1, maxMovingBottom)
        : Math.max(maxMovingBottom, imageHeight - 4);
      const appliedDy = Math.round(
        Math.max(minY - minMovingTop, Math.min(maxBottomY - maxMovingBottom, dy))
      );
      const nextRows = drag.origRows.map((row) => {
        if (!dragSet.has(row.id)) return row;
        const h = Math.max(14, row.yBottom - row.yTop);
        const yTop = Math.round(row.yTop + appliedDy);
        return { ...row, yTop, yBottom: yTop + h };
      });
      const updatedTopById = new Map(nextRows.map((r) => [r.id, r.yTop]));
      const nextMinTop = Math.min(...nextRows.map((r) => r.yTop));
      const nextMaxBottom = Math.max(...nextRows.map((r) => r.yBottom));
      const curTop = existingBand?.topY ?? Math.round(staffBot + g.lineGap * 0.45);
      const curBot = existingBand?.bottomY ?? Math.max(curTop + 28, nextMaxBottom + 2);
      onChangeLyricSearchBands?.({
        ...lyricSearchBands,
        [sys.id]: {
          topY: Math.min(curTop, nextMinTop - 2),
          bottomY: Math.max(curBot, nextMaxBottom + 2),
          rows: nextRows,
        },
      });
      if (lyrics.some((ly) => ly.rowId && dragSet.has(ly.rowId))) {
        onChangeLyrics?.(
          lyrics.map((ly) =>
            ly.rowId && updatedTopById.has(ly.rowId)
              ? { ...ly, y: updatedTopById.get(ly.rowId)! }
              : ly
          )
        );
      }
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'lyric') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetX = Math.round(
        Math.max(sys.leftX + 4, Math.min(sys.rightX - Math.max(12, drag.origWidth), pt.x + drag.offsetX))
      );
      const cx = targetX + drag.origWidth / 2;
      const g = getSystemGeometryAtX(sys, cx);
      const minY = Math.round(g.bottomY + 2);
      const maxY = Math.max(minY, imageHeight - 16);
      const targetY = Math.round(Math.max(minY, Math.min(maxY, pt.y + drag.offsetY)));
      if (Math.abs(targetX - drag.origX) < 1 && Math.abs(targetY - drag.origY) < 1 && !drag.didMove) {
        return;
      }
      let bestAnchorId: string | undefined;
      let bestDist = g.lineGap * 5.5;
      for (const nh of noteheads) {
        if (nh.systemId !== sys.id) continue;
        const d = Math.abs(nh.x - cx);
        if (d < bestDist) {
          bestDist = d;
          bestAnchorId = nh.id;
        }
      }
      onChangeLyrics?.(
        lyrics.map((ly) =>
          ly.id === drag.lyricId
            ? { ...ly, x: targetX, y: targetY, anchorNoteId: bestAnchorId }
            : ly
        )
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'keybox') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const leadOrig = drag.origById[drag.systemId];
      if (!leadOrig) return;
      const targetLeadX = pt.x + drag.offsetX;
      const clampedLeadX = Math.round(
        Math.max(sys.leftX + 4, Math.min(sys.rightX - leadOrig.width - 4, targetLeadX))
      );
      const dx = clampedLeadX - drag.origX;
      if (Math.abs(dx) < 1 && !drag.didMove) return;
      onChangeKeyBoxes?.(
        keyBoxes.map((kb) => {
          const orig = drag.origById[kb.systemId];
          if (!orig) return kb;
          const kSys = systems.find((s) => s.id === orig.systemId);
          if (!kSys) return kb;
          const nextX = Math.round(
            Math.max(kSys.leftX + 4, Math.min(kSys.rightX - orig.width - 4, orig.x + dx))
          );
          const nextEndX = Math.round(nextX + orig.width);
          const g = getSystemGeometryAtX(kSys, (nextX + nextEndX) / 2);
          return {
            ...kb,
            x: nextX,
            endX: nextEndX,
            yTop: Math.round(g.topY + orig.padTop),
            yBottom: Math.round(g.bottomY + orig.padBottom),
          };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'keybox-edge') {
      const sys = systems.find((s) => s.id === drag.systemId);
      const kb = keyBoxes.find((k) => k.systemId === drag.systemId);
      if (!sys || !kb) return;
      const g = getSystemGeometryAtX(sys, sys.leftX).lineGap;
      const minBoxW = (kb.fifths ?? keyFifths) === 0 ? 6 : 12;
      const firstBarX =
        barlines
          .filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 3)
          .sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
      onChangeKeyBoxes?.(
        keyBoxes.map((item) => {
          if (item.systemId !== drag.systemId) return item;
          if (drag.edge === 'left') {
            const minX = Math.max(4, Math.round(sys.leftX + 4));
            const maxX = Math.max(minX, item.endX - minBoxW);
            return { ...item, x: Math.round(Math.max(minX, Math.min(maxX, pt.x))) };
          }
          const minEndX = item.x + minBoxW;
          const maxEndX = Math.max(minEndX, Math.round(firstBarX - 2));
          return { ...item, endX: Math.round(Math.max(minEndX, Math.min(maxEndX, pt.x))) };
        })
      );
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'timesig-edge') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const minTsW = 14;
      const nextList = resolvedTimeSignatureEntries.map(({ sysId, ts }) => {
        if (sysId !== drag.systemId) return ts.systemId ? ts : { ...ts, systemId: sysId };
        let left = drag.origLeft;
        let right = drag.origRight;
        if (drag.edge === 'left') {
          left = Math.round(Math.max(sys.leftX + 4, Math.min(right - minTsW, pt.x)));
        } else {
          right = Math.round(Math.min(sys.rightX - 4, Math.max(left + minTsW, pt.x)));
        }
        const nextWidth = Math.max(minTsW, Math.round(right - left));
        const nextX = Math.round((left + right) / 2);
        return { ...ts, systemId: sysId, x: nextX, width: nextWidth };
      });
      const nextPrimary =
        nextList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ?? nextList[0];
      onChangeTimeSignatures?.(nextList, nextPrimary);
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
      return;
    }

    if (drag.kind === 'timesig') {
      const sys = systems.find((s) => s.id === drag.systemId);
      if (!sys) return;
      const targetLeadX = pt.x + drag.offsetX;
      const clampedLeadX = Math.round(Math.max(sys.leftX + 4, Math.min(sys.rightX - 4, targetLeadX)));
      const dx = clampedLeadX - drag.origX;
      if (Math.abs(dx) < 1 && !drag.didMove) return;
      const nextList = resolvedTimeSignatureEntries.map(({ sysId, ts }) => {
        const orig = drag.origById[sysId];
        if (!orig) return ts.systemId ? ts : { ...ts, systemId: sysId };
        const tSys = systems.find((s) => s.id === orig.systemId);
        if (!tSys) return ts;
        const nextX = Math.round(Math.max(tSys.leftX + 4, Math.min(tSys.rightX - 4, orig.x + dx)));
        const g = getSystemGeometryAtX(tSys, nextX);
        return {
          ...ts,
          systemId: sysId,
          x: nextX,
          yTop: Math.round(g.topY + orig.padTop),
          yBottom: Math.round(g.bottomY + orig.padBottom),
        };
      });
      const nextPrimary =
        nextList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ?? nextList[0];
      onChangeTimeSignatures?.(nextList, nextPrimary);
      if (!drag.didMove) setDrag({ ...drag, didMove: true });
    }
  };

  const handlePointerUp = () => {
    if (drag?.kind === 'zoom-box') {
      if (svgRef.current && svgRef.current.hasPointerCapture(drag.pointerId)) {
        svgRef.current.releasePointerCapture(drag.pointerId);
      }
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);
      const vp = viewportRef.current;
      if (drag.didMove && vp) {
        const minX = Math.min(drag.startX, drag.currX);
        const minY = Math.min(drag.startY, drag.currY);
        const boxW = Math.max(8, Math.abs(drag.currX - drag.startX));
        const boxH = Math.max(8, Math.abs(drag.currY - drag.startY));
        const targetZoom = Math.max(
          0.15,
          Math.min(4.0, Math.min((vp.clientWidth - 24) / boxW, (vp.clientHeight - 24) / boxH))
        );
        pendingZoomCenterRef.current = { x: minX + boxW / 2, y: minY + boxH / 2 };
        setZoomMode('custom');
        setCustomZoom(Number(targetZoom.toFixed(3)));
      } else {
        const next = Math.max(0.15, Math.min(4.0, Number((clampedZoomRef.current * 1.35).toFixed(3))));
        pendingZoomCenterRef.current = { x: drag.startX, y: drag.startY };
        setZoomMode('custom');
        setCustomZoom(next);
      }
      setDrag(null);
      onChangeToolMode(prevToolModeRef.current === 'zoom' ? 'select' : prevToolModeRef.current);
      return;
    }
    if (drag?.kind === 'marquee') {
      if (svgRef.current && svgRef.current.hasPointerCapture(drag.pointerId)) {
        svgRef.current.releasePointerCapture(drag.pointerId);
      }
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);
      if (drag.didMove) {
        const rect: MarqueeRect = {
          minX: Math.min(drag.startX, drag.currX),
          minY: Math.min(drag.startY, drag.currY),
          maxX: Math.max(drag.startX, drag.currX),
          maxY: Math.max(drag.startY, drag.currY),
        };
        onSelectMarquee?.(getMarqueeMatches(rect), { additive: drag.ctrlKey });
      } else {
        handleShiftClickHit(drag.startX, drag.startY, drag.ctrlKey);
      }
      setDrag(null);
      return;
    }
    if (drag?.kind === 'draw-system') {
      const lx = Math.round(Math.min(drag.startX, drag.currX));
      const rx = Math.round(Math.max(drag.startX, drag.currX));
      const vertDrag = Math.abs(drag.currY - drag.startY);
      const repHeight =
        systems.length > 0
          ? (() => {
              const hs = systems
                .map((s) =>
                  Math.max(24, (s.leftBottomY - s.leftTopY + (s.rightBottomY - s.rightTopY)) / 2)
                )
                .sort((a, b) => a - b);
              return Math.round(hs[Math.floor(hs.length / 2)]);
            })()
          : Math.min(96, Math.max(36, Math.round(imageHeight * 0.032)));
      const useRepHeight = vertDrag < 18;
      const midY = Math.round(useRepHeight ? drag.startY : (drag.startY + drag.currY) / 2);
      const spanY = useRepHeight ? repHeight : Math.max(36, Math.round(vertDrag));
      if (rx - lx >= 40) {
        onAddSystemAtRect(lx, rx, Math.round(midY - spanY / 2), Math.round(midY + spanY / 2));
      }
    } else if (drag?.kind === 'draw-arc') {
      if (drag.hoverEndNoteId) {
        onAddArcBetween?.(drag.startNoteId, drag.hoverEndNoteId);
      } else if (!drag.didMove) {
        onAddArcBetween?.(drag.startNoteId, null);
      }
    } else if (drag) {
      if (drag.kind === 'sys-move' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectSystem(drag.systemId);
      } else if (drag.kind === 'sys-move' && drag.didMove) {
        const normalized = normalizeAccoladeSystems(systems);
        const changed = normalized.some((n, idx) => {
          const cur = systems[idx];
          return (
            !cur ||
            n.accoladeIndex !== cur.accoladeIndex ||
            n.trackIndex !== cur.trackIndex ||
            n.staffGroupType !== cur.staffGroupType ||
            n.grandStaffGroupId !== cur.grandStaffGroupId ||
            n.partName !== cur.partName
          );
        });
        if (changed) onChangeSystems(normalized);
      } else if (drag.kind === 'barline' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectBarline(drag.barlineId);
      } else if (drag.kind === 'clef' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectClef?.(drag.systemId);
      } else if (drag.kind === 'keybox' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectKeyBox?.(drag.systemId);
      } else if (drag.kind === 'timesig' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectTimeSignature?.(drag.systemId);
      } else if (drag.kind === 'notehead' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectNotehead(drag.noteheadId);
      } else if (drag.kind === 'rest' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectRest(drag.restId);
      } else if (drag.kind === 'lyric-row' && !drag.didMove && drag.collapseOnNoMove) {
        onSelectLyricRow?.(drag.rowId);
      }
      onInteractionEnd?.();
      if (drag.kind === 'lyric-band' && drag.didMove && drag.mode !== 'move') {
        onResizeLyricBandEnd?.(Object.keys(drag.origById));
      }
    }
    setDrag(null);
  };

  const startHandleDrag = (e: React.PointerEvent, target: DragTarget) => {
    if (isLocked || toolMode === 'pan' || toolMode === 'erase') return;
    e.stopPropagation();
    onInteractionStart?.();
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag(target);
  };

  // Compute measure beat checks (per active voice!) for Steps 8-10 (omrStep 7-9), Control (12), and Time Signature (5) when notes/rests exist
  const measureBadges = React.useMemo(() => {
    const shouldShow =
      isControlMode ||
      activeStep === 7 ||
      activeStep === 8 ||
      activeStep === 9 ||
      (activeStep === 5 && (noteheads.length > 0 || rests.length > 0));
    if (!shouldShow) {
      return [];
    }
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
    return analysis.measures.map((m) => ({
      x: m.missingSegment ? Math.max(m.startX, m.endX - 38) : m.midX,
      y: m.badgeY,
      hasVoice2: m.hasVoice2,
      v1: m.voice1Beats,
      v2: m.voice2Beats,
      expectedBeats: m.expectedBeats,
      ok: m.ok,
      isPickup: m.isPickup,
      missingSegment: Boolean(m.missingSegment),
    }));
  }, [
    activeStep,
    systems,
    barlines,
    noteheads,
    rests,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
  ]);

  const isEraseMode = !isLocked && toolMode === 'erase';

  const supportsEraseTool =
    !isLocked &&
    (activeStep === 1 ||
      activeStep === 2 ||
      activeStep === 4 ||
      activeStep === 5 ||
      activeStep === 6 ||
      activeStep === 7 ||
      activeStep === 8 ||
      activeStep === 9 ||
      activeStep === 10 ||
      activeStep === 11 ||
      activeStep === 12 ||
      isEditingLyricBands ||
      isEditingHarmonyBands);

  const supportsAddTool =
    !isLocked &&
    (!isLyricsMode || isEditingLyricBands) &&
    (activeStep === 1 ||
      activeStep === 2 ||
      activeStep === 4 ||
      activeStep === 5 ||
      activeStep === 6 ||
      activeStep === 7 ||
      activeStep === 8 ||
      activeStep === 9 ||
      activeStep === 10 ||
      activeStep === 11 ||
      (isControlMode && controlInputMode !== 'clef') ||
      isEditingLyricBands ||
      isEditingHarmonyBands);

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 h-full bg-white flex flex-col overflow-hidden"
    >
      {/* Canvas Toolbar */}
      <div className="min-h-12 px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <span className="font-medium text-slate-800 whitespace-nowrap">
            {uiLanguage === 'de' ? 'Überlagerungs-Editor' : 'Overlay Editor'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums font-mono whitespace-nowrap">
            {imageWidth}×{imageHeight} px
          </span>
          {toolMode === 'pan' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-800 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                <Hand className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                <span>{wt.canvasDragHint}</span>
              </span>
            </>
          )}
          {!isLocked && toolMode !== 'pan' && toolMode !== 'erase' && isMarqueeStep && isShiftPressed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-blue-700 font-medium whitespace-nowrap">
                {isEditingLyricBands
                  ? uiLanguage === 'de'
                    ? 'Umschalt + Ziehen: Textbereiche mehrfach auswählen'
                    : 'Shift + Drag: Multi-select lyric bands'
                  : uiLanguage === 'de'
                    ? 'Umschalt + Ziehen: Auswahlrahmen'
                    : 'Shift + Drag: Selection box'}
              </span>
            </>
          )}
          {(isEditingLyricBands || isEditingHarmonyBands) && !isShiftPressed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-800 font-medium whitespace-nowrap">
                {isEditingHarmonyBands
                  ? uiLanguage === 'de'
                    ? 'Suchbereich-Modus (Akkorde gesperrt)'
                    : 'Search band mode (chords locked)'
                  : uiLanguage === 'de'
                    ? 'Suchbereich-Modus (Elemente gesperrt)'
                    : 'Search band mode (items locked)'}
              </span>
            </>
          )}
          {isEraseMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-red-700 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {uiLanguage === 'de'
                    ? activeStep === 1
                      ? 'Notenzeile anklicken, um sie zu löschen'
                      : activeStep === 2
                        ? 'Taktstrich anklicken, um ihn zu löschen'
                        : activeStep === 4
                          ? 'Tonart-Rahmen anklicken, um ihn zu entfernen (0 Vz.)'
                          : activeStep === 5
                            ? 'Taktangabe anklicken, um sie zu entfernen'
                            : activeStep === 6
                              ? 'Note anklicken, um sie zu löschen'
                              : activeStep === 7
                                ? 'Notenhals entfernen (Klick)'
                                : activeStep === 8
                                  ? 'Notenkopf anklicken, um Punktierung zu entfernen'
                                  : activeStep === 9
                                    ? 'Pause anklicken, um sie zu löschen'
                                    : activeStep === 10
                                      ? 'Bogen anklicken, um ihn zu löschen'
                                      : isEditingHarmonyBands
                                        ? 'Akkord-Suchbereich anklicken, um ihn zu entfernen'
                                        : isHarmonyMode
                                          ? 'Akkordsymbol anklicken, um es zu löschen'
                                          : isEditingLyricBands
                                            ? 'Textbereich anklicken, um ihn zu entfernen'
                                            : isLyricsMode
                                              ? 'Zelle anklicken, um Text zu leeren'
                                              : activeStep === 11
                                                ? 'Notenkopf anklicken, um Vorzeichen zu entfernen'
                                                : 'Note oder Pause anklicken, um sie zu löschen'
                    : activeStep === 1
                      ? 'Click a staff to delete it'
                      : activeStep === 2
                        ? 'Click a barline to delete it'
                        : activeStep === 4
                          ? 'Click a key signature box to remove it (0 acc.)'
                          : activeStep === 5
                            ? 'Click a time signature to remove it'
                            : activeStep === 6
                              ? 'Click a note to delete it'
                              : activeStep === 7
                                ? 'Click a notehead to remove its stem'
                                : activeStep === 8
                                  ? 'Click a notehead to remove dots'
                                  : activeStep === 9
                                    ? 'Click a rest to delete it'
                                    : activeStep === 10
                                      ? 'Click an arc to delete it'
                                      : isEditingHarmonyBands
                                        ? 'Click a chord search band to remove it'
                                        : isHarmonyMode
                                          ? 'Click a chord symbol to delete it'
                                          : isEditingLyricBands
                                            ? 'Click a lyric band to remove it'
                                            : isLyricsMode
                                              ? 'Click a cell to clear its text'
                                              : activeStep === 11
                                                ? 'Click a notehead to remove its accidental'
                                                : 'Click a note or rest to delete it'}
                </span>
              </span>
            </>
          )}
          {!isLocked && toolMode === 'add' && !isShiftPressed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-violet-700 font-medium">
                {uiLanguage === 'de'
                  ? activeStep === 1
                    ? 'Auf Vorlage ziehen, um neue Notenzeile zu zeichnen'
                    : activeStep === 2
                      ? 'Auf eine Notenzeile klicken, um Taktstrich zu setzen'
                      : activeStep === 4
                        ? 'Auf eine Notenzeile ohne Tonart-Rahmen klicken, um einen hinzuzufügen'
                        : activeStep === 6
                          ? 'Auf eine Notenzeile klicken, um Note zu setzen'
                          : activeStep === 7
                            ? 'Auf einen Notenkopf klicken, um Notenhals/Fähnchen anzuwenden'
                            : activeStep === 8
                              ? 'Auf einen Notenkopf klicken, um Punktierung anzuwenden'
                              : activeStep === 9
                                ? 'Auf eine Notenzeile klicken, um Pause zu setzen'
                                : activeStep === 10
                                  ? 'Klick auf Note: Bogen zur nächsten · Ziehen: Bindebogen über mehrere Noten'
                                  : isEditingHarmonyBands
                                    ? 'Über eine Notenzeile ohne Suchbereich klicken, um ihn hinzuzufügen'
                                    : isHarmonyMode
                                      ? 'Auf Notenzeile oder Note klicken, um Akkordsymbol zu setzen (Doppelklick zum Bearbeiten)'
                                      : isEditingLyricBands
                                        ? 'Auf eine Notenzeile ohne Textbereich klicken, um einen Textbereich hinzuzufügen'
                                        : isControlMode
                                          ? controlInputMode === 'rest'
                                            ? 'Auf eine Notenzeile klicken, um Pause zu setzen'
                                            : controlInputMode === 'arc'
                                              ? 'Klick auf Note: Bogen zur nächsten · Ziehen: Bindebogen über mehrere Noten'
                                              : controlInputMode === 'key'
                                                ? 'Auf eine Notenzeile ohne Tonart-Rahmen klicken, um ihn hinzuzufügen'
                                                : controlInputMode === 'accidental'
                                                  ? 'Auf einen Notenkopf klicken, um Vorzeichen anzuwenden'
                                                  : controlInputMode === 'harmony'
                                                    ? 'Auf Notenzeile oder Note klicken, um Akkordsymbol zu setzen'
                                                    : 'Auf eine Notenzeile klicken, um Note zu setzen'
                                          : 'Auf einen Notenkopf klicken, um Vorzeichen anzuwenden'
                  : activeStep === 1
                    ? 'Drag on the page to draw a new staff'
                    : activeStep === 2
                      ? 'Click on a staff to add a barline'
                      : activeStep === 4
                        ? 'Click a staff without a key box to add one'
                        : activeStep === 6
                          ? 'Click on a staff to add a note'
                          : activeStep === 7
                            ? 'Click a notehead to apply stem/flag'
                            : activeStep === 8
                              ? 'Click a notehead to apply dot'
                              : activeStep === 9
                                ? 'Click on a staff to add a rest'
                                : activeStep === 10
                                  ? 'Click a note: arc to next · Drag: slur across notes'
                                  : isEditingHarmonyBands
                                    ? 'Click above a staff without a search band to add one'
                                    : isHarmonyMode
                                      ? 'Click above a staff to place a chord symbol (double-click to edit)'
                                      : isEditingLyricBands
                                        ? 'Click below a staff without a lyric band to add one'
                                        : isControlMode
                                          ? controlInputMode === 'rest'
                                            ? 'Click on a staff to add a rest'
                                            : controlInputMode === 'arc'
                                              ? 'Click a note: arc to next · Drag: slur across notes'
                                              : controlInputMode === 'key'
                                                ? 'Click a staff without a key box to add one'
                                                : controlInputMode === 'accidental'
                                                  ? 'Click a notehead to apply an accidental'
                                                  : controlInputMode === 'harmony'
                                                    ? 'Click above a staff or note to place a chord symbol'
                                                    : 'Click on a staff to add a note'
                                          : 'Click a notehead to apply an accidental'}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Icon-only Undo / Redo Buttons */}
          <div className="flex items-center gap-0.5 border border-slate-200 bg-white rounded-md p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={wt.undoTitle}
              aria-label={wt.undoAria}
              className="p-1 text-slate-700 hover:text-slate-900 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent rounded cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title={wt.redoTitle}
              aria-label={wt.redoAria}
              className="p-1 text-slate-700 hover:text-slate-900 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent rounded cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap" title={wt.opacity}>
            <span>{wt.opacity}</span>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={overlayOpacity}
              title={wt.opacity}
              onChange={(e) => setOverlayOpacity(Number(e.target.value))}
              className="w-16 accent-blue-700"
            />
          </label>

          {/* Fit Mode Toggle Icons */}
          <div
            className="flex items-center gap-0.5 border border-slate-200 bg-white rounded-md p-0.5"
            role="group"
            aria-label={wt.pageFitAria}
          >
            <button
              type="button"
              onClick={() => setZoomMode('fit-page')}
              aria-pressed={zoomMode === 'fit-page'}
              title={wt.fitPage}
              aria-label={wt.fitPage}
              className={`p-1 rounded cursor-pointer transition-colors ${
                zoomMode === 'fit-page'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit-width')}
              aria-pressed={zoomMode === 'fit-width'}
              title={wt.fitWidth}
              aria-label={wt.fitWidth}
              className={`p-1 rounded cursor-pointer transition-colors ${
                zoomMode === 'fit-width'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <MoveHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit-height')}
              aria-pressed={zoomMode === 'fit-height'}
              title={wt.fitHeight}
              aria-label={wt.fitHeight}
              className={`p-1 rounded cursor-pointer transition-colors ${
                zoomMode === 'fit-height'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <MoveVertical className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5 border border-slate-200 bg-white rounded-md p-0.5">
            <button
              type="button"
              onClick={() => adjustZoomBy(1 / 1.15)}
              title={wt.zoomOut}
              aria-label={wt.zoomOut}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomMode('custom');
                setCustomZoom(1);
              }}
              title={wt.zoomReset100}
              className="text-xs font-mono tabular-nums px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 rounded min-w-[3rem] text-center cursor-pointer"
            >
              {Math.round(clampedZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoomBy(1.15)}
              title={wt.zoomIn}
              aria-label={wt.zoomIn}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeToolMode(
                  toolMode === 'zoom'
                    ? prevToolModeRef.current === 'zoom'
                      ? 'select'
                      : prevToolModeRef.current
                    : 'zoom'
                )
              }
              aria-pressed={toolMode === 'zoom'}
              title={wt.zoomBox}
              aria-label={wt.zoomBox}
              className={`p-1 rounded cursor-pointer transition-colors ${
                toolMode === 'zoom'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <ScanSearch className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit-page')}
              title={wt.zoomResetFitTitle}
              aria-label={wt.zoomResetFitAria}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Icon-only Tool Mode Group (Select / Add / Erase / Pan) */}
          <div
            className="flex items-center gap-0.5 border border-slate-200 bg-white rounded-md p-0.5"
            role="group"
            aria-label={wt.toolSelectAria}
          >
            <button
              type="button"
              onClick={() => onChangeToolMode('select')}
              aria-pressed={toolMode === 'select'}
              title={
                activeStep <= 6 || activeStep === 9 || activeStep === 12
                  ? uiLanguage === 'de'
                    ? 'Auswählen & Verschieben (V)'
                    : 'Select & Move (V)'
                  : uiLanguage === 'de'
                    ? 'Auswählen (V)'
                    : 'Select (V)'
              }
              aria-label={
                activeStep <= 6 || activeStep === 9 || activeStep === 12
                  ? uiLanguage === 'de'
                    ? 'Auswählen & Verschieben'
                    : 'Select & Move'
                  : uiLanguage === 'de'
                    ? 'Auswählen'
                    : 'Select'
              }
              className={`p-1 rounded cursor-pointer transition-colors ${
                toolMode === 'select'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {supportsAddTool && (
              <button
                type="button"
                onClick={() => onChangeToolMode('add')}
                aria-pressed={toolMode === 'add'}
                title={`${
                  uiLanguage === 'de'
                    ? activeStep === 1
                      ? 'Zeile zeichnen'
                      : activeStep === 2
                        ? 'Taktstrich setzen'
                        : activeStep === 4
                          ? 'Tonart-Rahmen hinzufügen'
                          : activeStep === 6
                            ? 'Note ergänzen'
                            : activeStep === 7
                              ? 'Notenhals auf Klick zuweisen'
                              : activeStep === 8
                                ? 'Punktierung auf Klick zuweisen'
                                : activeStep === 9
                                  ? 'Pause ergänzen'
                                  : activeStep === 10
                                    ? 'Bogen zwischen zwei Noten setzen'
                                    : isEditingHarmonyBands
                                      ? 'Akkord-Suchbereich hinzufügen'
                                      : isHarmonyMode
                                        ? 'Akkordsymbol setzen'
                                        : isEditingLyricBands
                                          ? 'Textbereich hinzufügen'
                                          : isLyricsMode
                                            ? 'Silbe setzen'
                                            : isControlMode
                                              ? controlInputMode === 'rest'
                                                ? 'Pause ergänzen'
                                                : controlInputMode === 'arc'
                                                  ? 'Bogen zwischen zwei Noten setzen'
                                                  : controlInputMode === 'key'
                                                    ? 'Tonart-Rahmen hinzufügen'
                                                    : controlInputMode === 'accidental'
                                                      ? 'Vorzeichen auf Klick zuweisen'
                                                      : controlInputMode === 'harmony'
                                                        ? 'Akkordsymbol setzen'
                                                        : 'Note ergänzen'
                                              : 'Vorzeichen auf Klick zuweisen'
                    : activeStep === 1
                      ? 'Draw staff'
                      : activeStep === 2
                        ? 'Add barline'
                        : activeStep === 4
                          ? 'Add key signature box'
                          : activeStep === 6
                            ? 'Add note'
                            : activeStep === 7
                              ? 'Apply stem/flag on click'
                              : activeStep === 8
                                ? 'Apply dot on click'
                                : activeStep === 9
                                  ? 'Add rest'
                                  : activeStep === 10
                                    ? 'Add tie/slur between two notes'
                                    : isEditingHarmonyBands
                                      ? 'Add chord search band'
                                      : isHarmonyMode
                                        ? 'Place chord symbol'
                                        : isEditingLyricBands
                                          ? 'Add lyric search band'
                                          : isLyricsMode
                                            ? 'Add syllable'
                                            : isControlMode
                                              ? controlInputMode === 'rest'
                                                ? 'Add rest'
                                                : controlInputMode === 'arc'
                                                  ? 'Add tie/slur between two notes'
                                                  : controlInputMode === 'key'
                                                    ? 'Add key signature box'
                                                    : controlInputMode === 'accidental'
                                                      ? 'Apply accidental on click'
                                                      : controlInputMode === 'harmony'
                                                        ? 'Place chord symbol'
                                                        : 'Add note'
                                              : 'Apply accidental on click'
                } (+)`}
                aria-label={wt.inputModeAria}
                className={`p-1 rounded cursor-pointer transition-colors ${
                  toolMode === 'add'
                    ? 'bg-violet-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {supportsEraseTool && (
              <button
                type="button"
                onClick={() => onChangeToolMode('erase')}
                aria-pressed={toolMode === 'erase'}
                title={`${
                  uiLanguage === 'de'
                    ? isEditingHarmonyBands
                      ? 'Lösch-Werkzeug (Klick auf Akkord-Suchbereich entfernt ihn)'
                      : isHarmonyMode
                        ? 'Lösch-Werkzeug (Klick auf Akkordsymbol löscht es)'
                        : isEditingLyricBands
                          ? 'Lösch-Werkzeug (Klick auf Textbereich entfernt ihn)'
                          : isLyricsMode
                            ? 'Lösch-Werkzeug (Klick auf Silbe löscht sie)'
                            : activeStep === 4
                              ? 'Lösch-Werkzeug (Klick auf Tonart-Rahmen entfernt ihn, 0 Vz.)'
                              : activeStep === 8
                                ? 'Lösch-Werkzeug (Klick auf Notenkopf entfernt Punktierung)'
                                : activeStep === 11
                                  ? 'Lösch-Werkzeug (Klick auf Notenkopf entfernt Vorzeichen)'
                                  : 'Lösch-Werkzeug (Element anklicken zum Löschen)'
                    : isEditingHarmonyBands
                      ? 'Eraser tool (click a chord search band to remove it)'
                      : isHarmonyMode
                        ? 'Eraser tool (click a chord symbol to delete it)'
                        : isEditingLyricBands
                          ? 'Eraser tool (click a lyric search band to remove it)'
                          : isLyricsMode
                            ? 'Eraser tool (click a syllable to clear it)'
                            : activeStep === 4
                              ? 'Eraser tool (click a key box to remove it, 0 acc.)'
                              : activeStep === 8
                                ? 'Eraser tool (click a notehead to remove dots)'
                                : activeStep === 11
                                  ? 'Eraser tool (click a notehead to remove accidental)'
                                  : 'Eraser tool (click element to delete)'
                } (D)`}
                aria-label={wt.eraserToolAria}
                className={`p-1 rounded cursor-pointer transition-colors ${
                  toolMode === 'erase'
                    ? 'bg-red-700 text-white'
                    : 'text-slate-600 hover:text-red-700 hover:bg-red-50'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeToolMode('pan')}
              aria-pressed={toolMode === 'pan'}
              title={wt.panTool}
              aria-label={wt.panTool}
              className={`p-1 rounded cursor-pointer transition-colors ${
                toolMode === 'pan'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Hand className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Icon-only Delete Selected Action */}
          {supportsEraseTool && onDeleteSelected && (
            <button
              type="button"
              disabled={!canDeleteSelected}
              onClick={onDeleteSelected}
              title={
                selectedDeleteCount > 1
                  ? `${deleteSelectedLabel} (${selectedDeleteCount}) (${uiLanguage === 'de' ? 'Entf / Rücktaste' : 'Del / Backspace'})`
                  : `${deleteSelectedLabel} (${uiLanguage === 'de' ? 'Entf / Rücktaste' : 'Del / Backspace'})`
              }
              aria-label={
                selectedDeleteCount > 1
                  ? `${deleteSelectedLabel} (${selectedDeleteCount})`
                  : deleteSelectedLabel
              }
              className="p-1.5 border border-red-200 bg-white text-red-700 hover:bg-red-50 hover:border-red-300 disabled:border-slate-200 disabled:text-slate-300 disabled:bg-white rounded-md cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Expand Side Panel Toggle (shown ONLY when panel is collapsed) */}
          {onToggleFullscreenPanel && !isFullscreenPanelOpen && (
            <button
              type="button"
              onClick={onToggleFullscreenPanel}
              aria-pressed={false}
              title={`${wt.expandPanel} (^)`}
              aria-label={wt.expandPanel}
              className="p-1.5 border rounded-md cursor-pointer transition-colors bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Sheet + SVG Overlay Viewport */}
      <div
        ref={viewportRef}
        onPointerDownCapture={handleViewportPointerDownCapture}
        onPointerMoveCapture={handleViewportPointerMoveCapture}
        onPointerUpCapture={handleViewportPointerEndCapture}
        onPointerCancelCapture={handleViewportPointerEndCapture}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        className={`relative flex-1 min-h-0 overflow-auto bg-slate-100 p-3 ${
          panDrag
            ? 'cursor-grabbing select-none touch-none'
            : toolMode === 'pan'
              ? 'cursor-grab select-none touch-none'
              : 'touch-pan-x touch-pan-y'
        }`}
      >
        <div
          ref={canvasBoxRef}
          className="relative mx-auto bg-white shadow-sm border border-slate-300 select-none shrink-0 touch-none"
          style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
        >
          <img
            src={normalizedPngDataUrl}
            alt="Normalisierte Notenvorlage"
            draggable={false}
            className="block w-full h-full pointer-events-none"
          />

          <svg
            ref={svgRef}
            viewBox={`0 0 ${imageWidth} ${imageHeight}`}
            onPointerDownCapture={handleSvgPointerDownCapture}
            onClickCapture={handleSvgClickCapture}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => setHoverPt(null)}
            className={`absolute inset-0 w-full h-full touch-none ${
              toolMode === 'pan'
                ? 'pointer-events-none'
                : toolMode === 'zoom'
                  ? 'cursor-zoom-in'
                  : !isLocked && ((toolMode === 'add') || (toolMode === 'erase') || (isMarqueeStep && isShiftPressed) || drag?.kind === 'marquee')
                    ? 'cursor-crosshair'
                    : 'cursor-default'
            }`}
            style={{ opacity: overlayOpacity }}
          >
            <rect
              data-bg="true"
              x={0}
              y={0}
              width={imageWidth}
              height={imageHeight}
              fill="transparent"
            />

            {/* STEP 1 OVERLAY: Accolade Brackets & Grand-Staff Braces */}
            {(() => {
              const accGroups = new Map<number, typeof systems>();
              systems.forEach((s, idx) => {
                const aIdx = s.accoladeIndex ?? idx + 1;
                const list = accGroups.get(aIdx) ?? [];
                list.push(s);
                accGroups.set(aIdx, list);
              });

              const grandGroups = new Map<string, typeof systems>();
              systems.forEach((s) => {
                if (s.grandStaffGroupId) {
                  const list = grandGroups.get(s.grandStaffGroupId) ?? [];
                  list.push(s);
                  grandGroups.set(s.grandStaffGroupId, list);
                }
              });

              const basePal = getLayerPalette(1, false);
              const strokeCol = activeStep === 1 ? basePal.stroke : '#2563eb';
              const braceOpacity = activeStep === 1 ? 0.92 : basePal.opacity;
              const interactiveGroup =
                activeStep === 1 && !isLocked && toolMode !== 'add' && !isEraseMode;

              const handleGroupPointerDown = (
                e: React.PointerEvent,
                groupSystems: GuidedStaffSystem[]
              ) => {
                if (!interactiveGroup || groupSystems.length === 0) return;
                e.stopPropagation();
                const groupIds = groupSystems.map((s) => s.id);
                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                  const allAlready = groupIds.every((id) => selectedSystemIds.includes(id));
                  if ((e.ctrlKey || e.metaKey) && allAlready) {
                    onSelectMarquee?.(
                      { systems: selectedSystemIds.filter((id) => !groupIds.includes(id)) },
                      { additive: false }
                    );
                  } else {
                    onSelectMarquee?.({ systems: groupIds }, { additive: true });
                  }
                  return;
                }
                onSelectMarquee?.({ systems: groupIds }, { additive: false });
                const origById: Record<string, GuidedStaffSystem> = {};
                for (const item of groupSystems) {
                  origById[item.id] = { ...item };
                }
                const pt = clientToImageCoords(e.clientX, e.clientY);
                startHandleDrag(e, {
                  kind: 'group-left',
                  startX: pt.x,
                  origById,
                  didMove: false,
                });
              };

              // Build contiguous `[` bracket runs per accolade (only explicitly bracketed rows)
              const bracketRuns: Array<{ key: string; group: GuidedStaffSystem[] }> = [];
              Array.from(accGroups.entries()).forEach(([accIdx, group]) => {
                if (group.length < 2) return;
                const sortedG = [...group].sort((a, b) => a.leftTopY - b.leftTopY);
                let run: GuidedStaffSystem[] = [];
                sortedG.forEach((s) => {
                  const isBracket = s.staffGroupType === 'bracket' && !s.grandStaffGroupId;
                  if (isBracket) {
                    run.push(s);
                  } else {
                    if (run.length >= 2) {
                      bracketRuns.push({ key: `acc-${accIdx}-${bracketRuns.length}`, group: run });
                    }
                    run = [];
                  }
                });
                if (run.length >= 2) {
                  bracketRuns.push({ key: `acc-${accIdx}-${bracketRuns.length}`, group: run });
                }
              });

              // Collect multi-staff accolades for shared left spine & whole-accolade handle
              const multiAccSpines: Array<{
                accIdx: number;
                sortedG: GuidedStaffSystem[];
                needsMasterHandle: boolean;
              }> = [];
              Array.from(accGroups.entries()).forEach(([accIdx, group]) => {
                if (group.length < 2) return;
                const sortedG = [...group].sort((a, b) => a.leftTopY - b.leftTopY);
                const grandIds = new Set(
                  sortedG.map((s) => s.grandStaffGroupId).filter((id): id is string => Boolean(id))
                );
                const hasNonGrand = sortedG.some(
                  (s) => s.staffGroupType !== 'grand-staff' && !s.grandStaffGroupId
                );
                const hasSystemGroup = sortedG.some((s) => s.staffGroupType === 'system');
                const needsMasterHandle =
                  (grandIds.size >= 1 && hasNonGrand) || grandIds.size >= 2 || hasSystemGroup;
                multiAccSpines.push({ accIdx, sortedG, needsMasterHandle });
              });

              return (
                <g pointerEvents={interactiveGroup ? 'auto' : 'none'} opacity={braceOpacity}>
                  {multiAccSpines.map(({ accIdx, sortedG, needsMasterHandle }) => {
                    const minLeftX = Math.min(...sortedG.map((s) => s.leftX));
                    const spineX = Math.max(4, minLeftX - 2);
                    const topY = sortedG[0].leftTopY;
                    const bottomY = sortedG[sortedG.length - 1].leftBottomY;
                    const allSelected =
                      activeStep === 1 && sortedG.every((s) => selectedSystemIds.includes(s.id));
                    const col = allSelected ? getLayerPalette(1, true).stroke : strokeCol;
                    const badgeY = Math.max(12, topY - 11);
                    return (
                      <g key={`acc-spine-${accIdx}`}>
                        <line
                          x1={spineX}
                          y1={topY}
                          x2={spineX}
                          y2={bottomY}
                          stroke={col}
                          strokeWidth={activeStep === 1 ? 1.8 : 1.3}
                          strokeDasharray={needsMasterHandle ? undefined : '4 2'}
                          pointerEvents="none"
                        />
                        {interactiveGroup && needsMasterHandle && (
                          <g
                            className="cursor-ew-resize"
                            onPointerDown={(e) => handleGroupPointerDown(e, sortedG)}
                          >
                            <rect
                              x={spineX - 15}
                              y={badgeY - 8}
                              width={28}
                              height={15}
                              rx={4}
                              fill={allSelected ? '#15803d' : '#ffffff'}
                              stroke={col}
                              strokeWidth={2}
                            />
                            <text
                              x={spineX - 1}
                              y={badgeY + 2.5}
                              textAnchor="middle"
                              fontSize={9}
                              fontWeight={700}
                              fontFamily="JetBrains Mono, monospace"
                              fill={allSelected ? '#ffffff' : col}
                            >
                              {`A${accIdx}`}
                            </text>
                            <title>
                              {uiLanguage === 'en'
                                ? `Select & move entire accolade A${accIdx} (${sortedG.length} staves, incl. [ and {)`
                                : `Gesamte Akkolade A${accIdx} (${sortedG.length} Spuren, inkl. [ und {) auswählen & gemeinsam verschieben`}
                            </title>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {bracketRuns.map(({ key, group: sortedG }) => {
                    const minLeftX = Math.min(...sortedG.map((s) => s.leftX));
                    const topY = sortedG[0].leftTopY;
                    const bottomY = sortedG[sortedG.length - 1].leftBottomY;
                    const midY = (topY + bottomY) / 2;
                    const bx = Math.max(8, minLeftX - 15);
                    const serif = 7;
                    const allSelected =
                      activeStep === 1 && sortedG.every((s) => selectedSystemIds.includes(s.id));
                    const col = allSelected ? getLayerPalette(1, true).stroke : strokeCol;
                    const pathD = `M ${bx + serif} ${topY} L ${bx} ${topY} L ${bx} ${bottomY} L ${bx + serif} ${bottomY}`;
                    return (
                      <g key={key}>
                        {interactiveGroup && (
                          <path
                            d={pathD}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={14}
                            className="cursor-ew-resize"
                            onPointerDown={(e) => handleGroupPointerDown(e, sortedG)}
                          />
                        )}
                        <path
                          d={pathD}
                          fill="none"
                          stroke={col}
                          strokeWidth={activeStep === 1 ? 2.6 : 1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                        {interactiveGroup && (
                          <circle
                            cx={bx}
                            cy={midY}
                            r={8}
                            fill="#ffffff"
                            stroke={col}
                            strokeWidth={2.5}
                            className="cursor-ew-resize"
                            onPointerDown={(e) => handleGroupPointerDown(e, sortedG)}
                          >
                            <title>
                              {uiLanguage === 'en'
                                ? 'Accolade bracket: select staves in this group & move start together'
                                : 'Akkoladen-Klammer: Zeilen dieser Gruppe auswählen & Beginn gemeinsam verschieben'}
                            </title>
                          </circle>
                        )}
                      </g>
                    );
                  })}

                  {Array.from(grandGroups.entries()).map(([gsId, group]) => {
                    if (group.length < 2) return null;
                    const sortedG = [...group].sort((a, b) => a.leftTopY - b.leftTopY);
                    const minLeftX = Math.min(...sortedG.map((s) => s.leftX));
                    const topY = sortedG[0].leftTopY;
                    const bottomY = sortedG[sortedG.length - 1].leftBottomY;
                    const midY = (topY + bottomY) / 2;
                    const h = bottomY - topY;
                    const xEdge = Math.max(14, minLeftX - 10);
                    const bulge = Math.min(14, Math.max(8, h * 0.08));
                    const tipX = xEdge - bulge * 1.15;
                    const allSelected =
                      activeStep === 1 && sortedG.every((s) => selectedSystemIds.includes(s.id));
                    const col = allSelected ? getLayerPalette(1, true).stroke : strokeCol;
                    const pathD = `M ${xEdge} ${topY} C ${xEdge - bulge} ${topY + h * 0.08}, ${xEdge - bulge * 0.25} ${midY - h * 0.14}, ${tipX} ${midY} C ${xEdge - bulge * 0.25} ${midY + h * 0.14}, ${xEdge - bulge} ${bottomY - h * 0.08}, ${xEdge} ${bottomY}`;
                    return (
                      <g key={`gs-brace-${gsId}`}>
                        {interactiveGroup && (
                          <path
                            d={pathD}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={14}
                            className="cursor-ew-resize"
                            onPointerDown={(e) => handleGroupPointerDown(e, sortedG)}
                          />
                        )}
                        <path
                          d={pathD}
                          fill="none"
                          stroke={col}
                          strokeWidth={activeStep === 1 ? 2.4 : 1.7}
                          strokeLinecap="round"
                          pointerEvents="none"
                        />
                        {interactiveGroup && (
                          <circle
                            cx={tipX}
                            cy={midY}
                            r={8}
                            fill="#ffffff"
                            stroke={col}
                            strokeWidth={2.5}
                            className="cursor-ew-resize"
                            onPointerDown={(e) => handleGroupPointerDown(e, sortedG)}
                          >
                            <title>
                              {uiLanguage === 'en'
                                ? 'Grand staff brace: select both staves & move start together'
                                : 'Klavierklammer: beide Zeilen auswählen & Beginn gemeinsam verschieben'}
                            </title>
                          </circle>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })()}

            {/* STEP 1 OVERLAY: Staff Systems */}
            {systems.map((sys, sIdx) => {
              const isSelected = activeStep === 1 && selectedSystemIds.includes(sys.id);
              const isStep1Active = activeStep === 1 && !isLocked;
              const pal = getLayerPalette(1, isSelected);
              const lineColor = pal.stroke;
              const lineOpacity = activeStep === 1 ? 0.95 : pal.opacity;
              const leftMidY = (sys.leftTopY + sys.leftBottomY) / 2;
              const rightMidY = (sys.rightTopY + sys.rightBottomY) / 2;

              const hasMultiAcc = systems.some((other) => {
                const aIdx = other.accoladeIndex;
                return (
                  aIdx !== undefined &&
                  systems.filter((x) => x.accoladeIndex === aIdx).length >= 2
                );
              });
              const trackBadge = formatStaffTrackBadge(sys, systems);
              const badgeText = hasMultiAcc
                ? `A${sys.accoladeIndex ?? sIdx + 1}·${trackBadge}`
                : `Z${sIdx + 1}`;
              const labelX = Math.max(
                4,
                sys.leftX - (hasMultiAcc ? (badgeText.length > 5 ? 78 : 66) : 24)
              );

              return (
                <g key={sys.id} opacity={lineOpacity}>
                  {/* Staff highlight band in Step 1 */}
                  {activeStep === 1 && (
                    <polygon
                      points={`${sys.leftX},${sys.leftTopY} ${sys.rightX},${sys.rightTopY} ${sys.rightX},${sys.rightBottomY} ${sys.leftX},${sys.leftBottomY}`}
                      fill={pal.softFill}
                      stroke="none"
                      pointerEvents={isStep1Active && toolMode !== 'add' ? 'all' : 'none'}
                      className={
                        isStep1Active && isEraseMode
                          ? 'cursor-crosshair'
                          : isStep1Active && isSelected && toolMode !== 'add' && toolMode !== 'zoom'
                            ? 'cursor-move'
                            : isStep1Active
                              ? 'cursor-pointer'
                              : ''
                      }
                      onPointerDown={(e) => {
                        if (
                          !isStep1Active ||
                          toolMode === 'add' ||
                          toolMode === 'pan' ||
                          toolMode === 'zoom' ||
                          e.button !== 0
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        if (isEraseMode) {
                          onEraseElement?.({ kind: 'system', id: sys.id });
                          return;
                        }
                        const hasMod = e.shiftKey || e.ctrlKey || e.metaKey;
                        if (hasMod) {
                          onSelectSystem(sys.id, {
                            shiftKey: e.shiftKey,
                            ctrlKey: e.ctrlKey || e.metaKey,
                          });
                          return;
                        }
                        if (!isSelected) {
                          onSelectSystem(sys.id);
                          return;
                        }
                        const dragIds = selectedSystemIds;
                        const origById: Record<string, GuidedStaffSystem> = {};
                        for (const item of systems) {
                          if (dragIds.includes(item.id)) origById[item.id] = { ...item };
                        }
                        const pt = clientToImageCoords(e.clientX, e.clientY);
                        startHandleDrag(e, {
                          kind: 'sys-move',
                          systemId: sys.id,
                          startX: pt.x,
                          startY: pt.y,
                          origById,
                          didMove: false,
                          collapseOnNoMove: selectedSystemIds.length > 1,
                        });
                      }}
                    />
                  )}

                  {/* 5 staff lines */}
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const ly = sys.leftTopY + ((sys.leftBottomY - sys.leftTopY) * idx) / 4;
                    const ry = sys.rightTopY + ((sys.rightBottomY - sys.rightTopY) * idx) / 4;
                    return (
                      <line
                        key={`${sys.id}-l-${idx}`}
                        x1={sys.leftX}
                        y1={ly}
                        x2={sys.rightX}
                        y2={ry}
                        stroke={lineColor}
                        strokeWidth={activeStep === 1 ? 2.1 : 1.4 + pal.strokeBoost}
                        pointerEvents="none"
                      />
                    );
                  })}

                  {/* System Index / Accolade·Track Label */}
                  <text
                    x={labelX}
                    y={sys.partName ? leftMidY - 1 : leftMidY + 4}
                    fontSize={hasMultiAcc ? 10 : 12}
                    fontWeight={700}
                    fill={pal.badgeText}
                  >
                    {badgeText}
                  </text>
                  {sys.partName && (
                    <text
                      x={labelX}
                      y={leftMidY + 11}
                      fontSize={9}
                      fontWeight={500}
                      fill={pal.badgeText}
                      opacity={0.85}
                    >
                      {sys.partName.slice(0, 10)}
                    </text>
                  )}

                  {/* Interactive Drag Handles ONLY in Step 1 when unlocked */}
                  {isStep1Active && (
                    <>
                      <line
                        x1={sys.leftX}
                        y1={sys.leftTopY}
                        x2={sys.leftX}
                        y2={sys.leftBottomY}
                        stroke={lineColor}
                        strokeWidth={2.5}
                      />
                      <line
                        x1={sys.rightX}
                        y1={sys.rightTopY}
                        x2={sys.rightX}
                        y2={sys.rightBottomY}
                        stroke={lineColor}
                        strokeWidth={2.5}
                      />

                      {/* Main Left Endpoint Handle */}
                      <circle
                        cx={sys.leftX}
                        cy={leftMidY}
                        r={8}
                        fill="#ffffff"
                        stroke={lineColor}
                        strokeWidth={2.5}
                        className="cursor-move"
                        onPointerDown={(e) => {
                          if (isEraseMode) {
                            e.stopPropagation();
                            onEraseElement?.({ kind: 'system', id: sys.id });
                            return;
                          }
                          if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            e.stopPropagation();
                            onSelectSystem(sys.id, {
                              shiftKey: e.shiftKey,
                              ctrlKey: e.ctrlKey || e.metaKey,
                            });
                            return;
                          }
                          const isAlreadySelected = selectedSystemIds.includes(sys.id);
                          const dragIds = isAlreadySelected ? selectedSystemIds : [sys.id];
                          if (!isAlreadySelected) onSelectSystem(sys.id);
                          const origById: Record<string, GuidedStaffSystem> = {};
                          for (const item of systems) {
                            if (dragIds.includes(item.id)) origById[item.id] = { ...item };
                          }
                          const pt = clientToImageCoords(e.clientX, e.clientY);
                          startHandleDrag(e, {
                            kind: 'sys-left',
                            systemId: sys.id,
                            startX: pt.x,
                            startY: pt.y,
                            origById,
                            didMove: false,
                          });
                        }}
                      />

                      {/* Main Right Endpoint Handle */}
                      <circle
                        cx={sys.rightX}
                        cy={rightMidY}
                        r={8}
                        fill="#ffffff"
                        stroke={lineColor}
                        strokeWidth={2.5}
                        className="cursor-move"
                        onPointerDown={(e) => {
                          if (isEraseMode) {
                            e.stopPropagation();
                            onEraseElement?.({ kind: 'system', id: sys.id });
                            return;
                          }
                          if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            e.stopPropagation();
                            onSelectSystem(sys.id, {
                              shiftKey: e.shiftKey,
                              ctrlKey: e.ctrlKey || e.metaKey,
                            });
                            return;
                          }
                          const isAlreadySelected = selectedSystemIds.includes(sys.id);
                          const dragIds = isAlreadySelected ? selectedSystemIds : [sys.id];
                          if (!isAlreadySelected) onSelectSystem(sys.id);
                          const origById: Record<string, GuidedStaffSystem> = {};
                          for (const item of systems) {
                            if (dragIds.includes(item.id)) origById[item.id] = { ...item };
                          }
                          const pt = clientToImageCoords(e.clientX, e.clientY);
                          startHandleDrag(e, {
                            kind: 'sys-right',
                            systemId: sys.id,
                            startX: pt.x,
                            startY: pt.y,
                            origById,
                            didMove: false,
                          });
                        }}
                      />

                      {/* Spacing handles (top/bottom of left & right) when single-selected */}
                      {isSelected && selectedSystemIds.length === 1 && (
                        <>
                          <rect
                            x={sys.leftX - 5}
                            y={sys.leftTopY - 5}
                            width={10}
                            height={10}
                            fill="#dc2626"
                            className="cursor-ns-resize"
                            onPointerDown={(e) =>
                              startHandleDrag(e, {
                                kind: 'sys-left-top',
                                systemId: sys.id,
                                startY: clientToImageCoords(e.clientX, e.clientY).y,
                                orig: { ...sys },
                                didMove: false,
                              })
                            }
                          />
                          <rect
                            x={sys.leftX - 5}
                            y={sys.leftBottomY - 5}
                            width={10}
                            height={10}
                            fill="#dc2626"
                            className="cursor-ns-resize"
                            onPointerDown={(e) =>
                              startHandleDrag(e, {
                                kind: 'sys-left-bot',
                                systemId: sys.id,
                                startY: clientToImageCoords(e.clientX, e.clientY).y,
                                orig: { ...sys },
                                didMove: false,
                              })
                            }
                          />
                          <rect
                            x={sys.rightX - 5}
                            y={sys.rightTopY - 5}
                            width={10}
                            height={10}
                            fill="#dc2626"
                            className="cursor-ns-resize"
                            onPointerDown={(e) =>
                              startHandleDrag(e, {
                                kind: 'sys-right-top',
                                systemId: sys.id,
                                startY: clientToImageCoords(e.clientX, e.clientY).y,
                                orig: { ...sys },
                                didMove: false,
                              })
                            }
                          />
                          <rect
                            x={sys.rightX - 5}
                            y={sys.rightBottomY - 5}
                            width={10}
                            height={10}
                            fill="#dc2626"
                            className="cursor-ns-resize"
                            onPointerDown={(e) =>
                              startHandleDrag(e, {
                                kind: 'sys-right-bot',
                                systemId: sys.id,
                                startY: clientToImageCoords(e.clientX, e.clientY).y,
                                orig: { ...sys },
                                didMove: false,
                              })
                            }
                          />
                        </>
                      )}
                    </>
                  )}
                </g>
              );
            })}

            {/* Rubberband draw preview in Step 1 Add Mode (Violet) */}
            {drag?.kind === 'draw-system' && (() => {
              const rx0 = Math.min(drag.startX, drag.currX);
              const rx1 = Math.max(drag.startX, drag.currX);
              const vertDrag = Math.abs(drag.currY - drag.startY);
              const repHeight =
                systems.length > 0
                  ? (() => {
                      const hs = systems
                        .map((s) =>
                          Math.max(
                            24,
                            (s.leftBottomY - s.leftTopY + (s.rightBottomY - s.rightTopY)) / 2
                          )
                        )
                        .sort((a, b) => a - b);
                      return Math.round(hs[Math.floor(hs.length / 2)]);
                    })()
                  : Math.min(96, Math.max(36, Math.round(imageHeight * 0.032)));
              const useRepHeight = vertDrag < 18;
              const spanY = useRepHeight ? repHeight : Math.max(36, vertDrag);
              const midY = useRepHeight ? drag.startY : (drag.startY + drag.currY) / 2;
              const ry0 = midY - spanY / 2;
              return (
                <g pointerEvents="none">
                  <rect
                    x={rx0}
                    y={ry0}
                    width={rx1 - rx0}
                    height={spanY}
                    fill="rgba(124, 58, 237, 0.14)"
                    stroke="#7c3aed"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const ly = ry0 + (spanY * idx) / 4;
                    return (
                      <line
                        key={`draw-l-${idx}`}
                        x1={rx0}
                        y1={ly}
                        x2={rx1}
                        y2={ly}
                        stroke="#7c3aed"
                        strokeWidth={2.1}
                        strokeDasharray="4 3"
                      />
                    );
                  })}
                </g>
              );
            })()}

            {/* STEP 2+ OVERLAY: Barlines & Repeats */}
            {isLayerVisible(2) &&
              barlines.map((bar) => {
                const sys = systems.find((s) => s.id === bar.systemId);
                if (!sys) return null;
                const geom = getSystemGeometryAtX(sys, bar.x);
                const y0 = geom.topY - 8;
                const y1 = geom.bottomY + 8;
                const isSelected = activeStep === 2 && selectedBarlineIds.includes(bar.id);
                const isCoupledDragging =
                  activeStep === 2 &&
                  drag?.kind === 'barline' &&
                  Boolean(drag.origById[bar.id]) &&
                  Object.keys(drag.origById).length > 1;
                const isStep2Active = activeStep === 2 && !isLocked;
                const pal = getLayerPalette(2, isSelected || isCoupledDragging);
                const color = pal.stroke;
                const barHitScale = 1 / Math.max(0.25, clampedZoom);
                const barHitHalfW = Math.min(34, Math.max(12, 11 * barHitScale));
                const barHandleHitR = Math.min(18, Math.max(9, 8 * barHitScale));
                const interactiveBar = isStep2Active && toolMode !== 'add';

                return (
                  <g
                    key={bar.id}
                    opacity={activeStep === 2 ? 0.96 : pal.opacity}
                    className={
                      interactiveBar ? (isEraseMode ? 'cursor-crosshair' : 'cursor-ew-resize') : ''
                    }
                    onPointerDown={(e) => {
                      if (!interactiveBar) return;
                      e.stopPropagation();
                      if (isEraseMode) {
                        onEraseElement?.({ kind: 'barline', id: bar.id });
                        return;
                      }
                      const hasMod = e.shiftKey || e.ctrlKey || e.metaKey;
                      if (hasMod) {
                        onSelectBarline(bar.id, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      const isAlreadySelected = selectedBarlineIds.includes(bar.id);
                      const baseDragIds = isAlreadySelected ? selectedBarlineIds : [bar.id];
                      if (!isAlreadySelected) onSelectBarline(bar.id);
                      const shouldCouple = coupleAccoladeBarlines && !e.altKey;
                      const dragIds = shouldCouple
                        ? findAlignedAccoladeBarlines(systems, barlines, baseDragIds).map((b) => b.id)
                        : baseDragIds;
                      const origById: Record<string, { systemId: string; x: number }> = {};
                      for (const b of barlines) {
                        if (dragIds.includes(b.id)) {
                          origById[b.id] = { systemId: b.systemId, x: b.x };
                        }
                      }
                      const pt = clientToImageCoords(e.clientX, e.clientY);
                      startHandleDrag(e, {
                        kind: 'barline',
                        barlineId: bar.id,
                        systemId: bar.systemId,
                        offsetX: bar.x - pt.x,
                        origX: bar.x,
                        origById,
                        currentDx: 0,
                        didMove: false,
                        collapseOnNoMove: isAlreadySelected && selectedBarlineIds.length > 1,
                      });
                    }}
                  >
                    {/* Generous zoom-compensated hit box */}
                    {interactiveBar && (
                      <rect
                        x={bar.x - barHitHalfW}
                        y={y0 - 10}
                        width={barHitHalfW * 2}
                        height={y1 - y0 + 18}
                        fill="transparent"
                        pointerEvents="all"
                      />
                    )}
                    {(() => {
                      const g = Math.max(6, geom.lineGap);
                      const thinW = Math.min(3.0, Math.max(1.4, g * 0.16));
                      const thickW = Math.min(9.5, Math.max(4.0, g * 0.5));
                      const gapW = Math.min(7.5, Math.max(3.0, g * 0.36));
                      const dotR = Math.min(4.2, Math.max(2.1, g * 0.2));
                      const dotGap = Math.max(2.4, g * 0.26);
                      const barH = y1 - y0;
                      const dotY1 = (geom.lines[1] + geom.lines[2]) / 2;
                      const dotY2 = (geom.lines[2] + geom.lines[3]) / 2;

                      if (bar.kind === 'single') {
                        return (
                          <rect
                            x={bar.x - thinW / 2}
                            y={y0}
                            width={thinW}
                            height={barH}
                            fill={color}
                          />
                        );
                      }
                      if (bar.kind === 'double') {
                        const totalW = thinW + gapW + thinW;
                        const leftEdge = bar.x - totalW / 2;
                        return (
                          <>
                            <rect x={leftEdge} y={y0} width={thinW} height={barH} fill={color} />
                            <rect
                              x={leftEdge + thinW + gapW}
                              y={y0}
                              width={thinW}
                              height={barH}
                              fill={color}
                            />
                          </>
                        );
                      }
                      if (bar.kind === 'final') {
                        const totalW = thinW + gapW + thickW;
                        const leftEdge = bar.x - totalW / 2;
                        return (
                          <>
                            <rect x={leftEdge} y={y0} width={thinW} height={barH} fill={color} />
                            <rect
                              x={leftEdge + thinW + gapW}
                              y={y0}
                              width={thickW}
                              height={barH}
                              fill={color}
                            />
                          </>
                        );
                      }
                      if (bar.kind === 'repeat-start') {
                        const totalW = thickW + gapW + thinW;
                        const leftEdge = bar.x - totalW / 2;
                        const dotCx = leftEdge + totalW + dotGap + dotR;
                        return (
                          <>
                            <rect x={leftEdge} y={y0} width={thickW} height={barH} fill={color} />
                            <rect
                              x={leftEdge + thickW + gapW}
                              y={y0}
                              width={thinW}
                              height={barH}
                              fill={color}
                            />
                            <circle cx={dotCx} cy={dotY1} r={dotR} fill={color} />
                            <circle cx={dotCx} cy={dotY2} r={dotR} fill={color} />
                          </>
                        );
                      }
                      // repeat-end
                      const totalW = thinW + gapW + thickW;
                      const leftEdge = bar.x - totalW / 2;
                      const dotCx = leftEdge - dotGap - dotR;
                      return (
                        <>
                          <circle cx={dotCx} cy={dotY1} r={dotR} fill={color} />
                          <circle cx={dotCx} cy={dotY2} r={dotR} fill={color} />
                          <rect x={leftEdge} y={y0} width={thinW} height={barH} fill={color} />
                          <rect
                            x={leftEdge + thinW + gapW}
                            y={y0}
                            width={thickW}
                            height={barH}
                            fill={color}
                          />
                        </>
                      );
                    })()}
                    {isStep2Active && (
                      <>
                        {interactiveBar && (
                          <circle
                            cx={bar.x}
                            cy={y0 - 4}
                            r={barHandleHitR}
                            fill="transparent"
                            pointerEvents="all"
                          />
                        )}
                        <circle
                          cx={bar.x}
                          cy={y0 - 4}
                          r={5.5}
                          fill="#ffffff"
                          stroke={color}
                          strokeWidth={2}
                          pointerEvents="all"
                        />
                      </>
                    )}
                  </g>
                );
              })}

            {/* Vertical dashed alignment guide while dragging coupled barlines */}
            {activeStep === 2 &&
              drag?.kind === 'barline' &&
              Object.keys(drag.origById).length > 1 &&
              (() => {
                const draggedEntries = Object.entries(drag.origById);
                let minY = Infinity;
                let maxY = -Infinity;
                for (const [, orig] of draggedEntries) {
                  const s = systems.find((sysItem) => sysItem.id === orig.systemId);
                  if (!s) continue;
                  const g = getSystemGeometryAtX(s, orig.x + (drag.currentDx ?? 0));
                  minY = Math.min(minY, g.topY - 12);
                  maxY = Math.max(maxY, g.bottomY + 12);
                }
                const leadX = drag.origX + (drag.currentDx ?? 0);
                if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return null;
                return (
                  <line
                    x1={leadX}
                    y1={minY}
                    x2={leadX}
                    y2={maxY}
                    stroke="#0ea5e9"
                    strokeWidth={1.6}
                    strokeDasharray="6 4"
                    opacity={0.9}
                    pointerEvents="none"
                  />
                );
              })()}

            {/* Optional visual highlight for detected ledger lines (Step 7/8 switch) */}
            {showLedgerLines &&
              isLayerVisible(6) &&
              eraseTargetOverlay !== 'ledger' &&
              ledgerLines.map((ll) => {
                const sys = systems.find((s) => s.id === ll.systemId);
                if (!sys) return null;
                const y0 = staffPosToY(sys, ll.x0, ll.staffPos);
                const y1 = staffPosToY(sys, ll.x1, ll.staffPos);
                return (
                  <g key={ll.id} pointerEvents="none">
                    <line
                      x1={ll.x0 - 2}
                      y1={y0}
                      x2={ll.x1 + 2}
                      y2={y1}
                      stroke="#f59e0b"
                      strokeWidth={Math.max(4, (sys.lineThickness || 2) * 2.2)}
                      strokeLinecap="round"
                      opacity={0.45}
                    />
                    <line
                      x1={ll.x0 - 2}
                      y1={y0}
                      x2={ll.x1 + 2}
                      y2={y1}
                      stroke="#d97706"
                      strokeWidth={Math.max(1.8, (sys.lineThickness || 2) * 0.9)}
                      strokeLinecap="round"
                      opacity={0.95}
                    />
                    <line
                      x1={ll.x0 - 2}
                      y1={y0 - 3}
                      x2={ll.x0 - 2}
                      y2={y0 + 3}
                      stroke="#b45309"
                      strokeWidth={1.3}
                      opacity={0.9}
                    />
                    <line
                      x1={ll.x1 + 2}
                      y1={y1 - 3}
                      x2={ll.x1 + 2}
                      y2={y1 + 3}
                      stroke="#b45309"
                      strokeWidth={1.3}
                      opacity={0.9}
                    />
                  </g>
                );
              })}

            {/* Optional visual highlight for pre-pass detected beam spans (Step 7/8 switch) */}
            {showBeamSpans &&
              isLayerVisible(6) &&
              eraseTargetOverlay !== 'beam' &&
              beamSpans.map((bs) => {
                const halfT = Math.max(2.5, bs.meanThickness * 0.5 + 1.2);
                const pts = `${bs.startX},${bs.startY - halfT} ${bs.endX},${bs.endY - halfT} ${bs.endX},${bs.endY + halfT} ${bs.startX},${bs.startY + halfT}`;
                return (
                  <g key={bs.id} pointerEvents="none">
                    <polygon
                      points={pts}
                      fill="rgba(6, 182, 212, 0.28)"
                      stroke="#0891b2"
                      strokeWidth={1.3}
                    />
                    <line
                      x1={bs.startX}
                      y1={bs.startY - halfT - 2}
                      x2={bs.startX}
                      y2={bs.startY + halfT + 2}
                      stroke="#0e7490"
                      strokeWidth={1.4}
                    />
                    <line
                      x1={bs.endX}
                      y1={bs.endY - halfT - 2}
                      x2={bs.endX}
                      y2={bs.endY + halfT + 2}
                      stroke="#0e7490"
                      strokeWidth={1.4}
                    />
                  </g>
                );
              })}

            {/* OMR STEP 6+ OVERLAY: Noteheads, Stems (7+), Dots (8+), Local Accidentals (11+) */}
            {isLayerVisible(6) &&
              noteheads.map((nh) => {
                const sys = systems.find((s) => s.id === nh.systemId);
                if (!sys) return null;
                const geom = getSystemGeometryAtX(sys, nh.x);
                const g = geom.lineGap;
                const rx = Math.max(4.5, g * 0.54);
                const ry = Math.max(3.4, g * 0.4);
                const isSelected = selectedNoteheadIds.includes(nh.id);
                const canDragHead =
                  (activeStep === 6 || isControlMode) &&
                  !isLocked &&
                  toolMode !== 'add' &&
                  !isEraseMode;
                const canDragStem =
                  activeStep === 7 && !isLocked && toolMode !== 'add' && !isEraseMode;
                const canAddHarmonyOnNote =
                  ((isHarmonyMode && !isEditingHarmonyBands) ||
                    (isControlMode && controlInputMode === 'harmony')) &&
                  !isLocked &&
                  toolMode === 'add';
                const canDrawArcOnNote =
                  (activeStep === 10 || (isControlMode && controlInputMode === 'arc')) &&
                  !isLocked &&
                  toolMode === 'add';
                const canAddLyricOnNote = false;
                const canStampNotehead =
                  !isLocked &&
                  toolMode === 'add' &&
                  (activeStep === 7 ||
                    activeStep === 8 ||
                    activeStep === 10 ||
                    (activeStep === 11 && !isHarmonyMode) ||
                    (isControlMode && controlInputMode === 'accidental'));
                const canClickSelect =
                  (activeStep === 6 ||
                    activeStep === 7 ||
                    activeStep === 8 ||
                    (activeStep === 11 && !isHarmonyMode) ||
                    isControlMode) &&
                  !isLocked &&
                  toolMode !== 'add';

                const nhVoice = getNoteheadVoice(nh);
                const nhVoices = getNoteheadVoices(nh);
                const matchesVoiceFilter =
                  !isControlMode ||
                  voiceFilter === 'all' ||
                  nhVoices.includes(voiceFilter);

                const isHighlightedVoice =
                  isVoiceHighlightMode && matchesVoiceFilter && !isSelected;
                const headPal = isHighlightedVoice
                  ? highlightGreenPalette
                  : getLayerPalette(6, isSelected);
                const stemPal = isHighlightedVoice
                  ? highlightGreenPalette
                  : getLayerPalette(7, isSelected);
                const dotPal = isHighlightedVoice
                  ? highlightGreenPalette
                  : activeStep === 7
                    ? getLayerPalette(7, isSelected)
                    : getLayerPalette(8, isSelected);
                const accPal = isHighlightedVoice
                  ? highlightGreenPalette
                  : getLayerPalette(11, isSelected);

                const headColor = headPal.stroke;
                const headFill =
                  activeStep === 6 || nh.fill === 'filled'
                    ? headPal.filledHead
                    : 'rgba(255, 255, 255, 0.86)';
                const stemColor = stemPal.stroke;
                const dotColor = dotPal.stroke;

                const isSingleVoiceSys = getSystemVoiceCount(sys) === 1;
                const upBeamRef = beamedUpByNoteId.get(nh.id);
                const downBeamRef = beamedDownByNoteId.get(nh.id);
                const resolvedSingleDir: StemDirection =
                  isSingleVoiceSys &&
                  (nh.stemDirection === 'both' || (Boolean(upBeamRef) && Boolean(downBeamRef)))
                    ? upBeamRef && !downBeamRef
                      ? 'up'
                      : downBeamRef && !upBeamRef
                        ? 'down'
                        : resolveSingleVoiceStemDirection(nh)
                    : nh.stemDirection;
                const hasUpStem = isSingleVoiceSys
                  ? resolvedSingleDir === 'up' ||
                    (Boolean(upBeamRef) && resolvedSingleDir !== 'down' && resolvedSingleDir !== 'none')
                  : Boolean(upBeamRef) || nh.stemDirection === 'up' || nh.stemDirection === 'both';
                const hasDownStem = isSingleVoiceSys
                  ? resolvedSingleDir === 'down' ||
                    (Boolean(downBeamRef) && resolvedSingleDir !== 'up' && resolvedSingleDir !== 'none')
                  : Boolean(downBeamRef) || nh.stemDirection === 'down' || nh.stemDirection === 'both';
                const downBeam =
                  nh.stemDirection === 'both' ? (nh.downBeamLevel ?? nh.beamLevel) : nh.beamLevel;
                const minDisplayUpStemLen = getMinDisplayStemLen(g, nh.beamLevel);
                const minDisplayDownStemLen = getMinDisplayStemLen(g, downBeam);
                const upStemX = getNoteheadStemX(nh, 'up', g);
                const upBeamTipY = upBeamRef
                  ? (() => {
                      const sp = upBeamRef.endX - upBeamRef.startX;
                      const t = Math.abs(sp) > 1 ? (upStemX - upBeamRef.startX) / sp : 0;
                      return upBeamRef.startY + (upBeamRef.endY - upBeamRef.startY) * t;
                    })()
                  : null;
                const upTipY =
                  upBeamTipY !== null
                    ? Math.min(nh.y - minDisplayUpStemLen, upBeamTipY)
                    : nh.y - Math.max(nh.stemLength, minDisplayUpStemLen);
                const downStemX = getNoteheadStemX(nh, 'down', g);
                const downLen =
                  nh.stemDirection === 'both' ? (nh.downStemLength ?? nh.stemLength) : nh.stemLength;
                const downBeamTipY = downBeamRef
                  ? (() => {
                      const sp = downBeamRef.endX - downBeamRef.startX;
                      const t = Math.abs(sp) > 1 ? (downStemX - downBeamRef.startX) / sp : 0;
                      return downBeamRef.startY + (downBeamRef.endY - downBeamRef.startY) * t;
                    })()
                  : null;
                const downTipY =
                  downBeamTipY !== null
                    ? Math.max(nh.y + minDisplayDownStemLen, downBeamTipY)
                    : nh.y + Math.max(downLen, minDisplayDownStemLen);

                // Ledger lines for notes outside staff
                const ledgers: number[] = [];
                if (nh.staffPos <= -2) {
                  for (let lp = -2; lp >= nh.staffPos; lp -= 2) {
                    ledgers.push(staffPosToY(sys, nh.x, lp));
                  }
                }
                if (nh.staffPos >= 10) {
                  for (let lp = 10; lp <= nh.staffPos; lp += 2) {
                    ledgers.push(staffPosToY(sys, nh.x, lp));
                  }
                }

                const hitScale = 1 / Math.max(0.35, clampedZoom);
                const hitRx = Math.min(Math.max(rx * 1.9, 10 * hitScale), Math.max(rx * 2.1, g * 1.25));
                const hitRy = Math.min(Math.max(ry * 2.1, 9 * hitScale), Math.max(ry * 2.3, g * 1.25));

                const handleNoteheadPointerDown = (e: React.PointerEvent) => {
                  if (canAddHarmonyOnNote) {
                    e.preventDefault();
                    e.stopPropagation();
                    const clampedX = Math.round(
                      Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, nh.x))
                    );
                    const gm = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                    const staffTop = Math.min(sys.leftTopY, sys.rightTopY);
                    const fallbackTop = Math.max(4, Math.round(staffTop - gm.lineGap * 6.0));
                    const fallbackBot = Math.max(
                      fallbackTop + 16,
                      Math.round(staffTop - gm.lineGap * 0.35)
                    );
                    const band = harmonySearchBands[sys.id] ?? {
                      topY: fallbackTop,
                      bottomY: fallbackBot,
                    };
                    const chipH = Math.max(18, Math.round(gm.lineGap * 1.55));
                    const targetY = Math.max(4, Math.round((band.topY + band.bottomY) / 2 - chipH / 2));
                    onAddHarmonyAt?.(sys.id, clampedX, targetY, nh.id);
                    return;
                  }
                  if (canAddLyricOnNote) {
                    return;
                  }
                  if (activeStep === 7 && !isLocked && toolMode === 'add' && stemAddToolKind === 'beam') {
                    e.stopPropagation();
                    onPickBeamNote?.(nh.id);
                    return;
                  }
                  if (canDrawArcOnNote) {
                    e.stopPropagation();
                    const pt = clientToImageCoords(e.clientX, e.clientY);
                    svgRef.current?.setPointerCapture(e.pointerId);
                    setDrag({
                      kind: 'draw-arc',
                      startNoteId: nh.id,
                      currX: pt.x,
                      currY: pt.y,
                      hoverEndNoteId: null,
                      didMove: false,
                    });
                    return;
                  }
                  if (canStampNotehead) {
                    e.stopPropagation();
                    onApplyNoteheadInput?.(nh.id);
                    return;
                  }
                  if (!canClickSelect) return;
                  e.stopPropagation();
                  if (
                    isEraseMode &&
                    (activeStep === 6 ||
                      activeStep === 7 ||
                      activeStep === 8 ||
                      (activeStep === 11 && !isHarmonyMode) ||
                      isControlMode)
                  ) {
                    onEraseElement?.({ kind: 'notehead', id: nh.id });
                    return;
                  }
                  const hasMod = e.shiftKey || e.ctrlKey || e.metaKey;
                  if (isControlMode && !hasMod) {
                    onSelectRest(null);
                    onSelectArc?.(null);
                    onSelectClef?.(null);
                    onSelectKeyBox?.(null);
                    onSelectTimeSignature?.(null);
                    onSelectHarmony?.(null);
                  }
                  if (hasMod) {
                    onSelectNotehead(nh.id, {
                      shiftKey: e.shiftKey,
                      ctrlKey: e.ctrlKey || e.metaKey,
                    });
                    return;
                  }
                  const isAlreadySelected = selectedNoteheadIds.includes(nh.id);
                  const dragIds = isAlreadySelected ? selectedNoteheadIds : [nh.id];
                  if (!isAlreadySelected) onSelectNotehead(nh.id);

                  if (canDragHead) {
                    const pt = clientToImageCoords(e.clientX, e.clientY);
                    const origById: Record<string, { systemId: string; x: number; staffPos: number }> = {};
                    for (const item of noteheads) {
                      if (dragIds.includes(item.id)) {
                        origById[item.id] = {
                          systemId: item.systemId,
                          x: item.x,
                          staffPos: item.staffPos,
                        };
                      }
                    }
                    startHandleDrag(e, {
                      kind: 'notehead',
                      noteheadId: nh.id,
                      systemId: nh.systemId,
                      offsetX: nh.x - pt.x,
                      offsetY: nh.y - pt.y,
                      origX: nh.x,
                      origStaffPos: nh.staffPos,
                      origById,
                      didMove: false,
                      collapseOnNoMove: isAlreadySelected && selectedNoteheadIds.length > 1,
                    });
                  }
                };

                const renderFlagPath = (sx: number, ty: number, dir: 1 | -1, offsetY: number) =>
                  `M ${sx} ${ty + offsetY} C ${sx + g * 0.45} ${ty + offsetY + dir * g * 0.48}, ${sx + g * 1.48} ${ty + offsetY + dir * g * 1.25}, ${sx + g * 1.05} ${ty + offsetY + dir * g * 2.7} C ${sx + g * 1.14} ${ty + offsetY + dir * g * 1.75}, ${sx + g * 0.42} ${ty + offsetY + dir * g * 1.05}, ${sx} ${ty + offsetY + dir * g * 0.56} Z`;

                const showVoiceTag =
                  (isControlMode &&
                    (nhVoices.length > 1 ||
                      nhVoices[0] !== 1 ||
                      isSelected ||
                      measureBadges.some((m) => m.hasVoice2))) ||
                  (activeStep === 7 && (nhVoices.length > 1 || nhVoices[0] !== 1 || isSelected));

                return (
                  <g
                    key={nh.id}
                    opacity={isVoiceHighlightMode ? 1 : matchesVoiceFilter ? 1 : 0.2}
                  >
                    {ledgers.map((ly, idx) => (
                      <line
                        key={`${nh.id}-led-${idx}`}
                        x1={nh.x - rx * 1.45}
                        y1={ly}
                        x2={nh.x + rx * 1.45}
                        y2={ly}
                        stroke={headColor}
                        strokeWidth={1.4}
                      />
                    ))}

                    {/* Local accidental badge in OMR Step 11+ */}
                    {isLayerVisible(11) && nh.localAccidental !== 'none' && (
                      <g>
                        <rect
                          x={nh.x - rx * 2.4}
                          y={nh.y - 9}
                          width={14}
                          height={16}
                          rx={3}
                          fill={accPal.badgeBg}
                          stroke={accPal.stroke}
                          strokeWidth={1.1}
                        />
                        <text
                          x={nh.x - rx * 2.4 + 3}
                          y={nh.y + 3}
                          fontSize={12}
                          fontWeight={700}
                          fill={accPal.badgeText}
                        >
                          {nh.localAccidental === 'sharp'
                            ? '♯'
                            : nh.localAccidental === 'flat'
                              ? '♭'
                              : '♮'}
                        </text>
                      </g>
                    )}

                    {/* Generous invisible hit zone for easy grabbing/stamping across the entire notehead */}
                    {(canClickSelect || canStampNotehead || canDrawArcOnNote || canAddHarmonyOnNote) && (
                      <ellipse
                        cx={nh.x}
                        cy={nh.y}
                        rx={hitRx}
                        ry={hitRy}
                        fill="transparent"
                        pointerEvents="all"
                        className={
                          canDragHead
                            ? 'cursor-move'
                            : canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote
                              ? 'cursor-crosshair'
                              : 'cursor-pointer'
                        }
                        onPointerEnter={() => {
                          if (canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote) setHoveredNoteheadId(nh.id);
                        }}
                        onPointerLeave={() => {
                          if (canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote) {
                            setHoveredNoteheadId((prev) => (prev === nh.id ? null : prev));
                          }
                        }}
                        onPointerDown={handleNoteheadPointerDown}
                      />
                    )}

                    {/* Notehead Ellipse */}
                    <ellipse
                      cx={nh.x}
                      cy={nh.y}
                      rx={rx}
                      ry={ry}
                      transform={`rotate(-14 ${nh.x} ${nh.y})`}
                      fill={headFill}
                      stroke={headColor}
                      strokeWidth={isSelected ? 2.6 : 2 + headPal.strokeBoost}
                      pointerEvents={canClickSelect || canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote ? 'all' : 'none'}
                      className={
                        canDragHead
                          ? 'cursor-move'
                          : canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote
                            ? 'cursor-crosshair'
                            : canClickSelect
                              ? 'cursor-pointer'
                              : ''
                      }
                      onPointerEnter={() => {
                        if (canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote) setHoveredNoteheadId(nh.id);
                      }}
                      onPointerLeave={() => {
                        if (canStampNotehead || canAddHarmonyOnNote || canDrawArcOnNote) {
                          setHoveredNoteheadId((prev) => (prev === nh.id ? null : prev));
                        }
                      }}
                      onPointerDown={handleNoteheadPointerDown}
                    />

                    {/* OMR Step 7+: Upward Stem & Curved Flags (suppressed when connected by a GuidedBeam) */}
                    {isLayerVisible(7) && hasUpStem && (
                      <g>
                        <line
                          x1={upStemX}
                          y1={nh.y}
                          x2={upStemX}
                          y2={upTipY}
                          stroke={stemColor}
                          strokeWidth={2.2 + stemPal.strokeBoost}
                        />
                        {nh.beamLevel >= 1 && (
                          <g fill={stemColor}>
                            {Array.from({ length: nh.beamLevel }, (_, fIdx) => (
                              <path
                                key={fIdx}
                                d={renderFlagPath(
                                  upStemX - 0.5,
                                  upTipY,
                                  1,
                                  fIdx * g * (nh.beamLevel >= 3 ? 0.58 : 0.72)
                                )}
                              />
                            ))}
                          </g>
                        )}
                        {canDragStem && !upBeamRef && (
                          <rect
                            x={upStemX - 4}
                            y={upTipY - 4}
                            width={8}
                            height={8}
                            rx={1.5}
                            fill="#ffffff"
                            stroke={stemColor}
                            strokeWidth={1.8}
                            opacity={isSelected ? 1 : 0.72}
                            className="cursor-move hover:opacity-100 transition-opacity"
                            onPointerDown={(e) => {
                              onSelectNotehead(nh.id);
                              startHandleDrag(e, {
                                kind: 'stem-tip',
                                noteheadId: nh.id,
                                systemId: nh.systemId,
                                handleSide: 'up',
                                didMove: false,
                              });
                            }}
                          />
                        )}
                      </g>
                    )}

                    {/* OMR Step 7+: Downward Stem & Curved Flags (also for double-stemmed 'both' notes!) */}
                    {isLayerVisible(7) && hasDownStem && (
                      <g>
                        <line
                          x1={downStemX}
                          y1={nh.y}
                          x2={downStemX}
                          y2={downTipY}
                          stroke={stemColor}
                          strokeWidth={2.2 + stemPal.strokeBoost}
                        />
                        {downBeam >= 1 && (
                          <g fill={stemColor}>
                            {Array.from({ length: downBeam }, (_, fIdx) => (
                              <path
                                key={fIdx}
                                d={renderFlagPath(
                                  downStemX - 0.5,
                                  downTipY,
                                  -1,
                                  -fIdx * g * (downBeam >= 3 ? 0.58 : 0.72)
                                )}
                              />
                            ))}
                          </g>
                        )}
                        {canDragStem && !downBeamRef && (
                          <rect
                            x={downStemX - 4}
                            y={downTipY - 4}
                            width={8}
                            height={8}
                            rx={1.5}
                            fill="#ffffff"
                            stroke={stemColor}
                            strokeWidth={1.8}
                            opacity={isSelected ? 1 : 0.72}
                            className="cursor-move hover:opacity-100 transition-opacity"
                            onPointerDown={(e) => {
                              onSelectNotehead(nh.id);
                              startHandleDrag(e, {
                                kind: 'stem-tip',
                                noteheadId: nh.id,
                                systemId: nh.systemId,
                                handleSide: 'down',
                                didMove: false,
                              });
                            }}
                          />
                        )}
                      </g>
                    )}

                    {/* Step 4+: Stemless (Whole note) tip drag handle so user can add stem */}
                    {canDragStem && nh.stemDirection === 'none' && !upBeamRef && !downBeamRef && (
                      <rect
                        x={nh.x + rx + 1.5}
                        y={nh.y - 3.5}
                        width={7}
                        height={7}
                        rx={1.5}
                        fill="#ffffff"
                        stroke={stemColor}
                        strokeWidth={1.6}
                        opacity={isSelected ? 1 : 0.72}
                        className="cursor-ns-resize hover:opacity-100 transition-opacity"
                        onPointerDown={(e) => {
                          onSelectNotehead(nh.id);
                          startHandleDrag(e, {
                            kind: 'stem-tip',
                            noteheadId: nh.id,
                            systemId: nh.systemId,
                            didMove: false,
                          });
                        }}
                      />
                    )}

                    {/* OMR Step 7+ (Merged Notenwert & Punktierungen): Augmentation Dots */}
                    {(isLayerVisible(8) || activeStep === 7) && nh.dots > 0 && (
                      <g>
                        <circle
                          cx={nh.x + rx * 1.65}
                          cy={nh.y - g * 0.15}
                          r={3.8}
                          fill={dotColor}
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                        {nh.dots === 2 && (
                          <circle
                            cx={nh.x + rx * 2.35}
                            cy={nh.y - g * 0.15}
                            r={3.8}
                            fill={dotColor}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        )}
                      </g>
                    )}

                    {/* Step 5 & Step 12: Voice Tag (1 / 2 / 3 / 4 / 1+2 ...) */}
                    {showVoiceTag && (() => {
                      const voiceLabel = nhVoices.join('+');
                      const isMultiVoice = nhVoices.length > 1;
                      const isDownOnly = !isMultiVoice && (nhVoices[0] === 2 || nhVoices[0] === 4);
                      const badgeWidth = Math.max(14, voiceLabel.length * 6.2 + 6);
                      const badgeY = isDownOnly
                        ? downTipY + 4
                        : hasUpStem
                          ? Math.max(2, upTipY - 15)
                          : nh.y - g * 1.35;
                      return (
                        <g pointerEvents="none">
                          <rect
                            x={nh.x - badgeWidth / 2}
                            y={badgeY}
                            width={badgeWidth}
                            height={12}
                            rx={3}
                            fill={
                              isSelected
                                ? '#fef2f2'
                                : isMultiVoice
                                  ? '#f0fdf4'
                                  : isDownOnly
                                    ? '#eff6ff'
                                    : '#f8fafc'
                            }
                            stroke={
                              isSelected
                                ? '#dc2626'
                                : isMultiVoice
                                  ? '#16a34a'
                                  : '#2563eb'
                            }
                            strokeWidth={0.9}
                          />
                          <text
                            x={nh.x}
                            y={badgeY + 9}
                            textAnchor="middle"
                            fontSize={8.5}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                            fill={
                              isSelected
                                ? '#b91c1c'
                                : isMultiVoice
                                  ? '#15803d'
                                  : '#1d4ed8'
                            }
                          >
                            {voiceLabel}
                          </text>
                        </g>
                      );
                    })()}

                    {/* VIOLET (#7c3aed) ARMED START/TARGET NOTE RING IN STEP 7 BEAM MODE & STEP 10 */}
                    {((activeStep === 7 && stemAddToolKind === 'beam' && pendingBeamStartNoteId === nh.id) ||
                      (activeStep === 10 &&
                        drag?.kind === 'draw-arc' &&
                        (drag.startNoteId === nh.id || drag.hoverEndNoteId === nh.id))) &&
                      !isLocked && (
                        <ellipse
                          cx={nh.x}
                          cy={nh.y}
                          rx={rx + 4.5}
                          ry={ry + 4.5}
                          transform={`rotate(-14 ${nh.x} ${nh.y})`}
                          fill="rgba(124, 58, 237, 0.16)"
                          stroke="#7c3aed"
                          strokeWidth={2.2}
                          pointerEvents="none"
                        />
                      )}

                    {/* VIOLET (#7c3aed) STAMP HOVER PREVIEW ON NOTEHEADS (Steps 7, 8, 10, 11) */}
                    {canStampNotehead && hoveredNoteheadId === nh.id && (
                      <g pointerEvents="none" opacity={0.92}>
                        <ellipse
                          cx={nh.x}
                          cy={nh.y}
                          rx={rx + 3}
                          ry={ry + 3}
                          transform={`rotate(-14 ${nh.x} ${nh.y})`}
                          fill="rgba(124, 58, 237, 0.14)"
                          stroke="#7c3aed"
                          strokeWidth={2}
                          strokeDasharray="3 2"
                        />

                        {activeStep === 7 && stemAddToolKind === 'beam' && !pendingBeamStartNoteId && (
                          <g>
                            <rect
                              x={nh.x - 32}
                              y={nh.y - g * 1.4 - 14}
                              width={64}
                              height={14}
                              rx={3}
                              fill="#f5f3ff"
                              stroke="#7c3aed"
                              strokeWidth={1}
                            />
                            <text
                              x={nh.x}
                              y={nh.y - g * 1.4 - 4}
                              textAnchor="middle"
                              fontSize={9}
                              fontWeight={700}
                              fill="#6d28d9"
                            >
                              {uiLanguage === 'en' ? 'Group start' : 'Gruppen-Start'}
                            </text>
                          </g>
                        )}

                        {activeStep === 7 && stemAddToolKind === 'stem' && (() => {
                          const pType = stemInputPreset.noteType;
                          const pVoices = stemInputPreset.voices.length > 0 ? stemInputPreset.voices : ([1] as VoiceNumber[]);
                          const pDir = deriveStemDirectionFromVoices(pVoices, pType);
                          const pIsHollow = pType === 'whole' || pType === 'half';
                          const pBeamLevel: 0 | 1 | 2 | 3 | 4 =
                            pType === '64th'
                              ? 4
                              : pType === '32nd'
                                ? 3
                                : pType === '16th'
                                  ? 2
                                  : pType === 'eighth'
                                    ? 1
                                    : 0;
                          const pSide = stemInputPreset.stemSide ?? 'auto';
                          const pUpStemX =
                            pSide === 'left'
                              ? nh.x - rx * 0.9
                              : pSide === 'right'
                                ? nh.x + rx * 0.9
                                : upStemX;
                          const pDownStemX =
                            pSide === 'right'
                              ? nh.x + rx * 0.9
                              : pSide === 'left'
                                ? nh.x - rx * 0.9
                                : downStemX;
                          const pUpLen = Math.round(g * 3);
                          const pDownLen = Math.round(g * 3);
                          const pUpTip = nh.y - pUpLen;
                          const pDownTip = nh.y + pDownLen;
                          const showUpStemPreview = (pDir === 'up' || pDir === 'both') && !upBeamRef;
                          const showDownStemPreview = (pDir === 'down' || pDir === 'both') && !downBeamRef;
                          const pLabelMap: Record<NoteType, string> = {
                            whole: '1/1',
                            half: '1/2',
                            quarter: '1/4',
                            eighth: '1/8',
                            '16th': '1/16',
                            '32nd': '1/32',
                            '64th': '1/64',
                          };
                          const badgeLabel =
                            pType === 'whole'
                              ? '1/1'
                              : `${pLabelMap[pType]} · ${uiLanguage === 'en' ? 'V' : 'St.'}${pVoices.join('+')}`;
                          const badgeW = Math.max(36, badgeLabel.length * 5.6 + 10);
                          return (
                            <>
                              {pIsHollow && (
                                <ellipse
                                  cx={nh.x}
                                  cy={nh.y}
                                  rx={rx * 0.52}
                                  ry={ry * 0.45}
                                  transform={`rotate(-14 ${nh.x} ${nh.y})`}
                                  fill="#ffffff"
                                  stroke="#7c3aed"
                                  strokeWidth={1}
                                />
                              )}
                              {showUpStemPreview && (
                                <>
                                  <line
                                    x1={pUpStemX}
                                    y1={nh.y}
                                    x2={pUpStemX}
                                    y2={pUpTip}
                                    stroke="#7c3aed"
                                    strokeWidth={2.5}
                                    strokeDasharray="4 2"
                                  />
                                  {pBeamLevel >= 1 && (
                                    <g fill="#7c3aed">
                                      {Array.from({ length: pBeamLevel }, (_, fIdx) => (
                                        <path
                                          key={fIdx}
                                          d={renderFlagPath(
                                            pUpStemX - 0.5,
                                            pUpTip,
                                            1,
                                            fIdx * g * (pBeamLevel >= 3 ? 0.58 : 0.72)
                                          )}
                                        />
                                      ))}
                                    </g>
                                  )}
                                </>
                              )}
                              {showDownStemPreview && (
                                <>
                                  <line
                                    x1={pDownStemX}
                                    y1={nh.y}
                                    x2={pDownStemX}
                                    y2={pDownTip}
                                    stroke="#7c3aed"
                                    strokeWidth={2.5}
                                    strokeDasharray="4 2"
                                  />
                                  {pBeamLevel >= 1 && (
                                    <g fill="#7c3aed">
                                      {Array.from({ length: pBeamLevel }, (_, fIdx) => (
                                        <path
                                          key={fIdx}
                                          d={renderFlagPath(
                                            pDownStemX - 0.5,
                                            pDownTip,
                                            -1,
                                            -fIdx * g * (pBeamLevel >= 3 ? 0.58 : 0.72)
                                          )}
                                        />
                                      ))}
                                    </g>
                                  )}
                                </>
                              )}
                              {stemInputPreset.dots !== undefined && stemInputPreset.dots >= 1 && (
                                <>
                                  <circle
                                    cx={nh.x + rx * 1.65}
                                    cy={nh.y - g * 0.15}
                                    r={4.2}
                                    fill="#7c3aed"
                                    stroke="#ffffff"
                                    strokeWidth={1.3}
                                  />
                                  {stemInputPreset.dots === 2 && (
                                    <circle
                                      cx={nh.x + rx * 2.35}
                                      cy={nh.y - g * 0.15}
                                      r={4.2}
                                      fill="#7c3aed"
                                      stroke="#ffffff"
                                      strokeWidth={1.3}
                                    />
                                  )}
                                </>
                              )}
                              <g>
                                <rect
                                  x={nh.x - badgeW / 2}
                                  y={nh.y - g * 1.4 - 14}
                                  width={badgeW}
                                  height={14}
                                  rx={3}
                                  fill="#f5f3ff"
                                  stroke="#7c3aed"
                                  strokeWidth={1}
                                />
                                <text
                                  x={nh.x}
                                  y={nh.y - g * 1.4 - 4}
                                  textAnchor="middle"
                                  fontSize={9}
                                  fontWeight={700}
                                  fill="#6d28d9"
                                >
                                  {badgeLabel}
                                </text>
                              </g>
                            </>
                          );
                        })()}

                        {activeStep === 8 && (
                          <>
                            {dotInputPreset >= 1 ? (
                              <>
                                <circle
                                  cx={nh.x + rx * 1.65}
                                  cy={nh.y - g * 0.15}
                                  r={4.2}
                                  fill="#7c3aed"
                                  stroke="#ffffff"
                                  strokeWidth={1.3}
                                />
                                {dotInputPreset === 2 && (
                                  <circle
                                    cx={nh.x + rx * 2.35}
                                    cy={nh.y - g * 0.15}
                                    r={4.2}
                                    fill="#7c3aed"
                                    stroke="#ffffff"
                                    strokeWidth={1.3}
                                  />
                                )}
                              </>
                            ) : (
                              <g>
                                <rect
                                  x={nh.x + rx * 1.2}
                                  y={nh.y - 9}
                                  width={22}
                                  height={14}
                                  rx={3}
                                  fill="#f5f3ff"
                                  stroke="#7c3aed"
                                  strokeWidth={1}
                                />
                                <text
                                  x={nh.x + rx * 1.2 + 11}
                                  y={nh.y + 1.5}
                                  textAnchor="middle"
                                  fontSize={9}
                                  fontWeight={700}
                                  fill="#6d28d9"
                                >
                                  0·
                                </text>
                              </g>
                            )}
                          </>
                        )}

                        {((activeStep === 11 && !isHarmonyMode) ||
                          (isControlMode && controlInputMode === 'accidental')) && (
                          <g>
                            <rect
                              x={nh.x - rx * 2.6}
                              y={nh.y - 10}
                              width={accidentalInputPreset === 'none' ? 24 : 16}
                              height={18}
                              rx={3}
                              fill="#f5f3ff"
                              stroke="#7c3aed"
                              strokeWidth={1.4}
                            />
                            <text
                              x={
                                accidentalInputPreset === 'none'
                                  ? nh.x - rx * 2.6 + 12
                                  : nh.x - rx * 2.6 + 8
                              }
                              y={nh.y + 3}
                              textAnchor="middle"
                              fontSize={accidentalInputPreset === 'none' ? 8.5 : 13}
                              fontWeight={700}
                              fill="#6d28d9"
                            >
                              {accidentalInputPreset === 'sharp'
                                ? '♯'
                                : accidentalInputPreset === 'flat'
                                  ? '♭'
                                  : accidentalInputPreset === 'natural'
                                    ? '♮'
                                    : 'Ton'}
                            </text>
                          </g>
                        )}
                      </g>
                    )}

                    {/* Chord hover preview when clicking a notehead with + in Step 13 */}
                    {canAddHarmonyOnNote && hoveredNoteheadId === nh.id && (() => {
                      const hg = getSystemGeometryAtX(sys, nh.x);
                      const gm = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                      const staffTop = Math.min(sys.leftTopY, sys.rightTopY);
                      const fallbackTop = Math.max(4, Math.round(staffTop - gm.lineGap * 6.0));
                      const fallbackBot = Math.max(
                        fallbackTop + 16,
                        Math.round(staffTop - gm.lineGap * 0.35)
                      );
                      const band = harmonySearchBands[sys.id] ?? {
                        topY: fallbackTop,
                        bottomY: fallbackBot,
                      };
                      const label = (harmonyDraftText || 'C').trim() || 'C';
                      const pw = Math.max(28, label.length * 8.5 + 14);
                      const ph = Math.max(18, Math.round(gm.lineGap * 1.55));
                      const py = Math.max(4, Math.round((band.topY + band.bottomY) / 2 - ph / 2));
                      return (
                        <g pointerEvents="none" opacity={0.85}>
                          <line
                            x1={nh.x}
                            y1={py + ph}
                            x2={nh.x}
                            y2={Math.max(hg.topY, nh.y - 4)}
                            stroke="#7c3aed"
                            strokeWidth={1.3}
                            strokeDasharray="3 2"
                          />
                          <rect
                            x={nh.x - pw / 2}
                            y={py}
                            width={pw}
                            height={ph}
                            rx={5}
                            fill="#f5f3ff"
                            stroke="#7c3aed"
                            strokeWidth={1.5}
                            strokeDasharray="3 2"
                          />
                          <text
                            x={nh.x}
                            y={py + ph * 0.72}
                            textAnchor="middle"
                            fontSize={Math.max(11, Math.round(hg.lineGap * 1.0))}
                            fontWeight={700}
                            fontFamily="Inter, system-ui, sans-serif"
                            fill="#6d28d9"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })()}
                    {/* Notehead hover preview disabled for lyrics; text input is inline in the table */}
                  </g>
                );
              })}

            {/* Connected beams intentionally removed: flags-only mode so MuseScore auto-beams on import */}
            {/* Beaming removed: flags render individually and MusicXML exports without <beam> tags */}

            {/* OMR STEP 9+ OVERLAY: Rests (inkl. Pausen-Punktierungen) */}
            {isLayerVisible(9) &&
              rests.map((r) => {
                const sys = systems.find((s) => s.id === r.systemId);
                if (!sys) return null;
                const geom = getSystemGeometryAtX(sys, r.x);
                const g = geom.lineGap;
                const isSelected =
                  (activeStep === 9 || isControlMode) && selectedRestIds.includes(r.id);
                const isStep9Active = activeStep === 9 && !isLocked;
                const canClickRest =
                  (activeStep === 9 || isControlMode) && !isLocked && toolMode !== 'add';
                const interactiveRest =
                  (isStep9Active || (isControlMode && !isLocked)) &&
                  toolMode !== 'add' &&
                  !isEraseMode;
                const rVoices = getRestVoices(r);
                const rVoice = getRestVoice(r);
                const matchesVoiceFilter =
                  !isControlMode ||
                  voiceFilter === 'all' ||
                  rVoices.includes(voiceFilter);

                const isRestHighlighted =
                  isVoiceHighlightMode && matchesVoiceFilter && !isSelected;
                const pal = isRestHighlighted
                  ? highlightGreenPalette
                  : getLayerPalette(9, isSelected);
                const dotPal = isRestHighlighted
                  ? highlightGreenPalette
                  : getLayerPalette(9, isSelected);
                const restColor = pal.stroke;
                const badgeBg = pal.badgeBg;
                const badgeText = pal.badgeText;

                const hitScale = 1 / Math.max(0.35, clampedZoom);
                const hitHalfW = Math.min(26, Math.max(10, 9 * hitScale));
                const showRestVoiceTag =
                  isControlMode &&
                  (rVoices.join(',') !== '1' || isSelected || measureBadges.some((m) => m.hasVoice2));

                const stdRestY =
                  r.restType === 'whole'
                    ? geom.lines[1] + g * 0.25
                    : r.restType === 'half'
                      ? geom.lines[2] - g * 0.25
                      : geom.lines[2];
                const restOffsetY = r.y - stdRestY;
                const isDisplacedRest = Math.abs(restOffsetY) > g * 0.55;
                const stackedPeers = rests.filter(
                  (other) =>
                    other.id !== r.id &&
                    other.systemId === r.systemId &&
                    Math.abs(other.x - r.x) < g * 1.1
                );
                const hasLowerPeer = stackedPeers.some((other) => other.y > r.y + g * 0.5);
                const useCompactHitBox = isDisplacedRest || stackedPeers.length > 0;
                const restLabelY = hasLowerPeer
                  ? Math.min(geom.topY, r.y - g * 1.25) - 18
                  : Math.max(geom.bottomY + g * 0.55, r.y + g * 1.25 + 4);

                return (
                  <g
                    key={r.id}
                    opacity={
                      isVoiceHighlightMode
                        ? isRestHighlighted
                          ? 0.98
                          : 0.96
                        : !matchesVoiceFilter
                          ? 0.2
                          : activeStep === 9
                            ? 0.96
                            : pal.opacity
                    }
                    className={
                      canClickRest && isEraseMode
                        ? 'cursor-crosshair'
                        : interactiveRest
                          ? 'cursor-ew-resize'
                          : canClickRest
                            ? 'cursor-pointer'
                            : ''
                    }
                    onPointerDown={(e) => {
                      if (!canClickRest) return;
                      e.stopPropagation();
                      if (isEraseMode) {
                        onEraseElement?.({ kind: 'rest', id: r.id });
                        return;
                      }
                      const hasMod = e.shiftKey || e.ctrlKey || e.metaKey;
                      if (isControlMode && !hasMod) {
                        onSelectNotehead(null);
                        onSelectArc?.(null);
                        onSelectClef?.(null);
                        onSelectKeyBox?.(null);
                        onSelectTimeSignature?.(null);
                        onSelectHarmony?.(null);
                      }
                      if (hasMod) {
                        onSelectRest(r.id, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      if (!interactiveRest) {
                        onSelectRest(r.id);
                        return;
                      }
                      const isAlreadySelected = selectedRestIds.includes(r.id);
                      const dragIds = isAlreadySelected ? selectedRestIds : [r.id];
                      if (!isAlreadySelected) onSelectRest(r.id);
                      const origById: Record<string, { systemId: string; x: number; yOffset: number }> = {};
                      for (const item of rests) {
                        if (dragIds.includes(item.id)) {
                          const iSys = systems.find((s) => s.id === item.systemId);
                          const ig = iSys ? getSystemGeometryAtX(iSys, item.x) : geom;
                          const iStdY =
                            item.restType === 'whole'
                              ? ig.lines[1] + ig.lineGap * 0.25
                              : item.restType === 'half'
                                ? ig.lines[2] - ig.lineGap * 0.25
                                : ig.lines[2];
                          origById[item.id] = {
                            systemId: item.systemId,
                            x: item.x,
                            yOffset: Math.abs(item.y - iStdY) > ig.lineGap * 0.55 ? item.y - iStdY : 0,
                          };
                        }
                      }
                      const pt = clientToImageCoords(e.clientX, e.clientY);
                      startHandleDrag(e, {
                        kind: 'rest',
                        restId: r.id,
                        systemId: r.systemId,
                        offsetX: r.x - pt.x,
                        origX: r.x,
                        origById,
                        didMove: false,
                        collapseOnNoMove: isAlreadySelected && selectedRestIds.length > 1,
                      });
                    }}
                  >
                    {canClickRest && (
                      <rect
                        x={r.x - hitHalfW}
                        y={useCompactHitBox ? r.y - g * 1.35 : geom.topY - g * 0.6}
                        width={hitHalfW * 2}
                        height={useCompactHitBox ? g * 2.7 : geom.bottomY - geom.topY + g * 1.2}
                        fill="transparent"
                        pointerEvents="all"
                      />
                    )}

                    <g transform={isDisplacedRest ? `translate(0, ${restOffsetY})` : undefined}>
                      {/* Subtle selection/highlight halo */}
                      {isSelected && (
                        <rect
                          x={r.x - g * 0.8}
                          y={geom.lines[0] - g * 0.25}
                          width={g * 1.6}
                          height={g * 4.5}
                          rx={4}
                          fill="rgba(220, 38, 38, 0.12)"
                          stroke="#dc2626"
                          strokeWidth={1.4}
                          strokeDasharray="3 2"
                        />
                      )}

                      {/* Vector rest glyphs */}
                      {r.restType === 'whole' && (
                        <rect
                          x={r.x - g * 0.65}
                          y={geom.lines[1]}
                          width={g * 1.3}
                          height={Math.max(3.5, g * 0.52)}
                          rx={1}
                          fill={restColor}
                        />
                      )}
                      {r.restType === 'half' && (
                        <rect
                          x={r.x - g * 0.65}
                          y={geom.lines[2] - Math.max(3.5, g * 0.52)}
                          width={g * 1.3}
                          height={Math.max(3.5, g * 0.52)}
                          rx={1}
                          fill={restColor}
                        />
                      )}
                      {r.restType === 'quarter' && (
                        <path
                          d={`M ${r.x - g * 0.22} ${geom.lines[0] + g * 0.4} L ${r.x + g * 0.28} ${geom.lines[1] + g * 0.25} L ${r.x - g * 0.25} ${geom.lines[2]} L ${r.x + g * 0.25} ${geom.lines[3] - g * 0.2} Q ${r.x - g * 0.35} ${geom.lines[3] + g * 0.25} ${r.x + g * 0.08} ${geom.lines[4] - g * 0.2}`}
                          fill="none"
                          stroke={restColor}
                          strokeWidth={Math.max(2.2, g * 0.26)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {r.restType === 'eighth' && (
                        <g>
                          <circle
                            cx={r.x - g * 0.2}
                            cy={geom.lines[1] + g * 0.42}
                            r={Math.max(2.4, g * 0.24)}
                            fill={restColor}
                          />
                          <path
                            d={`M ${r.x - g * 0.15} ${geom.lines[1] + g * 0.45} Q ${r.x + g * 0.28} ${geom.lines[1] + g * 0.65} ${r.x + g * 0.32} ${geom.lines[1] + g * 0.25} L ${r.x - g * 0.12} ${geom.lines[3] + g * 0.35}`}
                            fill="none"
                            stroke={restColor}
                            strokeWidth={Math.max(2, g * 0.2)}
                            strokeLinecap="round"
                          />
                        </g>
                      )}
                      {r.restType === '16th' && (
                        <g>
                          <circle
                            cx={r.x - g * 0.18}
                            cy={geom.lines[1] + g * 0.25}
                            r={Math.max(2.2, g * 0.22)}
                            fill={restColor}
                          />
                          <circle
                            cx={r.x - g * 0.3}
                            cy={geom.lines[2] + g * 0.25}
                            r={Math.max(2.2, g * 0.22)}
                            fill={restColor}
                          />
                          <path
                            d={`M ${r.x - g * 0.14} ${geom.lines[1] + g * 0.3} Q ${r.x + g * 0.28} ${geom.lines[1] + g * 0.5} ${r.x + g * 0.35} ${geom.lines[1] + g * 0.12} L ${r.x - g * 0.18} ${geom.lines[4] - g * 0.2} M ${r.x - g * 0.26} ${geom.lines[2] + g * 0.3} Q ${r.x + g * 0.14} ${geom.lines[2] + g * 0.5} ${r.x + g * 0.22} ${geom.lines[2] + g * 0.14}`}
                            fill="none"
                            stroke={restColor}
                            strokeWidth={Math.max(2, g * 0.19)}
                            strokeLinecap="round"
                          />
                        </g>
                      )}

                      {/* Augmentation dots for dotted rests (OMR Step 9+) */}
                      {isLayerVisible(9) && r.dots > 0 && (
                        <g>
                          <circle
                            cx={r.x + g * 0.92}
                            cy={geom.lines[1] + g * 0.5}
                            r={3.5}
                            fill={dotPal.stroke}
                            stroke="#ffffff"
                            strokeWidth={1.1}
                          />
                          {r.dots === 2 && (
                            <circle
                              cx={r.x + g * 1.48}
                              cy={geom.lines[1] + g * 0.5}
                              r={3.5}
                              fill={dotPal.stroke}
                              stroke="#ffffff"
                              strokeWidth={1.1}
                            />
                          )}
                        </g>
                      )}
                    </g>

                    {/* Rest label pill */}
                    {(activeStep === 9 || isSelected || showRestVoiceTag) && (() => {
                      const tagText = `P ${REST_SHORT_LABELS[r.restType]}${r.dots > 0 ? '.'.repeat(r.dots) : ''}${showRestVoiceTag ? ` S${rVoices.join('+')}` : ''}`;
                      const tagW = Math.max(38, tagText.length * 5.6 + 10);
                      return (
                        <g>
                          <rect
                            x={r.x - tagW / 2}
                            y={restLabelY}
                            width={tagW}
                            height={14}
                            rx={3}
                            fill={badgeBg}
                            stroke={restColor}
                            strokeWidth={1}
                          />
                          <text
                            x={r.x}
                            y={restLabelY + 10.5}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                            fill={badgeText}
                          >
                            {tagText}
                          </text>
                        </g>
                      );
                    })()}
                  </g>
                );
              })}

            {/* OMR STEP 10+ OVERLAY: Ties & Slurs (Bögen) */}
            {isLayerVisible(10) &&
              arcs.map((arc) => {
                const startNh = noteheads.find((n) => n.id === arc.startNoteId);
                const endNh = noteheads.find((n) => n.id === arc.endNoteId);
                if (!startNh || !endNh) return null;
                const dir = arc.placement === 'above' ? -1 : 1;
                const aStart = getArcEndpointAnchor(startNh, arc.placement, arc.kind, 'start');
                const aEnd = getArcEndpointAnchor(endNh, arc.placement, arc.kind, 'end');
                const sx = aEnd.x - aStart.x >= 6 ? aStart.x : startNh.x + 2;
                const ex = aEnd.x - aStart.x >= 6 ? aEnd.x : endNh.x - 2;
                const sy = aEnd.x - aStart.x >= 6 ? aStart.y : startNh.y + dir * 8;
                const ey = aEnd.x - aStart.x >= 6 ? aEnd.y : endNh.y + dir * 8;
                const midX = (sx + ex) / 2;
                const midY = (sy + ey) / 2;
                const cy = midY + dir * arc.archHeight * 1.45;
                const apexY = (midY + cy) / 2;
                const isSelected =
                  (activeStep === 10 || isControlMode) && selectedArcIds.includes(arc.id);
                const arcVoices = [
                  ...getNoteheadVoices(startNh),
                  ...getNoteheadVoices(endNh),
                ];
                const arcMatchesVoice =
                  !isControlMode ||
                  voiceFilter === 'all' ||
                  arcVoices.includes(voiceFilter);
                const isArcHighlighted =
                  isVoiceHighlightMode && arcMatchesVoice && !isSelected;
                const pal = isArcHighlighted
                  ? highlightGreenPalette
                  : getLayerPalette(10, isSelected);
                const interactiveArc =
                  (activeStep === 10 || isControlMode) && !isLocked && toolMode !== 'add';
                const pathD = `M ${sx} ${sy} Q ${midX} ${cy} ${ex} ${ey}`;

                return (
                  <g
                    key={arc.id}
                    opacity={
                      isVoiceFilterMode && !arcMatchesVoice
                        ? 0.2
                        : isArcHighlighted
                          ? 0.96
                          : activeStep === 10
                            ? 0.96
                            : isVoiceHighlightMode
                              ? 1
                              : pal.opacity
                    }
                    className={
                      interactiveArc ? (isEraseMode ? 'cursor-crosshair' : 'cursor-pointer') : ''
                    }
                    onPointerDown={(e) => {
                      if (!interactiveArc) return;
                      e.stopPropagation();
                      if (isEraseMode) {
                        onEraseElement?.({ kind: 'arc', id: arc.id });
                        return;
                      }
                      onSelectArc?.(arc.id, {
                        shiftKey: e.shiftKey,
                        ctrlKey: e.ctrlKey || e.metaKey,
                      });
                    }}
                  >
                    {interactiveArc && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        pointerEvents="stroke"
                      />
                    )}
                    <path
                      d={pathD}
                      fill="none"
                      stroke={pal.stroke}
                      strokeWidth={
                        (arc.kind === 'tie' ? 2.8 : 2.3) + (isSelected ? 0.7 : pal.strokeBoost)
                      }
                      strokeDasharray={arc.kind === 'slur' ? '6 2.5' : undefined}
                      strokeLinecap="round"
                    />
                    {(activeStep === 10 || isSelected || (isControlMode && controlInputMode === 'arc')) && (
                      <g pointerEvents="none">
                        <rect
                          x={midX - 7}
                          y={apexY - 7}
                          width={14}
                          height={13}
                          rx={3}
                          fill={pal.badgeBg}
                          stroke={pal.stroke}
                          strokeWidth={1}
                        />
                        <text
                          x={midX}
                          y={apexY + 2.5}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                          fill={pal.badgeText}
                        >
                          {arc.kind === 'tie' ? 'H' : 'B'}
                        </text>
                      </g>
                    )}
                    {interactiveArc && isSelected && (
                      <circle
                        cx={midX}
                        cy={apexY}
                        r={5.2}
                        fill="#ffffff"
                        stroke={pal.stroke}
                        strokeWidth={2}
                        className="cursor-ns-resize"
                        onPointerDown={(e) =>
                          startHandleDrag(e, {
                            kind: 'arc-apex',
                            arcId: arc.id,
                            startX: sx,
                            startY: sy,
                            endX: ex,
                            endY: ey,
                            didMove: false,
                          })
                        }
                      />
                    )}
                  </g>
                );
              })}

            {/* VIOLET (#7c3aed) LIVE ARC PREVIEW IN OMR STEP 10 OR CONTROL ARC ADD MODE */}
            {(activeStep === 10 || (isControlMode && controlInputMode === 'arc')) &&
              !isLocked &&
              toolMode === 'add' &&
              (() => {
                const isDraggingArc = drag?.kind === 'draw-arc';
                const startNh = isDraggingArc
                  ? noteheads.find((n) => n.id === drag.startNoteId)
                  : hoveredNoteheadId
                    ? noteheads.find((n) => n.id === hoveredNoteheadId)
                    : null;
                if (!startNh) return null;
                const endNh = isDraggingArc
                  ? drag.hoverEndNoteId
                    ? noteheads.find((n) => n.id === drag.hoverEndNoteId) ?? null
                    : null
                  : findNextArcTargetNote(startNh, systems, noteheads);
                if (!isDraggingArc && !endNh) return null;
                const targetX = endNh ? endNh.x : isDraggingArc ? drag.currX : null;
                const targetY = endNh ? endNh.y : isDraggingArc ? drag.currY : null;
                if (targetX == null || targetY == null) return null;
                const sys = systems.find((s) => s.id === startNh.systemId);
                const g = sys ? getSystemGeometryAtX(sys, startNh.x).lineGap : 12;
                const sysNotes = sys ? noteheads.filter((n) => n.systemId === sys.id) : [];
                const isPolySys = sys ? isSystemPolyphonicNotes(sys, sysNotes) : false;
                const startVoice = getNoteheadVoice(startNh);
                const leftNh = endNh && endNh.x < startNh.x ? endNh : startNh;
                const rightNh = endNh && endNh.x < startNh.x ? startNh : endNh;
                const previewKind: ArcKind =
                  arcInputPreset.kind !== 'auto'
                    ? arcInputPreset.kind
                    : rightNh && leftNh.staffPos === rightNh.staffPos
                      ? 'tie'
                      : 'slur';
                const resolvedPlacement: ArcPlacement =
                  arcInputPreset.placement !== 'auto'
                    ? arcInputPreset.placement
                    : isPolySys
                      ? startVoice === 2 || (startVoice === 1 && startNh.stemDirection === 'down')
                        ? 'below'
                        : 'above'
                      : startNh.stemDirection === 'down'
                        ? 'above'
                        : startNh.stemDirection === 'up'
                          ? 'below'
                          : startNh.staffPos >= 4
                            ? 'above'
                            : 'below';
                const dir = resolvedPlacement === 'above' ? -1 : 1;
                const aStart = getArcEndpointAnchor(leftNh, resolvedPlacement, previewKind, 'start');
                const aEnd = rightNh
                  ? getArcEndpointAnchor(rightNh, resolvedPlacement, previewKind, 'end')
                  : { x: targetX, y: targetY + dir * g * 0.65 };
                const sx = aStart.x;
                const ex = aEnd.x;
                const sy = aStart.y;
                const ey = aEnd.y;
                const arch = Math.min(34, Math.max(12, Math.abs(ex - sx) * 0.16));
                const midX = (sx + ex) / 2;
                const cy = (sy + ey) / 2 + dir * arch * 1.45;
                return (
                  <g pointerEvents="none" opacity={isDraggingArc ? 0.96 : 0.65}>
                    <path
                      d={`M ${sx} ${sy} Q ${midX} ${cy} ${ex} ${ey}`}
                      fill="none"
                      stroke="#7c3aed"
                      strokeWidth={isDraggingArc ? 2.6 : 2}
                      strokeDasharray={isDraggingArc ? '5 3' : '4 3'}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })()}

            {/* OMR STEP 3+ OVERLAY: Clefs */}
            {isLayerVisible(3) &&
              clefs.map((c, idx) => {
                const isCurr = activeStep === 3;
                const isSelected =
                  (isCurr || isControlMode) &&
                  (selectedClefSystemIds ?? []).includes(c.systemId);
                const pal = getLayerPalette(3, isSelected);
                const canSelect = isCurr && !isLocked && toolMode !== 'pan';
                const canSelectInControl =
                  isControlMode && !isLocked && toolMode === 'select';
                const clefBoxWidth = Math.max(28, Math.round((c.width ?? 32) + 4));
                const clefBoxX = Math.max(4, Math.round(c.x - clefBoxWidth / 2));
                return (
                  <g
                    key={`clef-${c.systemId}-${idx}`}
                    opacity={isCurr ? 0.96 : pal.opacity}
                    style={{
                      cursor: canSelect
                        ? 'ew-resize'
                        : canSelectInControl
                          ? 'pointer'
                          : 'default',
                    }}
                    onPointerDown={(e) => {
                      if (canSelectInControl) {
                        e.stopPropagation();
                        onSelectClef?.(c.systemId, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      if (!canSelect) return;
                      e.stopPropagation();
                      if (e.shiftKey || e.ctrlKey || e.metaKey) {
                        onSelectClef?.(c.systemId, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      const sys = systems.find((s) => s.id === c.systemId);
                      if (!sys) return;
                      const pt = clientToImageCoords(e.clientX, e.clientY);
                      const selIds = selectedClefSystemIds ?? [];
                      const multiDrag = isSelected && selIds.length > 1;
                      const activeIds = multiDrag ? selIds : [c.systemId];
                      if (!isSelected) {
                        onSelectClef?.(c.systemId);
                      }
                      const origById: Record<
                        string,
                        { systemId: string; x: number; padTop: number; padBottom: number }
                      > = {};
                      for (const item of clefs) {
                        if (!activeIds.includes(item.systemId)) continue;
                        const itemSys = systems.find((s) => s.id === item.systemId);
                        if (!itemSys) continue;
                        const g = getSystemGeometryAtX(itemSys, item.x);
                        origById[item.systemId] = {
                          systemId: item.systemId,
                          x: item.x,
                          padTop: item.yTop - g.topY,
                          padBottom: item.yBottom - g.bottomY,
                        };
                      }
                      startHandleDrag(e, {
                        kind: 'clef',
                        systemId: c.systemId,
                        offsetX: c.x - pt.x,
                        origX: c.x,
                        origById,
                        didMove: false,
                        collapseOnNoMove: multiDrag,
                      });
                    }}
                  >
                    <title>
                      {canSelect
                        ? uiLanguage === 'en'
                          ? `${CLEF_LABELS[c.clef] ?? c.clef} — drag along the staff`
                          : `${CLEF_LABELS[c.clef] ?? c.clef} — entlang der Notenlinien verschieben`
                        : canSelectInControl
                          ? uiLanguage === 'en'
                            ? `${CLEF_LABELS[c.clef] ?? c.clef} — click to edit clef`
                            : `${CLEF_LABELS[c.clef] ?? c.clef} — klicken, um Notenschlüssel zu bearbeiten`
                          : CLEF_LABELS[c.clef] ?? c.clef}
                    </title>
                    <rect
                      x={clefBoxX}
                      y={c.yTop - 4}
                      width={clefBoxWidth}
                      height={Math.max(24, c.yBottom - c.yTop + 8)}
                      rx={4}
                      fill={pal.softFill}
                      stroke={pal.stroke}
                      strokeWidth={isSelected ? 2.6 : isCurr ? 2 : 1.5 + pal.strokeBoost}
                      strokeDasharray={isSelected ? '4 2' : undefined}
                      pointerEvents={canSelect || canSelectInControl ? 'all' : 'none'}
                    />
                    <rect
                      x={Math.max(4, clefBoxX)}
                      y={Math.max(2, c.yTop - 22)}
                      width={56}
                      height={16}
                      rx={3}
                      fill={pal.solidBadge}
                      pointerEvents={canSelect || canSelectInControl ? 'all' : 'none'}
                    />
                    <text
                      x={Math.max(8, clefBoxX + 5)}
                      y={Math.max(13, c.yTop - 10)}
                      fontSize={10}
                      fontWeight={600}
                      fill="#ffffff"
                      pointerEvents="none"
                    >
                      {CLEF_LABELS[c.clef] ?? c.clef}
                    </text>
                  </g>
                );
              })}

            {/* OMR STEP 4+ OVERLAY: Key Signature Boxes */}
            {isLayerVisible(4) &&
              keyBoxes.map((kb, idx) => {
                const isCurr = activeStep === 4;
                const isSelected =
                  (isCurr || isControlMode) &&
                  (selectedKeyBoxSystemIds ?? []).includes(kb.systemId);
                const pal = getLayerPalette(4, isSelected);
                const canSelect = isCurr && !isLocked && toolMode === 'select';
                const canEraseKey = (isCurr || isControlMode) && !isLocked && toolMode === 'erase';
                const canSelectInControl =
                  isControlMode && !isLocked && toolMode === 'select';
                const boxFifths = typeof kb.fifths === 'number' ? kb.fifths : keyFifths;
                const boxW = Math.max(boxFifths === 0 ? 8 : 18, kb.endX - kb.x);
                const boxH = Math.max(24, kb.yBottom - kb.yTop);
                const midY = kb.yTop + boxH / 2;
                const rightX = kb.x + boxW;
                return (
                  <g
                    key={`kb-${kb.systemId}-${idx}`}
                    opacity={isCurr ? 0.96 : pal.opacity}
                    style={{
                      cursor: canEraseKey
                        ? 'pointer'
                        : canSelect
                          ? 'ew-resize'
                          : canSelectInControl
                            ? 'pointer'
                            : 'default',
                    }}
                    onPointerDown={(e) => {
                      if (canEraseKey) {
                        e.stopPropagation();
                        onEraseElement?.({ kind: 'keybox', id: kb.systemId });
                        return;
                      }
                      if (canSelectInControl) {
                        e.stopPropagation();
                        onSelectKeyBox?.(kb.systemId, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      if (!canSelect) return;
                      e.stopPropagation();
                      if (e.shiftKey || e.ctrlKey || e.metaKey) {
                        onSelectKeyBox?.(kb.systemId, {
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey || e.metaKey,
                        });
                        return;
                      }
                      const sys = systems.find((s) => s.id === kb.systemId);
                      if (!sys) return;
                      const pt = clientToImageCoords(e.clientX, e.clientY);
                      const selIds = selectedKeyBoxSystemIds ?? [];
                      const multiDrag = isSelected && selIds.length > 1;
                      const activeIds = multiDrag ? selIds : [kb.systemId];
                      if (!isSelected) {
                        onSelectKeyBox?.(kb.systemId);
                      }
                      const origById: Record<
                        string,
                        { systemId: string; x: number; width: number; padTop: number; padBottom: number }
                      > = {};
                      for (const item of keyBoxes) {
                        if (!activeIds.includes(item.systemId)) continue;
                        const itemSys = systems.find((s) => s.id === item.systemId);
                        if (!itemSys) continue;
                        const midX = (item.x + item.endX) / 2;
                        const g = getSystemGeometryAtX(itemSys, midX);
                        origById[item.systemId] = {
                          systemId: item.systemId,
                          x: item.x,
                          width: Math.max(12, item.endX - item.x),
                          padTop: item.yTop - g.topY,
                          padBottom: item.yBottom - g.bottomY,
                        };
                      }
                      startHandleDrag(e, {
                        kind: 'keybox',
                        systemId: kb.systemId,
                        offsetX: kb.x - pt.x,
                        origX: kb.x,
                        origById,
                        didMove: false,
                        collapseOnNoMove: multiDrag,
                      });
                    }}
                  >
                    <title>
                      {canEraseKey
                        ? uiLanguage === 'en'
                          ? 'Click to remove key signature box (0 acc.)'
                          : 'Klicken, um Tonart-Rahmen zu entfernen (0 Vz.)'
                        : canSelect
                          ? uiLanguage === 'en'
                            ? 'Move key signature box along the staff (drag edges to resize)'
                            : 'Tonart-Rahmen entlang der Notenlinien verschieben (Ränder zum Vergrößern/Verkleinern)'
                          : canSelectInControl
                            ? uiLanguage === 'en'
                              ? 'Key signature — click to edit key signature'
                              : 'Tonart — klicken, um Tonart zu bearbeiten'
                            : undefined}
                    </title>
                    <rect
                      x={kb.x}
                      y={kb.yTop}
                      width={boxW}
                      height={boxH}
                      rx={4}
                      fill={pal.softFill}
                      stroke={pal.stroke}
                      strokeWidth={isSelected ? 2.6 : isCurr ? 2 : 1.5 + pal.strokeBoost}
                      strokeDasharray={isSelected ? '4 2' : undefined}
                      pointerEvents={canSelect || canEraseKey || canSelectInControl ? 'all' : 'none'}
                    />
                    <rect
                      x={kb.x}
                      y={Math.max(2, kb.yTop - 18)}
                      width={42}
                      height={15}
                      rx={3}
                      fill={pal.solidBadge}
                      pointerEvents={canSelect || canEraseKey || canSelectInControl ? 'all' : 'none'}
                    />
                    <text
                      x={kb.x + 5}
                      y={Math.max(12, kb.yTop - 7)}
                      fontSize={10}
                      fontWeight={600}
                      fill="#ffffff"
                      pointerEvents="none"
                    >
                      {boxFifths === 0
                        ? uiLanguage === 'en'
                          ? '0 acc.'
                          : '0 Vz.'
                        : boxFifths > 0
                          ? `${boxFifths}♯`
                          : `${Math.abs(boxFifths)}♭`}
                    </text>
                    {canSelect && (
                      <>
                        <circle
                          cx={kb.x}
                          cy={midY}
                          r={11}
                          fill="transparent"
                          className="cursor-ew-resize"
                          onPointerDown={(e) =>
                            startHandleDrag(e, {
                              kind: 'keybox-edge',
                              systemId: kb.systemId,
                              edge: 'left',
                              origX: kb.x,
                              origEndX: kb.endX,
                              didMove: false,
                            })
                          }
                        >
                          <title>
                            {uiLanguage === 'en'
                              ? 'Resize left edge of key box'
                              : 'Tonart-Rahmen links verschieben'}
                          </title>
                        </circle>
                        <circle
                          cx={kb.x}
                          cy={midY}
                          r={4.2}
                          fill="#ffffff"
                          stroke={pal.stroke}
                          strokeWidth={2}
                          pointerEvents="none"
                        />
                        <circle
                          cx={rightX}
                          cy={midY}
                          r={11}
                          fill="transparent"
                          className="cursor-ew-resize"
                          onPointerDown={(e) =>
                            startHandleDrag(e, {
                              kind: 'keybox-edge',
                              systemId: kb.systemId,
                              edge: 'right',
                              origX: kb.x,
                              origEndX: kb.endX,
                              didMove: false,
                            })
                          }
                        >
                          <title>
                            {uiLanguage === 'en'
                              ? 'Resize right edge of key box'
                              : 'Tonart-Rahmen rechts aufziehen/verkleinern'}
                          </title>
                        </circle>
                        <circle
                          cx={rightX}
                          cy={midY}
                          r={4.2}
                          fill="#ffffff"
                          stroke={pal.stroke}
                          strokeWidth={2}
                          pointerEvents="none"
                        />
                      </>
                    )}
                  </g>
                );
              })}

            {/* OMR STEP 5+ OVERLAY: Per-System Time Signature Boxes & Measure Beat Checks */}
            {(isLayerVisible(5) || isControlMode) && (() => {
              const isCurr = activeStep === 5;
              const canInteractTs = isCurr && !isLocked && toolMode !== 'pan';
              const canSelectTsInControl =
                isControlMode && !isLocked && toolMode === 'select';
              const canEraseTsInControl =
                isControlMode && !isLocked && toolMode === 'erase';
              return (
                <g>
                  {isLayerVisible(5) &&
                    visibleTimeSignatureEntries.map(({ sysId, ts }, idx) => {
                      const isSelected =
                        (isCurr || isControlMode) &&
                        (selectedTimeSignatureSystemIds ?? []).includes(sysId);
                      const pal = getLayerPalette(5, isSelected);
                      return (
                        <g
                          key={`ts-${sysId}-${idx}`}
                          opacity={isCurr ? 0.98 : pal.opacity}
                          style={{
                            cursor: isEraseMode
                              ? 'crosshair'
                              : canInteractTs
                                ? 'ew-resize'
                                : canSelectTsInControl
                                  ? 'pointer'
                                  : 'default',
                          }}
                          onPointerDown={(e) => {
                            if (canEraseTsInControl) {
                              e.stopPropagation();
                              onEraseElement?.({ kind: 'timesig', id: sysId });
                              return;
                            }
                            if (canSelectTsInControl) {
                              e.stopPropagation();
                              onSelectTimeSignature?.(sysId, {
                                shiftKey: e.shiftKey,
                                ctrlKey: e.ctrlKey || e.metaKey,
                              });
                              return;
                            }
                            if (!canInteractTs) return;
                            e.stopPropagation();
                            if (isEraseMode) {
                              onEraseElement?.({ kind: 'timesig', id: sysId });
                              return;
                            }
                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              onSelectTimeSignature?.(sysId, {
                                shiftKey: e.shiftKey,
                                ctrlKey: e.ctrlKey || e.metaKey,
                              });
                              return;
                            }
                            const sys = systems.find((s) => s.id === sysId);
                            if (!sys) return;
                            const pt = clientToImageCoords(e.clientX, e.clientY);
                            const selIds = selectedTimeSignatureSystemIds ?? [];
                            const multiDrag = isSelected && selIds.length > 1;
                            const activeIds = multiDrag ? selIds : [sysId];
                            if (!isSelected) {
                              onSelectTimeSignature?.(sysId);
                            }
                            const origById: Record<
                              string,
                              { systemId: string; x: number; padTop: number; padBottom: number }
                            > = {};
                            for (const entry of resolvedTimeSignatureEntries) {
                              if (!activeIds.includes(entry.sysId)) continue;
                              const tSys = systems.find((s) => s.id === entry.sysId);
                              if (!tSys) continue;
                              const g = getSystemGeometryAtX(tSys, entry.ts.x);
                              origById[entry.sysId] = {
                                systemId: entry.sysId,
                                x: entry.ts.x,
                                padTop: entry.ts.yTop - g.topY,
                                padBottom: entry.ts.yBottom - g.bottomY,
                              };
                            }
                            startHandleDrag(e, {
                              kind: 'timesig',
                              systemId: sysId,
                              offsetX: ts.x - pt.x,
                              origX: ts.x,
                              origById,
                              didMove: false,
                              collapseOnNoMove: multiDrag,
                            });
                          }}
                        >
                          <title>
                            {canInteractTs
                              ? uiLanguage === 'de'
                                ? `Taktart ${ts.beats}/${ts.beatType} — verschiebbar, Ränder zum Anpassen der Breite`
                                : `Time signature ${ts.beats}/${ts.beatType} — drag to move, drag handles to resize width`
                              : canSelectTsInControl
                                ? uiLanguage === 'de'
                                  ? `Taktart ${ts.beats}/${ts.beatType} — klicken, um Taktangabe zu bearbeiten`
                                  : `Time signature ${ts.beats}/${ts.beatType} — click to edit time signature`
                                : `${ts.beats}/${ts.beatType}`}
                          </title>
                          {(() => {
                            const tsW = Math.max(14, ts.width ?? 34);
                            const tsLeft = Math.max(4, ts.x - tsW / 2);
                            const tsRight = tsLeft + tsW;
                            const tsH = Math.max(28, ts.yBottom - ts.yTop + 8);
                            const tsTop = ts.yTop - 4;
                            const tsMidY = tsTop + tsH / 2;
                            return (
                              <>
                                <rect
                                  x={tsLeft}
                                  y={tsTop}
                                  width={tsW}
                                  height={tsH}
                                  rx={4}
                                  fill={pal.softFill}
                                  stroke={pal.stroke}
                                  strokeWidth={isSelected ? 2.6 : isCurr ? 2.2 : 1.6 + pal.strokeBoost}
                                  strokeDasharray={isSelected ? '4 2' : undefined}
                                  pointerEvents={canInteractTs || canSelectTsInControl ? 'all' : 'none'}
                                />
                                <rect
                                  x={tsLeft}
                                  y={Math.max(2, ts.yTop - 22)}
                                  width={42}
                                  height={16}
                                  rx={3}
                                  fill={pal.solidBadge}
                                  pointerEvents={canInteractTs || canSelectTsInControl ? 'all' : 'none'}
                                />
                                <text
                                  x={tsLeft + 5}
                                  y={Math.max(13, ts.yTop - 10)}
                                  fontSize={11}
                                  fontWeight={700}
                                  fontFamily="JetBrains Mono, monospace"
                                  fill="#ffffff"
                                  pointerEvents="none"
                                >
                                  {ts.beats}/{ts.beatType}
                                </text>
                                {canInteractTs && toolMode === 'select' && (
                                  <>
                                    <circle
                                      cx={tsLeft}
                                      cy={tsMidY}
                                      r={10}
                                      fill="transparent"
                                      className="cursor-ew-resize"
                                      onPointerDown={(e) =>
                                        startHandleDrag(e, {
                                          kind: 'timesig-edge',
                                          systemId: sysId,
                                          edge: 'left',
                                          origLeft: tsLeft,
                                          origRight: tsRight,
                                          didMove: false,
                                        })
                                      }
                                    />
                                    <circle
                                      cx={tsLeft}
                                      cy={tsMidY}
                                      r={4}
                                      fill="#ffffff"
                                      stroke={pal.stroke}
                                      strokeWidth={2}
                                      pointerEvents="none"
                                    />
                                    <circle
                                      cx={tsRight}
                                      cy={tsMidY}
                                      r={10}
                                      fill="transparent"
                                      className="cursor-ew-resize"
                                      onPointerDown={(e) =>
                                        startHandleDrag(e, {
                                          kind: 'timesig-edge',
                                          systemId: sysId,
                                          edge: 'right',
                                          origLeft: tsLeft,
                                          origRight: tsRight,
                                          didMove: false,
                                        })
                                      }
                                    />
                                    <circle
                                      cx={tsRight}
                                      cy={tsMidY}
                                      r={4}
                                      fill="#ffffff"
                                      stroke={pal.stroke}
                                      strokeWidth={2}
                                      pointerEvents="none"
                                    />
                                  </>
                                )}
                              </>
                            );
                          })()}
                        </g>
                      );
                    })}

                  {(isControlMode ||
                    activeStep === 7 ||
                    activeStep === 8 ||
                    activeStep === 9 ||
                    (activeStep === 5 && (noteheads.length > 0 || rests.length > 0))) &&
                    measureBadges.map((mb, idx) => {
                      const expB = mb.expectedBeats ?? timeSignature.beats;
                      const label = mb.missingSegment
                        ? uiLanguage === 'en'
                          ? 'Barline?'
                          : 'Taktstrich?'
                        : mb.isPickup
                          ? mb.hasVoice2
                            ? `${uiLanguage === 'en' ? 'Pkp.' : 'Auft.'} ${mb.v1}|${mb.v2}`
                            : `${uiLanguage === 'en' ? 'Pkp.' : 'Auft.'} ${mb.v1}/${expB}`
                          : mb.hasVoice2
                            ? `${uiLanguage === 'en' ? 'V' : 'S'}1:${mb.v1} ${uiLanguage === 'en' ? 'V' : 'S'}2:${mb.v2}`
                            : `${mb.v1}/${expB}`;
                      const bw = Math.max(36, label.length * 6.2 + 8);
                      return (
                        <g key={`mb-${idx}`}>
                          <rect
                            x={mb.x - bw / 2}
                            y={Math.max(2, mb.y - 11)}
                            width={bw}
                            height={14}
                            rx={3}
                            fill={mb.ok ? '#f0fdf4' : '#fef3c7'}
                            stroke={mb.ok ? '#16a34a' : '#d97706'}
                            strokeWidth={1}
                          />
                          <text
                            x={mb.x}
                            y={Math.max(12, mb.y - 1)}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight={700}
                            fontFamily="JetBrains Mono, monospace"
                            fill={mb.ok ? '#15803d' : '#92400e'}
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}
                </g>
              );
            })()}

            {/* Topmost interactive erase layers for detected ledger lines & beam spans */}
            {showLedgerLines &&
              isLayerVisible(6) &&
              eraseTargetOverlay === 'ledger' &&
              !isLocked &&
              ledgerLines.map((ll) => {
                const sys = systems.find((s) => s.id === ll.systemId);
                if (!sys) return null;
                const y0 = staffPosToY(sys, ll.x0, ll.staffPos);
                const y1 = staffPosToY(sys, ll.x1, ll.staffPos);
                return (
                  <g
                    key={`erase-${ll.id}`}
                    className="cursor-crosshair"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onEraseLedgerLine?.(ll.id);
                    }}
                  >
                    <line
                      x1={ll.x0 - 3}
                      y1={y0}
                      x2={ll.x1 + 3}
                      y2={y1}
                      stroke="transparent"
                      strokeWidth={Math.max(12, getSystemGeometryAtX(sys, (ll.x0 + ll.x1) / 2).lineGap * 0.95)}
                      strokeLinecap="round"
                      pointerEvents="stroke"
                    />
                    <line
                      x1={ll.x0 - 2}
                      y1={y0}
                      x2={ll.x1 + 2}
                      y2={y1}
                      stroke="#dc2626"
                      strokeWidth={Math.max(4, (sys.lineThickness || 2) * 2.2)}
                      strokeLinecap="round"
                      opacity={0.35}
                      pointerEvents="none"
                    />
                    <line
                      x1={ll.x0 - 2}
                      y1={y0}
                      x2={ll.x1 + 2}
                      y2={y1}
                      stroke="#b91c1c"
                      strokeWidth={Math.max(2, (sys.lineThickness || 2) * 1.0)}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  </g>
                );
              })}

            {showBeamSpans &&
              isLayerVisible(6) &&
              eraseTargetOverlay === 'beam' &&
              !isLocked &&
              beamSpans.map((bs) => {
                const halfT = Math.max(3, bs.meanThickness * 0.5 + 1.5);
                const hitHalfT = Math.max(8, bs.meanThickness * 0.5 + 5);
                const pts = `${bs.startX},${bs.startY - halfT} ${bs.endX},${bs.endY - halfT} ${bs.endX},${bs.endY + halfT} ${bs.startX},${bs.startY + halfT}`;
                const hitPts = `${bs.startX - 2},${bs.startY - hitHalfT} ${bs.endX + 2},${bs.endY - hitHalfT} ${bs.endX + 2},${bs.endY + hitHalfT} ${bs.startX - 2},${bs.startY + hitHalfT}`;
                return (
                  <g
                    key={`erase-${bs.id}`}
                    className="cursor-crosshair"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onEraseBeamSpan?.(bs.id);
                    }}
                  >
                    <polygon points={hitPts} fill="transparent" pointerEvents="all" />
                    <polygon
                      points={pts}
                      fill="rgba(220, 38, 38, 0.34)"
                      stroke="#b91c1c"
                      strokeWidth={1.6}
                      pointerEvents="none"
                    />
                  </g>
                );
              })}

            {/* MOUSEOVER INPUT PREVIEW IN VIOLET (#7c3aed) */}
            {!isLocked && toolMode === 'add' && hoverPt && !drag && (() => {
              if (activeStep === 1) {
                const repHeight =
                  systems.length > 0
                    ? (() => {
                        const hs = systems
                          .map((s) =>
                            Math.max(
                              24,
                              (s.leftBottomY - s.leftTopY + (s.rightBottomY - s.rightTopY)) / 2
                            )
                          )
                          .sort((a, b) => a - b);
                        return Math.round(hs[Math.floor(hs.length / 2)]);
                      })()
                    : Math.min(96, Math.max(36, Math.round(imageHeight * 0.032)));
                const repWidth =
                  systems.length > 0
                    ? (() => {
                        const ws = systems
                          .map((s) => Math.max(80, s.rightX - s.leftX))
                          .sort((a, b) => a - b);
                        return Math.round(ws[Math.floor(ws.length / 2)]);
                      })()
                    : Math.round(imageWidth * 0.85);
                const h = Math.max(28, repHeight);
                const w = Math.max(40, Math.round(repWidth * 0.1));
                const x0 = Math.max(4, Math.min(imageWidth - 46, Math.round(hoverPt.x)));
                const x1 = Math.min(imageWidth - 4, x0 + w);
                const drawW = Math.max(40, x1 - x0);
                const y0 = Math.max(4, Math.min(imageHeight - h - 4, Math.round(hoverPt.y - h / 2)));
                const midY = y0 + h / 2;
                return (
                  <g pointerEvents="none" opacity={0.85}>
                    <rect
                      x={x0}
                      y={y0}
                      width={drawW}
                      height={h}
                      fill="rgba(124, 58, 237, 0.14)"
                      stroke="none"
                    />
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <line
                        key={`hover-sys-${idx}`}
                        x1={x0}
                        y1={y0 + (h * idx) / 4}
                        x2={x0 + drawW}
                        y2={y0 + (h * idx) / 4}
                        stroke="#7c3aed"
                        strokeWidth={2.1}
                      />
                    ))}
                    <line x1={x0} y1={y0} x2={x0} y2={y0 + h} stroke="#7c3aed" strokeWidth={2.5} />
                    <line
                      x1={x0 + drawW}
                      y1={y0}
                      x2={x0 + drawW}
                      y2={y0 + h}
                      stroke="#7c3aed"
                      strokeWidth={2.5}
                    />
                    <circle
                      cx={x0}
                      cy={midY}
                      r={8}
                      fill="#ffffff"
                      stroke="#7c3aed"
                      strokeWidth={2.5}
                    />
                    <circle
                      cx={x0 + drawW}
                      cy={midY}
                      r={8}
                      fill="#ffffff"
                      stroke="#7c3aed"
                      strokeWidth={2.5}
                    />
                  </g>
                );
              }

              const sys = findNearestSystemAtPoint(hoverPt.x, hoverPt.y);
              if (!sys) return null;

              if (activeStep === 2) {
                const cx = Math.round(Math.max(sys.leftX + 4, Math.min(sys.rightX - 4, hoverPt.x)));
                const geom = getSystemGeometryAtX(sys, cx);
                const g = Math.max(6, geom.lineGap);
                const thinW = Math.min(3.0, Math.max(1.4, g * 0.16));
                const thickW = Math.min(9.5, Math.max(4.0, g * 0.5));
                const gapW = Math.min(7.5, Math.max(3.0, g * 0.36));
                const dotR = Math.min(4.2, Math.max(2.1, g * 0.2));
                const dotGap = Math.max(2.4, g * 0.26);
                const y0 = geom.topY - 8;
                const y1 = geom.bottomY + 8;
                const dotY1 = (geom.lines[1] + geom.lines[2]) / 2;
                const dotY2 = (geom.lines[2] + geom.lines[3]) / 2;
                const barH = y1 - y0;
                return (
                  <g pointerEvents="none" opacity={0.85}>
                    {barlineInputPreset === 'single' && (
                      <rect x={cx - thinW / 2} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                    )}
                    {barlineInputPreset === 'double' && (
                      <>
                        <rect x={cx - (thinW + gapW + thinW) / 2} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                        <rect x={cx + gapW / 2} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                      </>
                    )}
                    {barlineInputPreset === 'final' && (
                      <>
                        <rect x={cx - (thinW + gapW + thickW) / 2} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                        <rect x={cx - (thinW + gapW + thickW) / 2 + thinW + gapW} y={y0} width={thickW} height={barH} fill="#7c3aed" />
                      </>
                    )}
                    {barlineInputPreset === 'repeat-start' && (
                      <>
                        <rect x={cx - (thickW + gapW + thinW) / 2} y={y0} width={thickW} height={barH} fill="#7c3aed" />
                        <rect x={cx - (thickW + gapW + thinW) / 2 + thickW + gapW} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                        <circle cx={cx + (thickW + gapW + thinW) / 2 + dotGap + dotR} cy={dotY1} r={dotR} fill="#7c3aed" />
                        <circle cx={cx + (thickW + gapW + thinW) / 2 + dotGap + dotR} cy={dotY2} r={dotR} fill="#7c3aed" />
                      </>
                    )}
                    {barlineInputPreset === 'repeat-end' && (
                      <>
                        <circle cx={cx - (thinW + gapW + thickW) / 2 - dotGap - dotR} cy={dotY1} r={dotR} fill="#7c3aed" />
                        <circle cx={cx - (thinW + gapW + thickW) / 2 - dotGap - dotR} cy={dotY2} r={dotR} fill="#7c3aed" />
                        <rect x={cx - (thinW + gapW + thickW) / 2} y={y0} width={thinW} height={barH} fill="#7c3aed" />
                        <rect x={cx - (thinW + gapW + thickW) / 2 + thinW + gapW} y={y0} width={thickW} height={barH} fill="#7c3aed" />
                      </>
                    )}
                    <circle
                      cx={cx}
                      cy={geom.topY - 12}
                      r={5}
                      fill="#ffffff"
                      stroke="#7c3aed"
                      strokeWidth={2}
                    />
                  </g>
                );
              }

              if (activeStep === 6 || (isControlMode && controlInputMode === 'note')) {
                const cx = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, hoverPt.x)));
                const staffPos = yToStaffPos(sys, cx, hoverPt.y);
                const cy = staffPosToY(sys, cx, staffPos);
                const geom = getSystemGeometryAtX(sys, cx);
                const g = geom.lineGap;
                const rx = Math.max(4.5, g * 0.54);
                const ry = Math.max(3.4, g * 0.4);
                const ledgers: number[] = [];
                if (staffPos <= -2) {
                  for (let lp = -2; lp >= staffPos; lp -= 2) ledgers.push(staffPosToY(sys, cx, lp));
                }
                if (staffPos >= 10) {
                  for (let lp = 10; lp <= staffPos; lp += 2) ledgers.push(staffPosToY(sys, cx, lp));
                }
                const stemUp = staffPos < 4;
                const stemX = stemUp ? cx + rx * 0.9 : cx - rx * 0.9;
                const tipY = stemUp ? cy - g * 3 : cy + g * 3;
                return (
                  <g pointerEvents="none" opacity={0.88}>
                    {ledgers.map((ly, idx) => (
                      <line
                        key={`hover-led-${idx}`}
                        x1={cx - rx * 1.45}
                        y1={ly}
                        x2={cx + rx * 1.45}
                        y2={ly}
                        stroke="#7c3aed"
                        strokeWidth={1.5}
                      />
                    ))}
                    <line
                      x1={stemX}
                      y1={cy}
                      x2={stemX}
                      y2={tipY}
                      stroke="#7c3aed"
                      strokeWidth={1.8}
                      strokeDasharray="3 2"
                    />
                    <ellipse
                      cx={cx}
                      cy={cy}
                      rx={rx}
                      ry={ry}
                      transform={`rotate(-14 ${cx} ${cy})`}
                      fill="rgba(124, 58, 237, 0.84)"
                      stroke="#6d28d9"
                      strokeWidth={2}
                    />
                  </g>
                );
              }

              if (activeStep === 9 || (isControlMode && controlInputMode === 'rest')) {
                const cx = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, hoverPt.x)));
                const geom = getSystemGeometryAtX(sys, cx);
                const g = geom.lineGap;
                const rType = restInputPreset.restType;
                const rDots = restInputPreset.dots;
                const rVoices = restInputPreset.voices.length > 0 ? restInputPreset.voices : ([1] as VoiceNumber[]);
                const tagText = `P ${REST_SHORT_LABELS[rType]}${rDots > 0 ? '.'.repeat(rDots) : ''} · St.${rVoices.join('+')}`;
                const tagW = Math.max(40, tagText.length * 5.6 + 10);
                return (
                  <g pointerEvents="none" opacity={0.88}>
                    {rType === 'whole' ? (
                      <rect
                        x={cx - g * 0.45}
                        y={geom.lines[1]}
                        width={g * 0.9}
                        height={g * 0.46}
                        fill="#7c3aed"
                        rx={1}
                      />
                    ) : rType === 'half' ? (
                      <rect
                        x={cx - g * 0.45}
                        y={geom.lines[2] - g * 0.46}
                        width={g * 0.9}
                        height={g * 0.46}
                        fill="#7c3aed"
                        rx={1}
                      />
                    ) : (
                      <path
                        d={`M ${cx - g * 0.22} ${geom.lines[0] + g * 0.4} L ${cx + g * 0.28} ${geom.lines[1] + g * 0.25} L ${cx - g * 0.25} ${geom.lines[2]} L ${cx + g * 0.25} ${geom.lines[3] - g * 0.2} Q ${cx - g * 0.35} ${geom.lines[3] + g * 0.25} ${cx + g * 0.08} ${geom.lines[4] - g * 0.2}`}
                        fill="none"
                        stroke="#7c3aed"
                        strokeWidth={Math.max(2.2, g * 0.26)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {rDots >= 1 && (
                      <circle cx={cx + g * 0.85} cy={geom.lines[1] + g * 0.5} r={3.2} fill="#7c3aed" />
                    )}
                    {rDots === 2 && (
                      <circle cx={cx + g * 1.45} cy={geom.lines[1] + g * 0.5} r={3.2} fill="#7c3aed" />
                    )}
                    <rect
                      x={cx - tagW / 2}
                      y={geom.bottomY + g * 0.55}
                      width={tagW}
                      height={14}
                      rx={3}
                      fill="#f5f3ff"
                      stroke="#7c3aed"
                      strokeWidth={1}
                    />
                    <text
                      x={cx}
                      y={geom.bottomY + g * 0.55 + 10.5}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                      fill="#6d28d9"
                    >
                      {tagText}
                    </text>
                  </g>
                );
              }

              if (activeStep === 4 || (isControlMode && controlInputMode === 'key')) {
                if (keyBoxes.some((kb) => kb.systemId === sys.id)) return null;
                const g = getSystemGeometryAtX(sys, sys.leftX);
                const clef = clefs.find((c) => c.systemId === sys.id);
                const startX = Math.round(clef ? clef.x + (clef.width ?? g.lineGap * 2.2) + 4 : sys.leftX + g.lineGap * 2.8);
                const w = Math.max(8, Math.round(g.lineGap * 0.7));
                const yTop = Math.round(g.topY - g.lineGap * 0.5);
                const yBot = Math.round(g.bottomY + g.lineGap * 0.5);
                return (
                  <g pointerEvents="none" opacity={0.9}>
                    <rect
                      x={startX}
                      y={yTop}
                      width={w}
                      height={Math.max(24, yBot - yTop)}
                      rx={3}
                      fill="rgba(124, 58, 237, 0.16)"
                      stroke="#7c3aed"
                      strokeWidth={1.8}
                      strokeDasharray="4 2"
                    />
                    <rect
                      x={startX}
                      y={Math.max(2, yTop - 17)}
                      width={52}
                      height={15}
                      rx={3}
                      fill="#7c3aed"
                    />
                    <text x={startX + 6} y={Math.max(12.5, yTop - 6)} fontSize={9.5} fontWeight={700} fill="#ffffff">
                      {uiLanguage === 'en' ? '+ 0 acc.' : '+ 0 Vz.'}
                    </text>
                  </g>
                );
              }

              if (activeStep === 5 || (isControlMode && controlInputMode === 'time')) {
                const existing = resolvedTimeSignatureEntries.find((entry) => entry.sysId === sys.id)?.ts;
                if (existing && !existing.cleared && existing.detectedBy !== 'inherited') return null;
                const cx = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, hoverPt.x)));
                const g = getSystemGeometryAtX(sys, cx);
                const w = Math.max(18, Math.round(g.lineGap * 1.9));
                const x0 = Math.round(cx - w / 2);
                const yTop = Math.round(g.topY - g.lineGap * 0.35);
                const yBot = Math.round(g.bottomY + g.lineGap * 0.35);
                const midY = (yTop + yBot) / 2;
                const fontSize = Math.max(11, Math.round(g.lineGap * 1.55));
                const labelText = `+ ${timeSignatureInputPreset.beats}/${timeSignatureInputPreset.beatType}`;
                const badgeW = Math.max(38, labelText.length * 6.5 + 10);
                return (
                  <g pointerEvents="none" opacity={0.9}>
                    <rect
                      x={x0}
                      y={yTop}
                      width={w}
                      height={Math.max(24, yBot - yTop)}
                      rx={3}
                      fill="rgba(124, 58, 237, 0.16)"
                      stroke="#7c3aed"
                      strokeWidth={1.8}
                      strokeDasharray="4 2"
                    />
                    <text
                      x={cx}
                      y={midY - g.lineGap * 0.35}
                      textAnchor="middle"
                      fontSize={fontSize}
                      fontWeight={700}
                      fill="#6d28d9"
                    >
                      {timeSignatureInputPreset.beats}
                    </text>
                    <text
                      x={cx}
                      y={midY + g.lineGap * 1.25}
                      textAnchor="middle"
                      fontSize={fontSize}
                      fontWeight={700}
                      fill="#6d28d9"
                    >
                      {timeSignatureInputPreset.beatType}
                    </text>
                    <rect
                      x={Math.round(cx - badgeW / 2)}
                      y={Math.max(2, yTop - 17)}
                      width={badgeW}
                      height={15}
                      rx={3}
                      fill="#7c3aed"
                    />
                    <text
                      x={cx}
                      y={Math.max(12.5, yTop - 6)}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              }

              if ((isHarmonyMode && !isEditingHarmonyBands) || (isControlMode && controlInputMode === 'harmony')) {
                if (hoveredNoteheadId) return null;
                const cx = Math.round(Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, hoverPt.x)));
                const geom = getSystemGeometryAtX(sys, cx);
                const chipH = Math.max(18, Math.round(geom.lineGap * 1.55));
                const label = (harmonyDraftText || 'C').trim() || 'C';
                const chipW = Math.max(28, label.length * 8.5 + 14);
                const chipY = Math.max(
                  4,
                  Math.min(Math.round(geom.topY - 8), Math.round(hoverPt.y - chipH / 2))
                );
                return (
                  <g pointerEvents="none" opacity={0.84}>
                    <rect
                      x={cx - chipW / 2}
                      y={chipY}
                      width={chipW}
                      height={chipH}
                      rx={5}
                      fill="#f5f3ff"
                      stroke="#7c3aed"
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                    <text
                      x={cx}
                      y={chipY + chipH * 0.72}
                      textAnchor="middle"
                      fontSize={Math.max(11, Math.round(geom.lineGap * 1.0))}
                      fontWeight={700}
                      fontFamily="Inter, system-ui, sans-serif"
                      fill="#6d28d9"
                    >
                      {label}
                    </text>
                  </g>
                );
              }

              if (isEditingHarmonyBands) {
                if (sys.chordsEnabled !== false && harmonySearchBands[sys.id]) return null;
                const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                const staffTop = Math.min(sys.leftTopY, sys.rightTopY);
                const yTop = Math.max(4, Math.round(staffTop - g.lineGap * 5.2));
                const yBot = Math.max(yTop + 16, Math.round(staffTop - g.lineGap * 0.35));
                const bw = Math.max(40, sys.rightX - sys.leftX);
                const previewIdx = systems.findIndex((s) => s.id === sys.id);
                const previewLabel =
                  uiLanguage === 'de'
                    ? `+ Suchbereich Z${previewIdx >= 0 ? previewIdx + 1 : '?'}`
                    : `+ Band S${previewIdx >= 0 ? previewIdx + 1 : '?'}`;
                return (
                  <g pointerEvents="none" opacity={0.9}>
                    <rect
                      x={sys.leftX}
                      y={yTop}
                      width={bw}
                      height={Math.max(16, yBot - yTop)}
                      rx={3}
                      fill="rgba(124, 58, 237, 0.12)"
                      stroke="#7c3aed"
                      strokeWidth={1.8}
                      strokeDasharray="6 3"
                    />
                    <rect
                      x={sys.leftX + 4}
                      y={yTop + 3}
                      width={previewLabel.length * 6.0 + 12}
                      height={15}
                      rx={3}
                      fill="#7c3aed"
                    />
                    <text x={sys.leftX + 10} y={yTop + 14} fontSize={9.5} fontWeight={700} fill="#ffffff">
                      {previewLabel}
                    </text>
                  </g>
                );
              }

              if (isEditingLyricBands) {
                if (sys.lyricsEnabled !== false && lyricSearchBands[sys.id]) return null;
                const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                const staffBot = Math.max(sys.leftBottomY, sys.rightBottomY);
                const yTop = Math.round(staffBot + g.lineGap * 0.55);
                const yBot = Math.min(
                  imageHeight - 4,
                  Math.max(yTop + 28, Math.round(staffBot + g.lineGap * 5.2))
                );
                const bw = Math.max(40, sys.rightX - sys.leftX);
                const previewIdx = systems.findIndex((s) => s.id === sys.id);
                const previewLabel =
                  uiLanguage === 'de'
                    ? `+ Textbereich Z${previewIdx >= 0 ? previewIdx + 1 : '?'}`
                    : `+ Lyric band S${previewIdx >= 0 ? previewIdx + 1 : '?'}`;
                return (
                  <g pointerEvents="none" opacity={0.9}>
                    <rect
                      x={sys.leftX}
                      y={yTop}
                      width={bw}
                      height={Math.max(18, yBot - yTop)}
                      rx={3}
                      fill="rgba(124, 58, 237, 0.12)"
                      stroke="#7c3aed"
                      strokeWidth={1.8}
                      strokeDasharray="6 3"
                    />
                    <rect
                      x={sys.leftX + 4}
                      y={Math.max(2, yTop - 17)}
                      width={previewLabel.length * 6.0 + 12}
                      height={15}
                      rx={3}
                      fill="#7c3aed"
                    />
                    <text
                      x={sys.leftX + 10}
                      y={Math.max(12.5, yTop - 6)}
                      fontSize={9.5}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {previewLabel}
                    </text>
                  </g>
                );
              }

              return null;
            })()}

            {/* BOX ZOOM MARQUEE RECTANGLE */}
            {drag?.kind === 'zoom-box' && drag.didMove && (() => {
              const x = Math.min(drag.startX, drag.currX);
              const y = Math.min(drag.startY, drag.currY);
              const w = Math.max(1, Math.abs(drag.currX - drag.startX));
              const h = Math.max(1, Math.abs(drag.currY - drag.startY));
              const inv = 1 / Math.max(0.35, clampedZoom);
              return (
                <g pointerEvents="none">
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="rgba(37, 99, 235, 0.14)"
                    stroke="#2563eb"
                    strokeWidth={1.8 * inv}
                    strokeDasharray={`${5 * inv} ${3 * inv}`}
                    rx={2 * inv}
                  />
                </g>
              );
            })()}

            {/* SHIFT-DRAG MARQUEE SELECTION BOX */}
            {drag?.kind === 'marquee' && drag.didMove && (() => {
              const x = Math.min(drag.startX, drag.currX);
              const y = Math.min(drag.startY, drag.currY);
              const w = Math.max(1, Math.abs(drag.currX - drag.startX));
              const h = Math.max(1, Math.abs(drag.currY - drag.startY));
              const matches = getMarqueeMatches({
                minX: x,
                minY: y,
                maxX: x + w,
                maxY: y + h,
              });
              const count =
                (matches.systems?.length ?? 0) +
                (matches.barlines?.length ?? 0) +
                (matches.noteheads?.length ?? 0) +
                (matches.beams?.length ?? 0) +
                (matches.rests?.length ?? 0) +
                (matches.arcs?.length ?? 0) +
                (matches.clefs?.length ?? 0) +
                (matches.keyBoxes?.length ?? 0) +
                (matches.timeSignatures?.length ?? 0) +
                (matches.lyricBands?.length ?? 0);
              const inv = 1 / Math.max(0.35, clampedZoom);
              const label = count === 1 ? '1 Element' : `${count} Elemente`;
              const fontSize = Math.round(11 * inv * 10) / 10;
              const pillW = Math.max(54 * inv, (label.length * 6.4 + 12) * inv);
              const pillH = 18 * inv;
              const pillX = Math.min(imageWidth - pillW - 2, x + w - pillW);
              const pillY = y + h + 4 * inv + pillH <= imageHeight ? y + h + 4 * inv : Math.max(2, y - pillH - 4 * inv);
              return (
                <g pointerEvents="none">
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="rgba(37, 99, 235, 0.12)"
                    stroke="#2563eb"
                    strokeWidth={1.6 * inv}
                    strokeDasharray={`${5 * inv} ${3 * inv}`}
                    rx={2 * inv}
                  />
                  <rect
                    x={Math.max(2, pillX)}
                    y={pillY}
                    width={pillW}
                    height={pillH}
                    rx={4 * inv}
                    fill={count > 0 ? '#1d4ed8' : '#475569'}
                  />
                  <text
                    x={Math.max(2, pillX) + pillW / 2}
                    y={pillY + pillH * 0.7}
                    textAnchor="middle"
                    fontSize={fontSize}
                    fontWeight={600}
                    fill="#ffffff"
                  >
                    {label}
                  </text>
                </g>
              );
            })()}

            {/* Adjustable chord search bands above staves */}
            {showHarmonySearchBands && isHarmonyMode && (
              <g data-layer="harmony-search-bands">
                {systems.map((sys, sIdx) => {
                  if (sys.chordsEnabled === false) return null;
                  const band = harmonySearchBands[sys.id];
                  if (!band) return null;
                  const bandH = Math.max(14, band.bottomY - band.topY);
                  const bw = Math.max(40, sys.rightX - sys.leftX);
                  const labelText =
                    uiLanguage === 'de'
                      ? `Suchbereich Z${sIdx + 1}`
                      : `Search band S${sIdx + 1}`;
                  const canDragBand = !isLocked && toolMode === 'select';
                  const canEraseBand = !isLocked && toolMode === 'erase';
                  const isEraseHover = canEraseBand && hoveredHarmonyBandId === sys.id;
                  const bandStroke = isEraseHover ? '#dc2626' : '#16a34a';
                  const bandFill = isEraseHover
                    ? 'rgba(220, 38, 38, 0.20)'
                    : 'rgba(22, 163, 74, 0.10)';
                  const badgeBg = isEraseHover ? '#b91c1c' : '#15803d';

                  return (
                    <g
                      key={`hband-${sys.id}`}
                      onPointerEnter={() => {
                        if (canEraseBand) setHoveredHarmonyBandId(sys.id);
                      }}
                      onPointerLeave={() => {
                        setHoveredHarmonyBandId((prev) => (prev === sys.id ? null : prev));
                      }}
                    >
                      {/* Body drag handle */}
                      <rect
                        x={sys.leftX}
                        y={band.topY}
                        width={bw}
                        height={bandH}
                        rx={3}
                        fill={bandFill}
                        stroke={bandStroke}
                        strokeWidth={isEraseHover ? 2.1 : 1.6}
                        strokeDasharray="6 3"
                        style={{
                          cursor: canEraseBand
                            ? 'pointer'
                            : canDragBand
                              ? 'ns-resize'
                              : 'default',
                        }}
                        onPointerDown={(e) => {
                          if (canEraseBand) {
                            e.stopPropagation();
                            setHoveredHarmonyBandId(null);
                            onDeleteHarmonyBand?.(sys.id);
                            return;
                          }
                          if (!canDragBand) return;
                          e.stopPropagation();
                          startHandleDrag(e, {
                            kind: 'harmony-band',
                            systemId: sys.id,
                            mode: 'move',
                            startY: clientToImageCoords(e.clientX, e.clientY).y,
                            origTopY: band.topY,
                            origBottomY: band.bottomY,
                            didMove: false,
                          });
                        }}
                      />
                      {/* Top edge resize bar */}
                      {canDragBand && (
                        <g
                          style={{ cursor: 'n-resize' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            startHandleDrag(e, {
                              kind: 'harmony-band',
                              systemId: sys.id,
                              mode: 'top',
                              startY: clientToImageCoords(e.clientX, e.clientY).y,
                              origTopY: band.topY,
                              origBottomY: band.bottomY,
                              didMove: false,
                            });
                          }}
                        >
                          <rect
                            x={sys.leftX}
                            y={band.topY - 5}
                            width={bw}
                            height={10}
                            fill="transparent"
                          />
                          <rect
                            x={sys.leftX + bw / 2 - 22}
                            y={band.topY - 3.5}
                            width={44}
                            height={7}
                            rx={3.5}
                            fill={bandStroke}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                      {/* Bottom edge resize bar */}
                      {canDragBand && (
                        <g
                          style={{ cursor: 's-resize' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            startHandleDrag(e, {
                              kind: 'harmony-band',
                              systemId: sys.id,
                              mode: 'bottom',
                              startY: clientToImageCoords(e.clientX, e.clientY).y,
                              origTopY: band.topY,
                              origBottomY: band.bottomY,
                              didMove: false,
                            });
                          }}
                        >
                          <rect
                            x={sys.leftX}
                            y={band.bottomY - 5}
                            width={bw}
                            height={10}
                            fill="transparent"
                          />
                          <rect
                            x={sys.leftX + bw / 2 - 22}
                            y={band.bottomY - 3.5}
                            width={44}
                            height={7}
                            rx={3.5}
                            fill={bandStroke}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                      {/* Compact badge at left edge */}
                      <rect
                        x={sys.leftX + 4}
                        y={band.topY + 3}
                        width={labelText.length * 6.2 + 12}
                        height={16}
                        rx={3}
                        fill={badgeBg}
                        pointerEvents="none"
                      />
                      <text
                        x={sys.leftX + 10}
                        y={band.topY + 14}
                        fontSize={10}
                        fontWeight={600}
                        fill="#ffffff"
                        pointerEvents="none"
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* Chord symbols (harmonies) overlay layer */}
            {harmonies.length > 0 && (isHarmonyMode || isControlMode || isLyricsMode) && (
              <g
                data-layer="harmonies"
                pointerEvents={isEditingHarmonyBands ? 'none' : undefined}
                opacity={isEditingHarmonyBands ? 0.38 : 1}
              >
                {harmonies.map((h) => {
                  const sys = systems.find((s) => s.id === h.systemId);
                  if (!sys) return null;
                  const cx = h.x + Math.max(24, h.width) / 2;
                  const geom = getSystemGeometryAtX(sys, cx);
                  const isSel = selectedHarmonyId === h.id;
                  const chipH = Math.max(18, Math.round(geom.lineGap * 1.55));
                  const chipW = Math.max(
                    28,
                    Math.max(h.width + 10, h.displayText.length * 8.5 + 14)
                  );
                  const chipX = h.x - (chipW - h.width) / 2;
                  // Keep chip at the actual detected or dragged chord Y height above the staff
                  const chipY = Math.max(4, Math.min(Math.round(geom.topY - 8), h.y));
                  const anchorNote = h.anchorNoteId
                    ? noteheads.find((n) => n.id === h.anchorNoteId)
                    : undefined;
                  const anchorRest =
                    !anchorNote && h.anchorNoteId
                      ? rests.find((r) => r.id === h.anchorNoteId)
                      : undefined;
                  const anchorX = anchorNote?.x ?? anchorRest?.x;
                  const anchorY = anchorNote?.y ?? anchorRest?.y;
                  const interactive =
                    ((isHarmonyMode && !isEditingHarmonyBands) ||
                      (isControlMode && toolMode !== 'add')) &&
                    !isLocked;
                  const canSwitchToHarmonyInControl = false;
                  const chipStroke = isSel
                    ? '#991b1b'
                    : isHarmonyMode
                      ? '#16a34a'
                      : '#2563eb';
                  const chipFill = isSel
                    ? '#dc2626'
                    : isHarmonyMode
                      ? 'rgba(240, 253, 244, 0.94)'
                      : interactive
                        ? 'rgba(239, 246, 255, 0.94)'
                        : 'rgba(239, 246, 255, 0.80)';
                  const chipTextColor = isSel
                    ? '#ffffff'
                    : isHarmonyMode
                      ? '#14532d'
                      : '#1e3a8a';
                  const anchorStroke = isSel
                    ? '#dc2626'
                    : isHarmonyMode
                      ? 'rgba(21, 128, 61, 0.90)'
                      : 'rgba(29, 78, 216, 0.82)';

                  const isEditingThis = interactive && editingHarmonyId === h.id;
                  const inputW = Math.max(chipW + 20, Math.round(Math.max(64, geom.lineGap * 3.8)));
                  const inputH = Math.max(chipH + 4, 24);
                  const inputX = Math.max(2, Math.min(imageWidth - inputW - 2, chipX + chipW / 2 - inputW / 2));
                  const inputY = Math.max(2, chipY - 2);
                  const fontPx = Math.max(11, Math.round(geom.lineGap * 1.0));

                  return (
                    <g key={h.id}>
                      {anchorX !== undefined && anchorY !== undefined && (
                        <g pointerEvents="none">
                          <line
                            x1={chipX + chipW / 2}
                            y1={chipY + chipH}
                            x2={anchorX}
                            y2={anchorY}
                            stroke="rgba(255, 255, 255, 0.86)"
                            strokeWidth={isSel ? 4.4 : 3.6}
                            strokeLinecap="round"
                          />
                          <line
                            x1={chipX + chipW / 2}
                            y1={chipY + chipH}
                            x2={anchorX}
                            y2={anchorY}
                            stroke={anchorStroke}
                            strokeWidth={isSel ? 2.4 : 1.85}
                            strokeDasharray={isSel ? '5 2.5' : '4 2.5'}
                            strokeLinecap="round"
                          />
                          <circle
                            cx={chipX + chipW / 2}
                            cy={chipY + chipH}
                            r={isSel ? 2.8 : 2.3}
                            fill={anchorStroke}
                            stroke="#ffffff"
                            strokeWidth={0.9}
                          />
                          <circle
                            cx={anchorX}
                            cy={anchorY}
                            r={isSel ? 4.2 : 3.4}
                            fill={anchorStroke}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                      {isEditingThis ? (
                        <foreignObject
                          x={inputX}
                          y={inputY}
                          width={inputW}
                          height={inputH}
                          style={{ overflow: 'visible' }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                        >
                          <input
                            ref={inlineHarmonyInputRef}
                            type="text"
                            autoFocus
                            value={inlineHarmonyText}
                            onChange={(e) => {
                              cancelPendingHarmonySelect();
                              setInlineHarmonyText(e.target.value);
                            }}
                            onFocus={(e) => {
                              if (pendingSelectHarmonyRef.current) {
                                e.currentTarget.setSelectionRange(0, e.currentTarget.value.length);
                              }
                            }}
                            aria-label={wt.editChordAria}
                            title={
                              harmonyEditError ||
                              (uiLanguage === 'de'
                                ? 'Akkord eingeben (Enter = Übernehmen, Esc = Abbrechen)'
                                : 'Enter chord (Enter = Apply, Esc = Cancel)')
                            }
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') {
                                cancelPendingHarmonySelect();
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                inlineHarmonyCommittedRef.current = true;
                                const ok = onCommitEditHarmony?.(h.id, inlineHarmonyText) ?? false;
                                if (!ok) {
                                  inlineHarmonyCommittedRef.current = false;
                                  window.requestAnimationFrame(() => {
                                    inlineHarmonyInputRef.current?.focus();
                                    inlineHarmonyInputRef.current?.select();
                                  });
                                }
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                inlineHarmonyCommittedRef.current = true;
                                onCancelEditHarmony?.();
                              }
                            }}
                            onBlur={() => {
                              if (inlineHarmonyCommittedRef.current) return;
                              const trimmed = inlineHarmonyText.trim();
                              if (!trimmed || trimmed === h.rawText) {
                                onCancelEditHarmony?.();
                                return;
                              }
                              const ok = onCommitEditHarmony?.(h.id, trimmed) ?? false;
                              if (!ok) {
                                onCancelEditHarmony?.();
                              }
                            }}
                            style={{
                              width: '100%',
                              height: '100%',
                              boxSizing: 'border-box',
                              padding: '0 4px',
                              fontSize: `${fontPx}px`,
                              fontWeight: 700,
                              fontFamily: 'Inter, system-ui, sans-serif',
                              textAlign: 'center',
                              color: '#0f172a',
                              backgroundColor: '#ffffff',
                              border: `2px solid ${harmonyEditError ? '#dc2626' : isHarmonyMode ? '#16a34a' : '#2563eb'}`,
                              borderRadius: '5px',
                              outline: 'none',
                              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.22)',
                            }}
                          />
                        </foreignObject>
                      ) : (
                        <g
                          style={{
                            cursor: interactive
                              ? toolMode === 'erase'
                                ? 'pointer'
                                : 'move'
                              : canSwitchToHarmonyInControl
                                ? 'pointer'
                                : 'default',
                          }}
                          onDoubleClick={(e) => {
                            if (!interactive || toolMode === 'erase') return;
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectHarmony?.(h.id);
                            onStartEditHarmony?.(h.id);
                          }}
                          onPointerDown={(e) => {
                            if (!interactive) return;
                            e.stopPropagation();
                            if (toolMode === 'erase') {
                              onInteractionStart?.();
                              onChangeHarmonies?.(harmonies.filter((item) => item.id !== h.id));
                              if (isSel) onSelectHarmony?.(null);
                              onInteractionEnd?.();
                              return;
                            }
                            const now = Date.now();
                            const prevClick = lastHarmonyClickRef.current;
                            const isDoubleTap =
                              prevClick &&
                              prevClick.id === h.id &&
                              now - prevClick.time < 380 &&
                              Math.hypot(e.clientX - prevClick.x, e.clientY - prevClick.y) < 8;
                            if (isDoubleTap) {
                              e.preventDefault();
                              lastHarmonyClickRef.current = null;
                              onSelectHarmony?.(h.id);
                              onStartEditHarmony?.(h.id);
                              return;
                            }
                            lastHarmonyClickRef.current = {
                              id: h.id,
                              time: now,
                              x: e.clientX,
                              y: e.clientY,
                            };
                            const imgPt = clientToImageCoords(e.clientX, e.clientY);
                            onSelectHarmony?.(h.id);
                            startHandleDrag(e, {
                              kind: 'harmony',
                              harmonyId: h.id,
                              systemId: h.systemId,
                              offsetX: h.x - imgPt.x,
                              offsetY: chipY - imgPt.y,
                              origX: h.x,
                              origY: chipY,
                              origWidth: h.width,
                              didMove: false,
                            });
                          }}
                        >
                          <title>
                            {interactive
                              ? uiLanguage === 'en'
                                ? `${h.displayText} — drag to move (X/Y), double-click to edit`
                                : `${h.displayText} — Ziehen zum Verschieben (X/Y), Doppelklick zum Bearbeiten`
                              : canSwitchToHarmonyInControl
                                ? uiLanguage === 'en'
                                  ? `${h.displayText} — click to switch to Chords tab`
                                  : `${h.displayText} — klicken, um zum Tab „Akkorde“ zu wechseln`
                                : h.displayText}
                          </title>
                          <rect
                            x={chipX}
                            y={chipY}
                            width={chipW}
                            height={chipH}
                            rx={5}
                            fill={chipFill}
                            stroke={chipStroke}
                            strokeWidth={isSel ? 2 : 1.3}
                          />
                          <text
                            x={chipX + chipW / 2}
                            y={chipY + chipH * 0.72}
                            textAnchor="middle"
                            fontSize={fontPx}
                            fontWeight={700}
                            fontFamily="Inter, system-ui, sans-serif"
                            fill={chipTextColor}
                          >
                            {h.displayText}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            )}

            {/* Adjustable lyric search bands & detected row strips below staves (Step 15) */}
            {showLyricSearchBands && isLyricsMode && (
              <g data-layer="lyric-search-bands">
                {systems.map((sys, sIdx) => {
                  if (sys.lyricsEnabled === false) return null;
                  const band = lyricSearchBands[sys.id];
                  if (!band) return null;
                  const bandH = Math.max(18, band.bottomY - band.topY);
                  const bw = Math.max(40, sys.rightX - sys.leftX);
                  const isBandSel = selectedLyricBandIds.includes(sys.id);
                  const isBandEraseHover =
                    !isLocked && toolMode === 'erase' && hoveredLyricBandId === sys.id;
                  const seenRowIds = new Set<string>();
                  const rows = (band.rows ?? [])
                    .filter((r) => {
                      if (seenRowIds.has(r.id)) return false;
                      seenRowIds.add(r.id);
                      return true;
                    })
                    .sort((a, b) => a.yTop - b.yTop);
                  const labelText =
                    uiLanguage === 'en'
                      ? `Lyric band S${sIdx + 1}${rows.length > 0 ? ` (${rows.length} ${rows.length === 1 ? 'line' : 'lines'})` : ''}`
                      : `Textbereich Z${sIdx + 1}${rows.length > 0 ? ` (${rows.length} ${rows.length === 1 ? 'Zeile' : 'Zeilen'})` : ''}`;
                  const canDragBand = !isLocked && toolMode === 'select';
                  const canEraseBand = !isLocked && toolMode === 'erase';

                  const bandStroke =
                    isBandSel || isBandEraseHover ? '#dc2626' : '#16a34a';
                  const bandFill = isBandEraseHover
                    ? 'rgba(220, 38, 38, 0.20)'
                    : isBandSel
                      ? 'rgba(220, 38, 38, 0.12)'
                      : 'rgba(22, 163, 74, 0.08)';
                  const badgeBg = isBandSel || isBandEraseHover ? '#b91c1c' : '#15803d';

                  const buildBandDragOrigMap = (): Record<string, LyricSearchBand> => {
                    const targetIds =
                      isBandSel && selectedLyricBandIds.length > 1
                        ? selectedLyricBandIds
                        : [sys.id];
                    const map: Record<string, LyricSearchBand> = {};
                    for (const tid of targetIds) {
                      const b = lyricSearchBands[tid];
                      if (!b) continue;
                      map[tid] = {
                        topY: b.topY,
                        bottomY: b.bottomY,
                        ...(b.rows ? { rows: b.rows.map((r) => ({ ...r })) } : {}),
                      };
                    }
                    return map;
                  };

                  return (
                    <g
                      key={`lband-${sys.id}`}
                      onPointerEnter={() => {
                        if (canEraseBand) setHoveredLyricBandId(sys.id);
                      }}
                      onPointerLeave={() => {
                        setHoveredLyricBandId((prev) => (prev === sys.id ? null : prev));
                      }}
                    >
                      <rect
                        x={sys.leftX}
                        y={band.topY}
                        width={bw}
                        height={bandH}
                        rx={3}
                        fill={bandFill}
                        stroke={bandStroke}
                        strokeWidth={isBandSel || isBandEraseHover ? 2.1 : 1.6}
                        strokeDasharray="6 3"
                        style={{
                          cursor: canEraseBand
                            ? 'pointer'
                            : canDragBand
                              ? 'ns-resize'
                              : 'default',
                        }}
                        onPointerDown={(e) => {
                          if (canEraseBand) {
                            e.stopPropagation();
                            setHoveredLyricBandId(null);
                            onDeleteLyricBand?.(sys.id);
                            return;
                          }
                          if (!canDragBand) return;
                          e.stopPropagation();
                          if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            onSelectLyricBand?.(sys.id, {
                              shiftKey: e.shiftKey,
                              ctrlKey: e.ctrlKey || e.metaKey,
                            });
                            return;
                          }
                          if (!isBandSel) {
                            onSelectLyricBand?.(sys.id);
                          }
                          startHandleDrag(e, {
                            kind: 'lyric-band',
                            systemId: sys.id,
                            mode: 'move',
                            startY: clientToImageCoords(e.clientX, e.clientY).y,
                            origById: buildBandDragOrigMap(),
                            didMove: false,
                          });
                        }}
                      />

                      {/* Subdivided row strips within this search band (draggable vertically in Y & selectable) */}
                      {rows.map((row, rIdx) => {
                        const rowH = Math.max(12, row.yBottom - row.yTop);
                        const rowLabel = formatLyricRowLabel(
                          row.verses,
                          row.repeats,
                          row.label,
                          uiLanguage
                        );
                        const isRowSel = selectedLyricRowIds.includes(row.id);
                        const rowStroke =
                          isRowSel || isBandEraseHover
                            ? '#dc2626'
                            : isBandSel
                              ? '#b91c1c'
                              : '#15803d';
                        const rowFill = isBandEraseHover
                          ? 'rgba(254, 202, 202, 0.35)'
                          : isRowSel
                            ? 'rgba(254, 202, 202, 0.45)'
                            : isBandSel
                              ? 'rgba(254, 226, 226, 0.25)'
                              : 'rgba(220, 252, 231, 0.40)';
                        return (
                          <g
                            key={`lband-row-${row.id}`}
                            style={{
                              cursor: canEraseBand
                                ? 'pointer'
                                : canDragBand
                                  ? 'ns-resize'
                                  : 'default',
                            }}
                            onPointerDown={(e) => {
                              if (canEraseBand) {
                                e.stopPropagation();
                                setHoveredLyricBandId(null);
                                onDeleteLyricBand?.(sys.id);
                                return;
                              }
                              if (!canDragBand) return;
                              e.stopPropagation();
                              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                onSelectLyricRow?.(row.id, {
                                  shiftKey: e.shiftKey,
                                  ctrlKey: e.ctrlKey || e.metaKey,
                                });
                                return;
                              }
                              const keepMulti = isRowSel && selectedLyricRowIds.length > 1;
                              if (!isRowSel) {
                                onSelectLyricRow?.(row.id);
                              }
                              startHandleDrag(e, {
                                kind: 'lyric-row',
                                systemId: sys.id,
                                rowId: row.id,
                                dragRowIds: keepMulti ? selectedLyricRowIds : [row.id],
                                startY: clientToImageCoords(e.clientX, e.clientY).y,
                                origRows: rows.map((r) => ({ ...r })),
                                collapseOnNoMove: keepMulti,
                                didMove: false,
                              });
                            }}
                          >
                            <title>
                              {canEraseBand
                                ? uiLanguage === 'en'
                                  ? `Remove lyric band S${sIdx + 1}`
                                  : `Textbereich Z${sIdx + 1} entfernen`
                                : uiLanguage === 'en'
                                  ? `Lyric line ${rIdx + 1} (${rowLabel}) — click to select (Ctrl/Shift for multi-select), drag vertically`
                                  : `Textzeile ${rIdx + 1} (${rowLabel}) — Klicken zum Auswählen (Strg/Umschalt für Mehrfachauswahl), vertikal verschiebbar`}
                            </title>
                            <rect
                              x={sys.leftX + 2}
                              y={row.yTop}
                              width={Math.max(36, bw - 4)}
                              height={rowH}
                              rx={2}
                              fill={rowFill}
                              stroke={rowStroke}
                              strokeWidth={isRowSel ? 1.8 : 1.15}
                            />
                            <rect
                              x={sys.leftX + 4}
                              y={row.yTop + 2}
                              width={Math.max(20, rowLabel.length * 6.5 + 8)}
                              height={Math.min(14, Math.max(11, rowH - 3))}
                              rx={2}
                              fill={rowStroke}
                              pointerEvents="none"
                            />
                            <text
                              x={sys.leftX + 8}
                              y={row.yTop + Math.min(12, Math.max(9, rowH * 0.68))}
                              fontSize={9.5}
                              fontWeight={700}
                              fill="#ffffff"
                              pointerEvents="none"
                            >
                              {rowLabel}
                            </text>
                          </g>
                        );
                      })}

                      {canDragBand && (
                        <g
                          style={{ cursor: 'n-resize' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (!isBandSel) onSelectLyricBand?.(sys.id);
                            startHandleDrag(e, {
                              kind: 'lyric-band',
                              systemId: sys.id,
                              mode: 'top',
                              startY: clientToImageCoords(e.clientX, e.clientY).y,
                              origById: buildBandDragOrigMap(),
                              didMove: false,
                            });
                          }}
                        >
                          <rect x={sys.leftX} y={band.topY - 5} width={bw} height={10} fill="transparent" />
                          <rect
                            x={sys.leftX + bw / 2 - 22}
                            y={band.topY - 3.5}
                            width={44}
                            height={7}
                            rx={3.5}
                            fill={bandStroke}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                      {canDragBand && (
                        <g
                          style={{ cursor: 's-resize' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (!isBandSel) onSelectLyricBand?.(sys.id);
                            startHandleDrag(e, {
                              kind: 'lyric-band',
                              systemId: sys.id,
                              mode: 'bottom',
                              startY: clientToImageCoords(e.clientX, e.clientY).y,
                              origById: buildBandDragOrigMap(),
                              didMove: false,
                            });
                          }}
                        >
                          <rect x={sys.leftX} y={band.bottomY - 5} width={bw} height={10} fill="transparent" />
                          <rect
                            x={sys.leftX + bw / 2 - 22}
                            y={band.bottomY - 3.5}
                            width={44}
                            height={7}
                            rx={3.5}
                            fill={bandStroke}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                      <rect
                        x={sys.leftX + 4}
                        y={Math.max(2, band.topY - 17)}
                        width={labelText.length * 6.0 + 12}
                        height={15}
                        rx={3}
                        fill={badgeBg}
                        pointerEvents="none"
                      />
                      <text
                        x={sys.leftX + 10}
                        y={Math.max(12.5, band.topY - 6)}
                        fontSize={9.5}
                        fontWeight={600}
                        fill="#ffffff"
                        pointerEvents="none"
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* Lyrics (Liedtext) Inline Table Overlay Layer (Columns = Note Slots, Rows = Verses) */}
            {(isLyricsMode || (isControlMode && lyrics.length > 0)) && (() => {
              const interactive = isLyricsMode && !isLocked && !showLyricSearchBands;
              const isLockedByBands = isLyricsMode && showLyricSearchBands;

              return (
                <g
                  data-layer="lyrics-table"
                  pointerEvents={isLockedByBands || isControlMode ? 'none' : undefined}
                  opacity={isLockedByBands ? 0.38 : 1}
                >
                  {systems.map((sys) => {
                    const midGeom = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                    const avgGap = midGeom.lineGap;
                    const slots: LyricNoteSlot[] = getLyricNoteSlotsForSystem(
                      sys.id,
                      noteheads,
                      avgGap
                    );
                    if (slots.length === 0) return null;

                    const band = lyricSearchBands[sys.id];
                    const sysLyrics = lyrics.filter((ly) => ly.systemId === sys.id);
                    const explicitRows = band?.rows ? [...band.rows] : [];

                    // Merge explicit rows with any orphaned verse/rowId items from sysLyrics
                    const rowsById = new Map<string, LyricRowBand>();
                    for (const r of explicitRows) {
                      rowsById.set(r.id, r);
                    }
                    const fallbackRowH = Math.max(17, Math.round(avgGap * 1.48));
                    for (const ly of sysLyrics) {
                      const matched =
                        (ly.rowId && rowsById.has(ly.rowId) ? rowsById.get(ly.rowId) : undefined) ??
                        Array.from(rowsById.values()).find((r) => r.verses.includes(ly.verse));
                      if (!matched) {
                        const synId = ly.rowId || `row-${sys.id}-v${ly.verse}`;
                        const yTop = Math.max(
                          Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 2),
                          ly.y
                        );
                        rowsById.set(synId, {
                          id: synId,
                          systemId: sys.id,
                          yTop,
                          yBottom: yTop + fallbackRowH,
                          verses: ly.verses && ly.verses.length > 0 ? ly.verses : [ly.verse],
                          repeats: ly.repeats,
                          label: ly.rowLabel,
                        });
                      }
                    }

                    const rows = Array.from(rowsById.values()).sort(
                      (a, b) => a.yTop - b.yTop || (a.verses[0] ?? 1) - (b.verses[0] ?? 1)
                    );
                    if (rows.length === 0) return null;

                    // Compute column horizontal geometry per note slot
                    const colBounds = slots.map((slot, idx) => {
                      const leftBound =
                        idx === 0
                          ? Math.max(sys.leftX, slot.x - avgGap * 1.45)
                          : (slots[idx - 1].x + slot.x) / 2;
                      const rightBound =
                        idx === slots.length - 1
                          ? Math.min(sys.rightX, slot.x + avgGap * 1.45)
                          : (slot.x + slots[idx + 1].x) / 2;
                      const w = Math.max(
                        18,
                        Math.min(Math.round(avgGap * 4.5), Math.round(rightBound - leftBound - 2))
                      );
                      const x = Math.round(slot.x - w / 2);
                      return { x, w };
                    });

                    // Map each GuidedLyricItem 1-to-1 to a (row.id, slotIndex)
                    const cellMap = new Map<string, GuidedLyricItem>();
                    for (const ly of sysLyrics) {
                      const targetRow =
                        (ly.rowId ? rows.find((r) => r.id === ly.rowId) : undefined) ??
                        rows.find((r) => r.verses.includes(ly.verse)) ??
                        rows[0];
                      if (!targetRow) continue;
                      let targetSlotIdx = ly.anchorNoteId
                        ? slots.findIndex((s) => s.noteIds.includes(ly.anchorNoteId!))
                        : -1;
                      if (targetSlotIdx < 0) {
                        const cx = ly.x + ly.width / 2;
                        let bestDist = Infinity;
                        slots.forEach((s, idx) => {
                          const d = Math.abs(s.x - cx);
                          if (d < bestDist) {
                            bestDist = d;
                            targetSlotIdx = idx;
                          }
                        });
                      }
                      if (targetSlotIdx >= 0) {
                        const key = `${targetRow.id}::${targetSlotIdx}`;
                        if (!cellMap.has(key)) {
                          cellMap.set(key, ly);
                        }
                      }
                    }

                    const topRow = rows[0];
                    const firstColX = colBounds[0]?.x ?? Math.round(sys.leftX + 36);
                    const fontPx = Math.max(10.5, Math.round(avgGap * 0.9));

                    return (
                      <g key={`ltable-${sys.id}`}>
                        {/* 1. Column anchor lines from TOP row up to notehead */}
                        {slots.map((slot, sIdx) => {
                          const colHasText = rows.some((r) =>
                            cellMap.has(`${r.id}::${sIdx}`)
                          );
                          const isColEditing =
                            interactive &&
                            editingLyricCell?.systemId === sys.id &&
                            editingLyricCell?.slotIndex === sIdx;
                          const isColSelected =
                            interactive &&
                            !isColEditing &&
                            rows.some((r) => {
                              const item = cellMap.get(`${r.id}::${sIdx}`);
                              return item && item.id === selectedLyricId;
                            });
                          const isRedCol = isColEditing || isColSelected;
                          const slotGeom = getSystemGeometryAtX(sys, slot.x);
                          const lineStroke = isRedCol
                            ? '#dc2626'
                            : isControlMode
                              ? colHasText
                                ? 'rgba(202, 138, 4, 0.45)'
                                : 'transparent'
                              : colHasText
                                ? 'rgba(22, 163, 74, 0.48)'
                                : 'rgba(22, 163, 74, 0.18)';
                          if (lineStroke === 'transparent') return null;

                          return (
                            <line
                              key={`lcol-line-${sys.id}-${sIdx}`}
                              x1={slot.x}
                              y1={topRow.yTop}
                              x2={slot.x}
                              y2={Math.min(slotGeom.bottomY, slot.anchorY + 4)}
                              stroke={lineStroke}
                              strokeWidth={isRedCol ? 1.9 : colHasText ? 1.05 : 0.75}
                              strokeDasharray="3 2"
                              pointerEvents="none"
                            />
                          );
                        })}

                        {/* 2. Rows: Left verse/repeat label + note-aligned cells */}
                        {rows.map((row) => {
                          const rowH = Math.max(16, row.yBottom - row.yTop);
                          const isRowSelected = interactive && selectedLyricRowIds.includes(row.id);
                          const rowLabel = formatLyricRowLabel(
                            row.verses,
                            row.repeats,
                            row.label,
                            uiLanguage
                          );
                          const labelW = Math.max(22, rowLabel.length * 6.8 + 10);
                          const labelX = Math.max(4, firstColX - labelW - 6);

                          const labelBg = isRowSelected
                            ? '#dc2626'
                            : isControlMode
                              ? '#fef9c3'
                              : '#f0fdf4';
                          const labelBorder = isRowSelected
                            ? '#991b1b'
                            : isControlMode
                              ? '#ca8a04'
                              : '#16a34a';
                          const labelFg = isRowSelected
                            ? '#ffffff'
                            : isControlMode
                              ? '#854d0e'
                              : '#14532d';

                          return (
                            <g key={`lrow-${row.id}`}>
                              {/* Row-start Verse / Repeat label (no inline popover; selects row for menu controls & Y-drag) */}
                              <g
                                style={{ cursor: interactive ? 'ns-resize' : 'default' }}
                                onPointerDown={(e) => {
                                  if (!interactive) return;
                                  e.stopPropagation();
                                  onCancelEditLyricCell?.();
                                  onSelectLyric?.(null);
                                  if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                    onSelectLyricRow?.(row.id, {
                                      shiftKey: e.shiftKey,
                                      ctrlKey: e.ctrlKey || e.metaKey,
                                    });
                                    return;
                                  }
                                  const keepMulti = isRowSelected && selectedLyricRowIds.length > 1;
                                  if (!isRowSelected) {
                                    onSelectLyricRow?.(row.id);
                                  }
                                  startHandleDrag(e, {
                                    kind: 'lyric-row',
                                    systemId: sys.id,
                                    rowId: row.id,
                                    dragRowIds: keepMulti ? selectedLyricRowIds : [row.id],
                                    startY: clientToImageCoords(e.clientX, e.clientY).y,
                                    origRows: rows.map((r) => ({ ...r })),
                                    collapseOnNoMove: keepMulti,
                                    didMove: false,
                                  });
                                }}
                              >
                                <title>
                                  {interactive
                                    ? uiLanguage === 'en'
                                      ? `Line "${rowLabel}" — Click/Ctrl/Shift to select (verses/repeat in menu), drag vertically`
                                      : `Zeile „${rowLabel}“ — Klick/Strg/Umschalt zum Auswählen (Strophen/Wiederholung im Menü), vertikal ziehen`
                                    : uiLanguage === 'en'
                                      ? `Verse ${rowLabel}`
                                      : `Strophe ${rowLabel}`}
                                </title>
                                <rect
                                  x={labelX}
                                  y={row.yTop}
                                  width={labelW}
                                  height={rowH}
                                  rx={4}
                                  fill={labelBg}
                                  stroke={labelBorder}
                                  strokeWidth={isRowSelected ? 1.8 : 1.15}
                                />
                                <text
                                  x={labelX + labelW / 2}
                                  y={row.yTop + rowH * 0.7}
                                  textAnchor="middle"
                                  fontSize={Math.max(10, Math.round(avgGap * 0.86))}
                                  fontWeight={700}
                                  fontFamily="Inter, system-ui, sans-serif"
                                  fill={labelFg}
                                >
                                  {rowLabel}
                                </text>
                              </g>

                              {/* Live horizontal melisma extender lines ("____") across held note slots */}
                              {(() => {
                                const isContItem = (item?: GuidedLyricItem) =>
                                  Boolean(
                                    item &&
                                      (item.isExtendContinuation ||
                                        /^_+$/.test((item.rawText || '').trim()) ||
                                        (item.text.trim() === '' && item.extend))
                                  );
                                const spans: Array<{ key: string; x1: number; x2: number }> = [];
                                const lineY = row.yTop + rowH * 0.72;
                                const lineStroke = isControlMode ? '#854d0e' : '#14532d';
                                let i = 0;
                                while (i < slots.length) {
                                  const cur = cellMap.get(`${row.id}::${i}`);
                                  if (!cur) {
                                    i += 1;
                                    continue;
                                  }
                                  if (isContItem(cur)) {
                                    // Wrapped continuation from a previous system
                                    let end = i;
                                    while (
                                      end + 1 < slots.length &&
                                      isContItem(cellMap.get(`${row.id}::${end + 1}`))
                                    ) {
                                      end += 1;
                                    }
                                    const x1 = Math.max(sys.leftX, slots[i].x - avgGap * 1.2);
                                    const x2 = slots[end].x + Math.max(6, Math.round(avgGap * 0.55));
                                    if (x2 > x1 + 2) {
                                      spans.push({ key: `lead-${i}-${end}`, x1, x2 });
                                    }
                                    i = end + 1;
                                    continue;
                                  }
                                  let end = i;
                                  while (
                                    end + 1 < slots.length &&
                                    isContItem(cellMap.get(`${row.id}::${end + 1}`))
                                  ) {
                                    end += 1;
                                  }
                                  const lbl = cur.displayText || cur.text;
                                  const halfW = Math.max(8, Math.round(lbl.length * fontPx * 0.3));
                                  if (end > i) {
                                    const x1 = slots[i].x + halfW + 3;
                                    const x2 = slots[end].x + Math.max(6, Math.round(avgGap * 0.55));
                                    if (x2 > x1 + 2) {
                                      spans.push({ key: `mel-${i}-${end}`, x1, x2 });
                                    }
                                  } else if (cur.extend) {
                                    const x1 = slots[i].x + halfW + 2;
                                    const x2 = Math.min(
                                      sys.rightX,
                                      x1 + Math.max(12, Math.round(avgGap * 1.1))
                                    );
                                    if (x2 > x1 + 2) {
                                      spans.push({ key: `sgl-${i}`, x1, x2 });
                                    }
                                  }
                                  i = end + 1;
                                }
                                return spans.map((sp) => (
                                  <line
                                    key={`lmel-${row.id}-${sp.key}`}
                                    x1={sp.x1}
                                    y1={lineY}
                                    x2={sp.x2}
                                    y2={lineY}
                                    stroke={lineStroke}
                                    strokeWidth={1.35}
                                    strokeLinecap="round"
                                    pointerEvents="none"
                                  />
                                ));
                              })()}

                              {/* Cells along each note slot */}
                              {slots.map((slot, sIdx) => {
                                const cellKey = `${sys.id}::${row.id}::${sIdx}`;
                                const ly = cellMap.get(`${row.id}::${sIdx}`);
                                const isContCell = Boolean(
                                  ly &&
                                    (ly.isExtendContinuation ||
                                      /^_+$/.test((ly.rawText || '').trim()) ||
                                      (ly.text.trim() === '' && ly.extend))
                                );
                                const { x: baseCellX, w: baseCellW } = colBounds[sIdx];
                                const labelText = ly ? ly.displayText || ly.text : '';
                                const neededW = ly
                                  ? Math.max(baseCellW, Math.round(labelText.length * 7.2 + 10))
                                  : baseCellW;
                                const cellX = Math.round(slot.x - neededW / 2);
                                const cellW = neededW;

                                const isEditingThis =
                                  interactive &&
                                  editingLyricCell?.systemId === sys.id &&
                                  editingLyricCell?.rowId === row.id &&
                                  editingLyricCell?.slotIndex === sIdx;
                                const isSel = interactive && !isEditingThis && ly && selectedLyricId === ly.id;
                                const isHoveredEmpty =
                                  interactive && !ly && !isEditingThis && hoveredLyricCellKey === cellKey;

                                if (isControlMode && (!ly || isContCell)) {
                                  return null;
                                }

                                const cellFill = isSel
                                  ? '#dc2626'
                                  : ly
                                    ? isContCell
                                      ? 'rgba(240, 253, 244, 0.72)'
                                      : isControlMode
                                        ? 'rgba(254, 249, 195, 0.92)'
                                        : 'rgba(240, 253, 244, 0.94)'
                                    : isHoveredEmpty
                                      ? 'rgba(124, 58, 237, 0.08)'
                                      : 'transparent';
                                const cellStroke = isSel
                                  ? '#991b1b'
                                  : ly
                                    ? isContCell
                                      ? '#4ade80'
                                      : isControlMode
                                        ? '#ca8a04'
                                        : '#16a34a'
                                    : isHoveredEmpty
                                      ? '#7c3aed'
                                      : 'transparent';
                                const cellTextColor = isSel
                                  ? '#ffffff'
                                  : isContCell
                                    ? '#15803d'
                                    : isControlMode
                                      ? '#854d0e'
                                      : '#14532d';

                                const inputW = Math.max(
                                  cellW + 18,
                                  Math.round(Math.max(64, avgGap * 3.8))
                                );
                                const inputH = Math.max(rowH + 4, 23);
                                const inputX = Math.max(
                                  2,
                                  Math.min(imageWidth - inputW - 2, slot.x - inputW / 2)
                                );
                                const inputY = Math.max(2, row.yTop - 2);
                                const cellTarget: LyricCellTarget = {
                                  rowId: row.id,
                                  systemId: sys.id,
                                  slotIndex: sIdx,
                                  lyricId: ly?.id ?? null,
                                };

                                return (
                                  <g key={`lcell-${cellKey}`}>
                                    {isEditingThis ? (
                                      <foreignObject
                                        x={inputX}
                                        y={inputY}
                                        width={inputW}
                                        height={inputH}
                                        style={{ overflow: 'visible' }}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => e.stopPropagation()}
                                        onDoubleClick={(e) => e.stopPropagation()}
                                      >
                                        <input
                                          ref={inlineLyricInputRef}
                                          type="text"
                                          value={inlineLyricText}
                                          onChange={(e) => {
                                            const nextVal = e.target.value;
                                            const trimmed = nextVal.trim();
                                            const prevTrimmed = inlineLyricText.trim();
                                            // Typing trailing '-' after a syllable or standalone '_' (melisma) commits & jumps to next note column
                                            if (
                                              (trimmed === '_' && prevTrimmed !== '_') ||
                                              (trimmed.length >= 2 &&
                                                trimmed.endsWith('-') &&
                                                !prevTrimmed.endsWith('-') &&
                                                trimmed.slice(0, -1).replace(/^-+/, '').length > 0)
                                            ) {
                                              inlineLyricCommittedRef.current = true;
                                              const ok =
                                                onCommitEditLyricCell?.(cellTarget, trimmed, 'next') ??
                                                false;
                                              if (!ok) {
                                                inlineLyricCommittedRef.current = false;
                                                setInlineLyricText(nextVal);
                                              }
                                              return;
                                            }
                                            setInlineLyricText(nextVal);
                                          }}
                                          aria-label={wt.enterLyricAria}
                                          title={
                                            lyricEditError ||
                                            (uiLanguage === 'de'
                                              ? 'Silbe eingeben (- am Ende trennt, _ fügt Melisma hinzu, Tab/Pfeile navigieren, Enter übernimmt, Esc bricht ab)'
                                              : 'Enter syllable (trailing - splits, _ adds melisma extender, Tab/Arrows navigate, Enter applies, Esc cancels)')
                                          }
                                          onKeyDown={(e) => {
                                            e.stopPropagation();
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                'stay'
                                              );
                                            } else if (e.key === 'Tab') {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                e.shiftKey ? 'prev' : 'next'
                                              );
                                            } else if (e.key === 'ArrowDown') {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                'down'
                                              );
                                            } else if (e.key === 'ArrowUp') {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                'up'
                                              );
                                            } else if (
                                              e.key === 'ArrowRight' &&
                                              e.currentTarget.selectionStart === inlineLyricText.length
                                            ) {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                'next'
                                              );
                                            } else if (
                                              e.key === 'ArrowLeft' &&
                                              e.currentTarget.selectionStart === 0
                                            ) {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCommitEditLyricCell?.(
                                                cellTarget,
                                                inlineLyricText,
                                                'prev'
                                              );
                                            } else if (e.key === 'Escape') {
                                              e.preventDefault();
                                              inlineLyricCommittedRef.current = true;
                                              onCancelEditLyricCell?.();
                                            }
                                          }}
                                          onBlur={() => {
                                            if (inlineLyricCommittedRef.current) return;
                                            const trimmed = inlineLyricText.trim();
                                            const orig = (ly?.rawText ?? '').trim();
                                            if (trimmed === orig) {
                                              onCancelEditLyricCell?.();
                                              return;
                                            }
                                            onCommitEditLyricCell?.(cellTarget, trimmed, 'stay');
                                          }}
                                          style={{
                                            width: '100%',
                                            height: '100%',
                                            boxSizing: 'border-box',
                                            padding: '0 4px',
                                            fontSize: `${fontPx}px`,
                                            fontWeight: 700,
                                            fontFamily: 'Inter, system-ui, sans-serif',
                                            textAlign: 'center',
                                            color: '#991b1b',
                                            backgroundColor: '#fef2f2',
                                            border: '2px solid #dc2626',
                                            borderRadius: '4px',
                                            outline: 'none',
                                            boxShadow: '0 2px 6px rgba(220, 38, 38, 0.25)',
                                          }}
                                        />
                                      </foreignObject>
                                    ) : (
                                      <g
                                        style={{
                                          cursor: interactive
                                            ? toolMode === 'erase'
                                              ? 'pointer'
                                              : 'text'
                                            : 'default',
                                        }}
                                        onPointerEnter={() => {
                                          if (interactive && !ly) setHoveredLyricCellKey(cellKey);
                                        }}
                                        onPointerLeave={() => {
                                          if (hoveredLyricCellKey === cellKey) {
                                            setHoveredLyricCellKey(null);
                                          }
                                        }}
                                        onPointerDown={(e) => {
                                          if (!interactive) return;
                                          e.stopPropagation();
                                          if (toolMode === 'erase') {
                                            if (ly) {
                                              onInteractionStart?.();
                                              onChangeLyrics?.(
                                                lyrics.filter((item) => item.id !== ly.id)
                                              );
                                              if (selectedLyricId === ly.id) onSelectLyric?.(null);
                                              onInteractionEnd?.();
                                            }
                                            return;
                                          }
                                          e.preventDefault();
                                          onSelectLyricRow?.(row.id);
                                          onSelectLyric?.(ly?.id ?? null);
                                          onStartEditLyricCell?.(cellTarget);
                                        }}
                                      >
                                        <title>
                                          {interactive
                                            ? ly
                                              ? uiLanguage === 'en'
                                                ? `"${ly.rawText}" (${rowLabel}) — click to edit`
                                                : `„${ly.rawText}“ (${rowLabel}) — Klicken zum Bearbeiten`
                                              : uiLanguage === 'en'
                                                ? `Empty cell (${rowLabel}) — click to enter`
                                                : `Leere Zelle (${rowLabel}) — Klicken zum Eingeben`
                                            : ly
                                              ? uiLanguage === 'en'
                                                ? `${rowLabel}: "${ly.rawText}"`
                                                : `${rowLabel}: „${ly.rawText}“`
                                              : ''}
                                        </title>
                                        <rect
                                          x={cellX}
                                          y={row.yTop}
                                          width={cellW}
                                          height={rowH}
                                          rx={4}
                                          fill={cellFill}
                                          stroke={cellStroke}
                                          strokeWidth={isSel ? 2 : ly ? (isContCell ? 0.9 : 1.2) : isHoveredEmpty ? 1.1 : 0}
                                          strokeDasharray={(!ly && isHoveredEmpty) || (ly && isContCell && !isSel) ? '3 2' : undefined}
                                        />
                                        {ly && (
                                          <text
                                            x={slot.x}
                                            y={row.yTop + rowH * 0.72}
                                            textAnchor="middle"
                                            fontSize={fontPx}
                                            fontWeight={600}
                                            fontFamily="Inter, system-ui, sans-serif"
                                            fill={cellTextColor}
                                          >
                                            {labelText}
                                          </text>
                                        )}
                                      </g>
                                    )}
                                  </g>
                                );
                              })}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              );
            })()}
          </svg>
        </div>
      </div>

      {/* Compact Color Key Footer */}
      <div className="px-4 py-1.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#2563eb]" aria-hidden="true" />
          <span>{wt.legendPrev}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#16a34a]" aria-hidden="true" />
          <span>{wt.legendCurrent}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#7c3aed]" aria-hidden="true" />
          <span>{wt.legendInput}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#dc2626]" aria-hidden="true" />
          <span>{wt.legendSelected}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#ca8a04] border border-[#a16207]" aria-hidden="true" />
          <span>{wt.legendNextEdited}</span>
        </span>
      </div>
    </div>
  );
};
