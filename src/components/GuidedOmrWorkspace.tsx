import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Eraser,
  Loader2,
  PanelRightClose,
  Plus,
  RefreshCw,
  ScanText,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { BarlineSymbolIcon } from './BarlineSymbolIcon.tsx';
import {
  detectHarmonies,
  detectInstruments,
  detectLyricBands,
  detectLyrics,
  restoreDesktopWindowFocus,
  runGuidedStep,
} from '../services/desktopBridge.ts';
import { isEditableKeyboardTarget } from '../utils/keyboard.ts';
import type {
  ArcKind,
  ArcPlacement,
  BarlineKind,
  ChordNotationMode,
  ChordSearchBand,
  ClefType,
  GuidedArc,
  GuidedBeam,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedOmrSessionState,
  GuidedRest,
  GuidedStaffSystem,
  GuidedStepId,
  GuidedTimeSignature,
  LyricOcrLanguage,
  LyricRowBand,
  LyricSearchBand,
  LyricSyllabic,
  NoteType,
  OmrScoreResult,
  StaffGroupType,
  StemDirection,
  VoiceAssignment,
  VoiceNumber,
} from '../types/omr.ts';
import {
  formatChordSymbol,
  parseChordSymbol,
  reformatHarmoniesForMode,
  resolveEffectiveChordNotation,
} from '../utils/chordSymbolParser.ts';
import {
  formatLyricDisplayText,
  formatLyricRawText,
  formatLyricRowLabel,
  formatRowSyllablesToRunningText,
  getGrandStaffLowerSystemIds,
  getLyricNoteSlotsForSystem,
  parseLyricSyllableInput,
  parseRunningLineToParsedSyllables,
  resolveRowSyllabics,
  sortGuidedLyrics,
  syncAutoGrandStaffLyricsEnabled,
} from '../utils/lyricSyllableParser.ts';
import {
  analyzeGuidedMeasures,
  applyAccoladeChangeAction,
  applySystemGroupAction,
  applyTrackChangeAction,
  applyTrackInstrumentAction,
  autoBeamFlaggedNotesByRules,
  buildBeamForNoteGroup,
  buildFinalScoreFromGuided,
  buildTrackSlotEntries,
  canApplySystemGroupAction,
  deriveNoteType,
  deriveStemDirectionFromVoices,
  detachNoteheadsFromBeams,
  findAlignedAccoladeBarlines,
  findNextArcTargetNote,
  formatPitchLabel,
  formatStaffTrackBadge,
  getAccoladeEditBounds,
  getArcVoices,
  getNoteheadStemX,
  getNoteheadVoice,
  getNoteheadVoices,
  getRestVoice,
  getRestVoices,
  getStandardSingleVoiceStemDirection,
  getSystemGeometryAtX,
  getSystemKeyFifths,
  getSystemVoiceCount,
  getTrackEditBounds,
  clampVoicesForSystem,
  isSystemPolyphonicNotes,
  normalizeAccoladeSystems,
  recomputeGuidedNoteheads,
  reconcileBeamsAndNoteheads,
  resolveEffectiveTimeSignaturesBySystem,
  staffPosToY,
  voicesToLegacyVoice,
} from '../utils/guidedScoreBuilder.ts';
import {
  formatKeySignatureLabel,
  mergeOmrScores,
  noteTypeToBeats,
} from '../utils/musicXmlBuilder.ts';
import {
  TRANSPOSE_PRESETS,
  getTransposePresetKey,
  parseTransposePresetKey,
} from '../data/instruments.ts';
import { SAMPLE_SHEETS } from '../utils/sampleSheets.ts';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';
import {
  getBarlineLabels,
  getClefOptions,
  getNoteTypeLabels,
  getStepsMeta,
  getWorkbenchStrings,
} from '../utils/i18n.ts';
import { ConfirmedScoreWorkspace } from './ConfirmedScoreWorkspace.tsx';
import {
  AutoDetectProgressModal,
  type AutoDetectModalState,
  type AutoDetectProgressStep,
  type AutoDetectStepStatus,
} from './AutoDetectProgressModal.tsx';
import { InstrumentCombobox } from './InstrumentCombobox.tsx';
import {
  SidePanelResizeHandle,
  useSidePanelWidth,
} from './SidePanelResizeHandle.tsx';
import { GroupedStaffList, GroupedTrackList } from './StaffGroupList.tsx';
import {
  GuidedOverlayCanvas,
  type CanvasZoomMode,
  type ControlInputMode,
  type EraseTarget,
  type FocusTarget,
  type LyricCellNav,
  type LyricCellTarget,
  type OverlayToolMode,
  type RestInputPreset,
  type SelectionModifierOpts,
  type StemInputPreset,
} from './GuidedOverlayCanvas.tsx';

export type WorkflowStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;

interface GuidedOmrWorkspaceProps {
  headerEndSlot?: React.ReactNode;
  topBanner?: React.ReactNode;
  sourceBase64: string | null;
  sourceMimeType: string | null;
  sourceFilename: string | null;
  pdfFile: File | null;
  pdfPage: number;
  pdfPageCount: number;
  isSourceLoading: boolean;
  sourceError: string | null;
  onSelectFile: (file: File) => void;
  onSelectSample: (sampleId: string) => void;
  onChangePdfPage: (page: number) => void;
  onRasterizePdfPage?: (page: number) => Promise<{
    dataUrl: string;
    pageCount: number;
    pageNumber: number;
    filename: string;
  }>;
  onSyncActivePageSource?: (payload: {
    pdfPage: number;
    sourceBase64: string | null;
    sourceMimeType: string | null;
    sourceFilename: string | null;
  }) => void;
  onInitializeSession: (override?: {
    fileBase64: string;
    mimeType: string;
    filename: string;
  }) => Promise<GuidedOmrSessionState>;
  onScoreConfirmed: (score: OmrScoreResult) => void;
  onClearScore: () => void;
  onClearSource?: () => void;
}

type GuidedEditableSnapshot = Pick<
  GuidedOmrSessionState,
  | 'systems'
  | 'barlines'
  | 'noteheads'
  | 'ledgerLines'
  | 'beamSpans'
  | 'beams'
  | 'rests'
  | 'arcs'
  | 'clefs'
  | 'keyFifths'
  | 'keyBoxes'
  | 'timeSignature'
  | 'timeSignatures'
  | 'harmonies'
  | 'chordNotationMode'
  | 'harmonySearchBands'
  | 'lyrics'
  | 'lyricSearchBands'
>;

interface PdfPageRecord {
  pdfPageNumber: number;
  session: GuidedOmrSessionState | null;
  sourceBase64: string | null;
  sourceMimeType: string | null;
  sourceFilename: string | null;
  initializedSourceKey: string | null;
  activeStep: WorkflowStepId;
  maxReachedStep: WorkflowStepId;
  lockedSteps: WorkflowStepId[];
  savedWorkflowSteps: WorkflowStepId[];
  historyByStep: Partial<
    Record<GuidedStepId, { past: GuidedEditableSnapshot[]; future: GuidedEditableSnapshot[] }>
  >;
  pageScore: OmrScoreResult | null;
}

function takeSessionSnapshot(s: GuidedOmrSessionState): GuidedEditableSnapshot {
  return {
    systems: s.systems.map((item) => ({ ...item })),
    barlines: s.barlines.map((item) => ({ ...item })),
    noteheads: s.noteheads.map((item) => ({
      ...item,
      preliminaryPitch: { ...item.preliminaryPitch },
      finalPitch: item.finalPitch ? { ...item.finalPitch } : undefined,
    })),
    ledgerLines: s.ledgerLines ? s.ledgerLines.map((item) => ({ ...item })) : undefined,
    beamSpans: s.beamSpans ? s.beamSpans.map((item) => ({ ...item })) : undefined,
    beams: (s.beams ?? []).map((item) => ({ ...item, noteIds: [...item.noteIds] })),
    rests: (s.rests ?? []).map((item) => ({ ...item })),
    arcs: (s.arcs ?? []).map((item) => ({ ...item })),
    clefs: s.clefs.map((item) => ({ ...item })),
    keyFifths: s.keyFifths,
    keyBoxes: s.keyBoxes.map((item) => ({ ...item })),
    timeSignature: { ...s.timeSignature },
    timeSignatures: s.timeSignatures ? s.timeSignatures.map((item) => ({ ...item })) : undefined,
    harmonies: s.harmonies ? s.harmonies.map((item) => ({ ...item })) : undefined,
    chordNotationMode: s.chordNotationMode,
    harmonySearchBands: s.harmonySearchBands
      ? Object.fromEntries(
          Object.entries(s.harmonySearchBands).map(([k, v]) => [k, { ...v }])
        )
      : undefined,
    lyrics: s.lyrics
      ? s.lyrics.map((item) => ({
          ...item,
          ...(item.verses ? { verses: [...item.verses] } : {}),
          ...(item.repeats ? { repeats: [...item.repeats] } : {}),
        }))
      : undefined,
    lyricSearchBands: s.lyricSearchBands
      ? Object.fromEntries(
          Object.entries(s.lyricSearchBands).map(([k, v]) => [
            k,
            {
              ...v,
              ...(v.rows
                ? {
                    rows: v.rows.map((r) => ({
                      ...r,
                      verses: [...r.verses],
                      ...(r.repeats ? { repeats: [...r.repeats] } : {}),
                    })),
                  }
                : {}),
            },
          ])
        )
      : undefined,
  };
}

function snapshotsEqual(a: GuidedEditableSnapshot, b: GuidedEditableSnapshot): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function computeMultiSelection(
  orderedIds: string[],
  currentIds: string[],
  anchorId: string | null,
  clickedId: string | null,
  opts?: SelectionModifierOpts
): { ids: string[]; anchor: string | null } {
  if (clickedId === null) {
    return { ids: [], anchor: null };
  }
  if (opts?.shiftKey && anchorId && orderedIds.includes(anchorId) && orderedIds.includes(clickedId)) {
    const a = orderedIds.indexOf(anchorId);
    const b = orderedIds.indexOf(clickedId);
    const range = orderedIds.slice(Math.min(a, b), Math.max(a, b) + 1);
    if (opts.ctrlKey) {
      const merged = Array.from(new Set([...currentIds, ...range]));
      return { ids: merged, anchor: anchorId };
    }
    return { ids: range, anchor: anchorId };
  }
  if (opts?.ctrlKey) {
    const exists = currentIds.includes(clickedId);
    const next = exists ? currentIds.filter((id) => id !== clickedId) : [...currentIds, clickedId];
    return { ids: next, anchor: exists ? (next[next.length - 1] ?? null) : clickedId };
  }
  return { ids: [clickedId], anchor: clickedId };
}

function pickNextIdAfterRemoval(
  orderedIds: string[],
  removedIds: Set<string>,
  referenceId: string | null
): string | null {
  const orderedRemaining = orderedIds.filter((id) => !removedIds.has(id));
  if (orderedRemaining.length === 0) return null;

  let searchFromIdx = -1;
  for (let i = 0; i < orderedIds.length; i += 1) {
    if (removedIds.has(orderedIds[i])) {
      searchFromIdx = i;
    }
  }
  if (referenceId && removedIds.size === 1) {
    const refIdx = orderedIds.indexOf(referenceId);
    if (refIdx >= 0) {
      searchFromIdx = refIdx;
    }
  }
  if (searchFromIdx >= 0) {
    for (let i = searchFromIdx + 1; i < orderedIds.length; i += 1) {
      if (!removedIds.has(orderedIds[i])) {
        return orderedIds[i];
      }
    }
  }
  return orderedRemaining[0];
}

const ClefSvgIcon: React.FC<{ clef: ClefType; className?: string }> = ({
  clef,
  className = 'w-4 h-5',
}) => {
  if (clef === 'treble') {
    return (
      <svg viewBox="0 0 24 32" fill="none" className={className} aria-hidden="true">
        <path
          d="M13.6 25.4c0 2-1.4 3.4-3.3 3.4-1.6 0-2.7-1-2.7-2.4 0-1.2 1-2.1 2.1-2.1 1 0 1.8.7 1.8 1.7 0 .6-.3 1.1-.7 1.4.8-.1 1.4-.9 1.4-2V5.2c0-2 .9-3.2 2-3.2 1.2 0 2.2 1.5 2.2 3.8 0 3.7-2.9 6.3-6.4 8.7-2.6 1.8-3.8 3.6-3.8 5.8 0 3 2.5 5 5.8 5 3.1 0 5.4-1.9 5.4-4.7 0-2.5-1.9-4.2-4.3-4.2-2.1 0-3.7 1.4-3.7 3.3 0 1.3.9 2.3 2 2.6"
          stroke="currentColor"
          strokeWidth="2.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (clef === 'bass') {
    return (
      <svg viewBox="0 0 26 28" fill="none" className={className} aria-hidden="true">
        <circle cx="6.2" cy="9.5" r="2.1" fill="currentColor" />
        <path
          d="M6.2 9.5c0-3.5 2.8-5.8 6.4-5.8 3.7 0 6.3 2.4 6.3 6.2 0 5.2-4.8 9.6-12.5 13.8"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="22.1" cy="7.5" r="1.65" fill="currentColor" />
        <circle cx="22.1" cy="13.5" r="1.65" fill="currentColor" />
      </svg>
    );
  }
  // Standard engraved C-clef (Altschlüssel / Bratschenschlüssel, SMuFL U+E05C):
  // thick left vertical bar + thin inner bar + symmetric upper/lower arches meeting
  // in a sharp inward point centered on the middle staff line (y = 14).
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <rect x="3.2" y="2.8" width="3.2" height="22.4" rx="0.6" fill="currentColor" />
      <rect x="8.2" y="2.8" width="1.45" height="22.4" rx="0.4" fill="currentColor" />
      <path
        d="M10.4 13.7C11.9 13.2 12.6 11.9 12.6 9.8C12.6 5.9 15.1 3.3 18.8 3.3C22.4 3.3 24.7 5.7 24.7 8.9C24.7 11.6 22.9 13.5 20.1 13.5C18.5 13.5 17.5 12.6 17.5 11.2C17.5 10.1 18.3 9.3 19.3 9.3C20.1 9.3 20.7 9.8 20.9 10.4C21.5 9.8 21.8 9.0 21.8 8.2C21.8 6.4 20.4 5.1 18.5 5.1C16.2 5.1 14.9 6.8 14.9 9.7C14.9 11.8 14.0 13.3 12.3 14.0C14.0 14.7 14.9 16.2 14.9 18.3C14.9 21.2 16.2 22.9 18.5 22.9C20.4 22.9 21.8 21.6 21.8 19.8C21.8 19.0 21.5 18.2 20.9 17.6C20.7 18.2 20.1 18.7 19.3 18.7C18.3 18.7 17.5 17.9 17.5 16.8C17.5 15.4 18.5 14.5 20.1 14.5C22.9 14.5 24.7 16.4 24.7 19.1C24.7 22.3 22.4 24.7 18.8 24.7C15.1 24.7 12.6 22.1 12.6 18.2C12.6 16.1 11.9 14.8 10.4 14.3Z"
        fill="currentColor"
      />
    </svg>
  );
};

interface ClefIconBarProps {
  value: ClefType | '';
  disabled?: boolean;
  compact?: boolean;
  ariaLabel: string;
  onChange: (clef: ClefType) => void;
}

const ClefIconBar: React.FC<ClefIconBarProps> = ({
  value,
  disabled = false,
  compact = false,
  ariaLabel,
  onChange,
}) => {
  const uiLanguage = useUiLanguage();
  const clefOptions = getClefOptions(uiLanguage);
  return (
  <div
    role="group"
    aria-label={ariaLabel}
    className={`inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5 ${
      compact ? 'gap-0.5 shrink-0' : 'w-full grid grid-cols-3 gap-0.5'
    }`}
  >
    {clefOptions.map((opt) => {
      const active = value === opt.value;
      return (
        <button
          key={opt.value}
          type="button"
          disabled={disabled}
          aria-pressed={active}
          aria-label={opt.label}
          title={opt.label}
          onClick={(e) => {
            e.stopPropagation();
            onChange(opt.value);
          }}
          className={`inline-flex items-center justify-center rounded transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
            compact ? 'px-2 py-1' : 'gap-1.5 px-2 py-1.5 text-[11px] font-medium'
          } ${
            active
              ? 'bg-blue-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <ClefSvgIcon clef={opt.value} className={compact ? 'w-4 h-4' : 'w-4 h-5'} />
          {!compact && <span>{opt.shortLabel}</span>}
        </button>
      );
    })}
  </div>
  );
};

const AccidentalSvgIcon: React.FC<{ kind: 'sharp' | 'flat'; className?: string }> = ({
  kind,
  className = 'w-3.5 h-3.5',
}) =>
  kind === 'sharp' ? (
    <svg viewBox="0 0 16 20" fill="none" className={className} aria-hidden="true">
      <line x1="5.6" y1="2.2" x2="5.6" y2="18.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="10.4" y1="1.6" x2="10.4" y2="17.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="2.5" y1="7.8" x2="13.5" y2="6.0" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <line x1="2.5" y1="13.8" x2="13.5" y2="12.0" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.2 2.0V16.8C8.2 15.2 11.4 13.0 11.4 10.6C11.4 9.0 10.1 8.2 8.6 8.2C7.2 8.2 6.0 9.0 5.2 10.1"
        stroke="currentColor"
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

const KeySignatureModeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-4' }) => (
  <svg viewBox="0 0 26 20" fill="none" className={className} aria-hidden="true">
    {[
      { x: 1.5, y: 0.4 },
      { x: 9.2, y: 4.0 },
      { x: 16.9, y: -1.4 },
    ].map(({ x, y }) => (
      <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(0.56)`}>
        <line x1="5.6" y1="2.2" x2="5.6" y2="18.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        <line x1="10.4" y1="1.6" x2="10.4" y2="17.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        <line x1="2.2" y1="7.8" x2="13.8" y2="5.9" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" />
        <line x1="2.2" y1="13.8" x2="13.8" y2="11.9" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" />
      </g>
    ))}
  </svg>
);

interface KeySignatureControlProps {
  value: number | '';
  disabled?: boolean;
  compact?: boolean;
  inputId?: string;
  ariaLabel: string;
  onChange: (fifths: number) => void;
}

const KeySignatureControl: React.FC<KeySignatureControlProps> = ({
  value,
  disabled = false,
  compact = false,
  inputId,
  ariaLabel,
  onChange,
}) => {
  const uiLanguage = useUiLanguage();
  const isEn = uiLanguage === 'en';
  const numVal = value === '' ? 0 : value;
  const isFlat = value !== '' && value < 0;
  const isSharp = value !== '' && value > 0;
  const clampFifths = (raw: number) => Math.max(-7, Math.min(7, Math.round(raw)));

  const handleSelectKind = (kind: 'flat' | 'sharp') => {
    const absCount = Math.max(1, Math.min(7, Math.abs(numVal)));
    if (kind === 'flat') {
      onChange(isFlat ? numVal : -absCount);
    } else {
      onChange(isSharp ? numVal : absCount);
    }
  };

  return (
    <div
      className={`flex items-center gap-1.5 ${compact ? 'shrink-0' : 'flex-wrap'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="group"
        aria-label={`${ariaLabel} ${isEn ? 'accidentals' : 'Vorzeichen'}`}
        className="inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5 gap-0.5 shrink-0"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isFlat}
          aria-label={isEn ? 'Flat accidental (negative count)' : 'b-Vorzeichen (negative Anzahl)'}
          title={isEn ? 'Flat accidental (♭, negative count)' : 'b-Vorzeichen (♭, negative Anzahl)'}
          onClick={() => handleSelectKind('flat')}
          className={`inline-flex items-center justify-center rounded transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
            compact ? 'px-1.5 py-1' : 'gap-1 px-2 py-1 text-[11px] font-medium'
          } ${
            isFlat
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900'
          }`}
        >
          <AccidentalSvgIcon kind="flat" className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-4'} />
          {!compact && <span>♭</span>}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isSharp}
          aria-label={isEn ? 'Sharp accidental (positive count)' : 'Kreuz-Vorzeichen (positive Anzahl)'}
          title={isEn ? 'Sharp accidental (♯, positive count)' : 'Kreuz-Vorzeichen (♯, positive Anzahl)'}
          onClick={() => handleSelectKind('sharp')}
          className={`inline-flex items-center justify-center rounded transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
            compact ? 'px-1.5 py-1' : 'gap-1 px-2 py-1 text-[11px] font-medium'
          } ${
            isSharp
              ? 'bg-amber-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900'
          }`}
        >
          <AccidentalSvgIcon kind="sharp" className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-4'} />
          {!compact && <span>♯</span>}
        </button>
      </div>
      <input
        id={inputId}
        type="number"
        min={-7}
        max={7}
        step={1}
        disabled={disabled}
        aria-label={
          isEn
            ? `${ariaLabel} count (-7 to +7, flat = negative)`
            : `${ariaLabel} Anzahl (-7 bis +7, b = negativ)`
        }
        placeholder={value === '' ? '±' : undefined}
        value={value === '' ? '' : String(value)}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '' || raw === '-') return;
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) return;
          onChange(clampFifths(parsed));
        }}
        className={`bg-white border border-amber-300 rounded-md font-mono tabular-nums text-slate-900 text-center focus:outline-none focus:ring-1 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 ${
          compact ? 'w-12 px-1 py-1 text-[11px]' : 'w-16 px-2 py-1.5 text-xs'
        }`}
      />
      {!compact && value !== '' && (
        <span className="text-[11px] font-medium text-amber-950 truncate">
          {formatKeySignatureLabel(value, uiLanguage)}
        </span>
      )}
    </div>
  );
};

const ALLOWED_TIME_BEATS = [2, 3, 4, 5, 6, 7, 9, 12] as const;
const ALLOWED_TIME_BEAT_TYPES = [2, 4, 8, 16] as const;

interface AllowedNumberSpinbuttonProps {
  id?: string;
  ariaLabel: string;
  allowedValues: readonly number[];
  value: number | '';
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextVal: number) => void;
}

const AllowedNumberSpinbutton: React.FC<AllowedNumberSpinbuttonProps> = ({
  id,
  ariaLabel,
  allowedValues,
  value,
  placeholder = '—',
  disabled = false,
  compact = false,
  onChange,
}) => {
  const [draft, setDraft] = useState<string>(value === '' ? '' : String(value));

  useEffect(() => {
    setDraft(value === '' ? '' : String(value));
  }, [value]);

  const stepValue = (dir: -1 | 1) => {
    if (disabled || allowedValues.length === 0) return;
    if (value === '') {
      const target = dir > 0 ? allowedValues[0] : allowedValues[allowedValues.length - 1];
      setDraft(String(target));
      onChange(target);
      return;
    }
    const idx = allowedValues.indexOf(value);
    let nextVal: number;
    if (idx >= 0) {
      const nextIdx = Math.max(0, Math.min(allowedValues.length - 1, idx + dir));
      nextVal = allowedValues[nextIdx];
    } else if (dir > 0) {
      nextVal =
        allowedValues.find((v) => v > value) ?? allowedValues[allowedValues.length - 1];
    } else {
      nextVal =
        [...allowedValues].reverse().find((v) => v < value) ?? allowedValues[0];
    }
    setDraft(String(nextVal));
    if (nextVal !== value) onChange(nextVal);
  };

  const commitOrRevert = (rawText: string) => {
    const trimmed = rawText.trim();
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (Number.isInteger(parsed) && allowedValues.includes(parsed)) {
        setDraft(String(parsed));
        if (parsed !== value) onChange(parsed);
        return;
      }
    }
    setDraft(value === '' ? '' : String(value));
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-stretch rounded border border-violet-300 bg-white overflow-hidden ${
        compact ? 'h-7' : 'w-full h-8'
      } ${disabled ? 'opacity-50 bg-slate-100' : ''}`}
    >
      <input
        id={id}
        type="text"
        inputMode="numeric"
        role="spinbutton"
        aria-label={ariaLabel}
        aria-valuemin={allowedValues[0]}
        aria-valuemax={allowedValues[allowedValues.length - 1]}
        aria-valuenow={typeof value === 'number' ? value : undefined}
        disabled={disabled}
        placeholder={value === '' ? placeholder : undefined}
        value={draft}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') {
            setDraft('');
            return;
          }
          if (!/^\d+$/.test(raw)) return;
          const matchesPrefix = allowedValues.some((v) => String(v).startsWith(raw));
          if (!matchesPrefix) return;
          setDraft(raw);
          const parsed = Number(raw);
          if (allowedValues.includes(parsed) && parsed !== value) {
            onChange(parsed);
          }
        }}
        onBlur={(e) => commitOrRevert(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            stepValue(1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            stepValue(-1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            commitOrRevert(draft);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(value === '' ? '' : String(value));
            e.currentTarget.blur();
          }
        }}
        className={`bg-white font-mono tabular-nums text-slate-900 text-center focus:outline-none focus:bg-violet-50/40 disabled:bg-slate-100 disabled:text-slate-400 ${
          compact ? 'w-7 px-0.5 text-[11px]' : 'flex-1 min-w-0 px-1.5 text-xs'
        }`}
      />
      <div
        className={`flex flex-col border-l border-violet-200 shrink-0 ${
          compact ? 'w-4' : 'w-5'
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          disabled={
            disabled ||
            (value !== '' && allowedValues.indexOf(value) === allowedValues.length - 1)
          }
          title={`${ariaLabel} +`}
          aria-label={`${ariaLabel} +`}
          onClick={() => stepValue(1)}
          className="flex-1 flex items-center justify-center border-b border-violet-200 text-slate-700 hover:bg-violet-50 active:bg-violet-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 select-none"
        >
          <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" aria-hidden="true">
            <path d="M5 2.2V7.8M2.2 5H7.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={
            disabled ||
            (value !== '' && allowedValues.indexOf(value) === 0)
          }
          title={`${ariaLabel} −`}
          aria-label={`${ariaLabel} −`}
          onClick={() => stepValue(-1)}
          className="flex-1 flex items-center justify-center text-slate-700 hover:bg-violet-50 active:bg-violet-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 select-none"
        >
          <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" aria-hidden="true">
            <path d="M2.2 5H7.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
};

interface CompactSpinInputProps {
  id?: string;
  ariaLabel: string;
  decreaseTitle: string;
  increaseTitle: string;
  min: number;
  max: number;
  value: number;
  isMixed?: boolean;
  disabled?: boolean;
  onChange: (nextVal: number) => void;
}

const CompactSpinInput: React.FC<CompactSpinInputProps> = ({
  id,
  ariaLabel,
  decreaseTitle,
  increaseTitle,
  min,
  max,
  value,
  isMixed = false,
  disabled = false,
  onChange,
}) => {
  const clampVal = (raw: number) => Math.max(min, Math.min(max, Math.round(raw)));
  return (
    <div className="flex w-full items-center rounded border border-slate-300 bg-white overflow-hidden">
      <button
        type="button"
        disabled={disabled || (!isMixed && value <= min)}
        onClick={() => onChange(clampVal(value - 1))}
        title={decreaseTitle}
        aria-label={decreaseTitle}
        className="px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-white cursor-pointer disabled:cursor-not-allowed border-r border-slate-200 shrink-0"
      >
        −
      </button>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={1}
        disabled={disabled}
        value={isMixed ? '' : value}
        placeholder={isMixed ? '—' : undefined}
        onChange={(e) => {
          if (e.target.value === '') return;
          const val = Number(e.target.value);
          if (Number.isFinite(val)) onChange(clampVal(val));
        }}
        aria-label={ariaLabel}
        className="w-full min-w-0 flex-1 py-1 text-center text-xs font-medium text-slate-800 tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        disabled={disabled || (!isMixed && value >= max)}
        onClick={() => onChange(clampVal(value + 1))}
        title={increaseTitle}
        aria-label={increaseTitle}
        className="px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-white cursor-pointer disabled:cursor-not-allowed border-l border-slate-200 shrink-0"
      >
        +
      </button>
    </div>
  );
};

const NoteValueModeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M7.5 14.5V4.8L16 3.2V13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7.5 5.4L16 3.8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <ellipse cx="5.2" cy="14.8" rx="2.7" ry="2" transform="rotate(-18 5.2 14.8)" fill="currentColor" />
    <ellipse cx="13.7" cy="13.3" rx="2.7" ry="2" transform="rotate(-18 13.7 13.3)" fill="currentColor" />
  </svg>
);

const EighthRestModeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="7.4" cy="6.6" r="1.9" fill="currentColor" />
    <path
      d="M8.6 7.4C10.1 8.1 11.7 7.6 12.9 6.0L8.8 16.5"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ArcModeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M2.6 13.2C5.2 6.8 14.8 6.8 17.4 13.2"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <circle cx="3.2" cy="14.6" r="1.5" fill="currentColor" />
    <circle cx="16.8" cy="14.6" r="1.5" fill="currentColor" />
  </svg>
);

const MetronomeModeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.4 3.4H13.6L16.4 16.8H3.6L6.4 3.4Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <line x1="5.2" y1="13.8" x2="14.8" y2="13.8" stroke="currentColor" strokeWidth="1.4" />
    <line x1="10" y1="13.8" x2="15.2" y2="5.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="13.4" cy="8.3" r="1.3" fill="currentColor" />
  </svg>
);

const ChordStackModeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    {[4.2, 10, 15.8].map((cy) => (
      <path
        key={cy}
        fill="currentColor"
        fillRule="evenodd"
        d={`M 5.4 ${cy} A 4.6 2.9 0 1 0 14.6 ${cy} A 4.6 2.9 0 1 0 5.4 ${cy} Z M 7.9 ${cy} A 2.1 1.65 0 1 1 12.1 ${cy} A 2.1 1.65 0 1 1 7.9 ${cy} Z`}
      />
    ))}
  </svg>
);

export const GuidedOmrWorkspace: React.FC<GuidedOmrWorkspaceProps> = ({
  headerEndSlot,
  topBanner,
  sourceBase64,
  sourceMimeType,
  sourceFilename,
  pdfFile,
  pdfPage,
  pdfPageCount,
  isSourceLoading,
  sourceError,
  onSelectFile,
  onSelectSample,
  onChangePdfPage,
  onRasterizePdfPage,
  onSyncActivePageSource,
  onInitializeSession,
  onScoreConfirmed,
  onClearScore,
  onClearSource,
}) => {
  const uiLanguage = useUiLanguage();
  const wt = getWorkbenchStrings(uiLanguage);
  const STEPS_META = useMemo(() => getStepsMeta(uiLanguage), [uiLanguage]);
  const BARLINE_LABELS = useMemo(() => getBarlineLabels(uiLanguage), [uiLanguage]);
  const NOTE_TYPE_DE = useMemo(() => getNoteTypeLabels(uiLanguage), [uiLanguage]);
  const [session, setSession] = useState<GuidedOmrSessionState | null>(null);
  const sessionRef = useRef<GuidedOmrSessionState | null>(null);
  sessionRef.current = session;

  const [activeStep, setActiveStep] = useState<WorkflowStepId>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<WorkflowStepId>(1);
  const [lockedSteps, setLockedSteps] = useState<Set<WorkflowStepId>>(() => new Set());
  const [savedWorkflowSteps, setSavedWorkflowSteps] = useState<Set<WorkflowStepId>>(() => new Set());
  const [initializedSourceKey, setInitializedSourceKey] = useState<string | null>(null);
  const [historyByStep, setHistoryByStep] = useState<
    Partial<Record<GuidedStepId, { past: GuidedEditableSnapshot[]; future: GuidedEditableSnapshot[] }>>
  >({});
  const dragSnapshotRef = useRef<GuidedEditableSnapshot | null>(null);

  // Multi-page PDF & Step 13 confirmed score state
  const isMultiPagePdf = Boolean(pdfFile && pdfPageCount > 1);
  const [pageRecords, setPageRecords] = useState<Record<number, PdfPageRecord>>({});
  const pageRecordsRef = useRef<Record<number, PdfPageRecord>>({});
  pageRecordsRef.current = pageRecords;
  const [activePdfPageKey, setActivePdfPageKey] = useState<number>(pdfPage);
  const [combinedScore, setCombinedScore] = useState<OmrScoreResult | null>(null);
  const [pageJumpInput, setPageJumpInput] = useState<string>('1');
  const [isNextPageLoading, setIsNextPageLoading] = useState(false);
  const [nextPageError, setNextPageError] = useState<string | null>(null);
  const [isAppendingPage, setIsAppendingPage] = useState(false);
  const isAppendingPageRef = useRef(false);
  isAppendingPageRef.current = isAppendingPage;
  const [pendingAppendPageKey, setPendingAppendPageKey] = useState<number | null>(null);
  const pendingAppendPageKeyRef = useRef<number | null>(null);
  pendingAppendPageKeyRef.current = pendingAppendPageKey;
  const lastPdfFileRef = useRef<File | null>(null);

  const getAutoDetectStepIds = (
    start: WorkflowStepId,
    target: WorkflowStepId
  ): WorkflowStepId[] => {
    const ids: WorkflowStepId[] = [];
    for (let s = start; s <= Math.min(12, target); s++) {
      ids.push(s as WorkflowStepId);
    }
    if (start <= 14 && target >= 14) ids.push(14);
    if (start <= 15 && target >= 15) ids.push(15);
    if (ids.length === 0 && target >= start) ids.push(target);
    return ids;
  };
  const makeInitialAutoDetectSteps = (
    start: WorkflowStepId = 1,
    target: WorkflowStepId = 15
  ): AutoDetectProgressStep[] =>
    getAutoDetectStepIds(start, target).map((stepId) => ({ stepId, status: 'pending' }));

  const [autoDetectTargetStep, setAutoDetectTargetStep] = useState<WorkflowStepId>(15);
  useEffect(() => {
    setAutoDetectTargetStep(15);
  }, [activeStep]);

  const [autoDetectState, setAutoDetectState] = useState<AutoDetectModalState>({
    isOpen: false,
    isRunning: false,
    isCancelling: false,
    isComplete: false,
    errorMessage: null,
    warningMessage: null,
    lastCompletedStep: null,
    startStep: 1,
    targetStep: 15,
    steps: makeInitialAutoDetectSteps(1, 15),
  });
  const autoDetectRunningRef = useRef(false);
  const autoDetectCancelRef = useRef(false);
  const autoDetectAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (lastPdfFileRef.current !== pdfFile) {
      lastPdfFileRef.current = pdfFile;
      if (!isAppendingPageRef.current) {
        setPageRecords({});
        pageRecordsRef.current = {};
        setCombinedScore(null);
        setActivePdfPageKey(1);
        setPageJumpInput('1');
        setNextPageError(null);
      }
    }
  }, [pdfFile]);

  useEffect(() => {
    if (activeStep === 1 && !isAppendingPageRef.current) {
      setActivePdfPageKey(pdfPage);
    }
  }, [activeStep, pdfPage]);

  const processedPageNumbers = useMemo(
    () =>
      Object.keys(pageRecords)
        .map(Number)
        .sort((a, b) => a - b),
    [pageRecords]
  );

  const completedPdfPages = useMemo(
    () =>
      processedPageNumbers.filter((num) => Boolean(pageRecords[num]?.pageScore)),
    [processedPageNumbers, pageRecords]
  );

  const currentProcessPageIndex = processedPageNumbers.indexOf(activePdfPageKey);

  useEffect(() => {
    if (currentProcessPageIndex >= 0) {
      setPageJumpInput(String(currentProcessPageIndex + 1));
    }
  }, [currentProcessPageIndex]);

  const [toolMode, setToolMode] = useState<OverlayToolMode>('select');
  const [isStepLoading, setIsStepLoading] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isDetectingInstruments, setIsDetectingInstruments] = useState(false);
  const [instrumentOcrHint, setInstrumentOcrHint] = useState<string | null>(null);

  const [selectedSystemIds, setSelectedSystemIds] = useState<string[]>([]);
  const [anchorSystemId, setAnchorSystemId] = useState<string | null>(null);
  const [selectedBarlineIds, setSelectedBarlineIds] = useState<string[]>([]);
  const [anchorBarlineId, setAnchorBarlineId] = useState<string | null>(null);
  const [selectedNoteheadIds, setSelectedNoteheadIds] = useState<string[]>([]);
  const [anchorNoteheadId, setAnchorNoteheadId] = useState<string | null>(null);
  const [selectedBeamIds, setSelectedBeamIds] = useState<string[]>([]);
  const [anchorBeamId, setAnchorBeamId] = useState<string | null>(null);
  const [selectedRestIds, setSelectedRestIds] = useState<string[]>([]);
  const [anchorRestId, setAnchorRestId] = useState<string | null>(null);
  const [selectedArcIds, setSelectedArcIds] = useState<string[]>([]);
  const [anchorArcId, setAnchorArcId] = useState<string | null>(null);
  const [selectedClefSystemIds, setSelectedClefSystemIds] = useState<string[]>([]);
  const [anchorClefSystemId, setAnchorClefSystemId] = useState<string | null>(null);
  const [selectedKeyBoxSystemIds, setSelectedKeyBoxSystemIds] = useState<string[]>([]);
  const [anchorKeyBoxSystemId, setAnchorKeyBoxSystemId] = useState<string | null>(null);
  const [selectedTimeSignatureSystemIds, setSelectedTimeSignatureSystemIds] = useState<string[]>([]);
  const [anchorTimeSignatureSystemId, setAnchorTimeSignatureSystemId] = useState<string | null>(null);

  const focusSeqRef = useRef(1);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const focusPoint = (x: number, y: number) => {
    focusSeqRef.current += 1;
    setFocusTarget({ x, y, seq: focusSeqRef.current });
  };

  const fitCommandSeqRef = useRef(1);
  const [canvasFitCommand, setCanvasFitCommand] = useState<{
    mode: CanvasZoomMode;
    seq: number;
  } | null>(null);
  const triggerCanvasFitMode = (mode: CanvasZoomMode) => {
    fitCommandSeqRef.current += 1;
    setCanvasFitCommand({ mode, seq: fitCommandSeqRef.current });
  };

  const [voiceFilter, setVoiceFilter] = useState<'all' | VoiceNumber>('all');
  const [voiceDisplayMode, setVoiceDisplayMode] = useState<'filter' | 'highlight'>('filter');
  const [barlineInputPreset, setBarlineInputPreset] = useState<BarlineKind>('single');
  const [timeSignatureInputPreset, setTimeSignatureInputPreset] = useState<{
    beats: number;
    beatType: number;
  }>({ beats: 4, beatType: 4 });
  const [coupleAccoladeBarlines, setCoupleAccoladeBarlines] = useState(true);
  const [showLedgerLines, setShowLedgerLines] = useState(false);
  const [showBeamSpans, setShowBeamSpans] = useState(false);
  const [eraseTargetOverlay, setEraseTargetOverlay] = useState<'none' | 'ledger' | 'beam'>('none');
  const [stemAddToolKind, setStemAddToolKind] = useState<'stem' | 'beam'>('stem');
  const [stemInputPreset, setStemInputPreset] = useState<StemInputPreset>({
    noteType: 'quarter',
    voices: [1],
    stemSide: 'auto',
  });
  const [beamInputPreset, setBeamInputPreset] = useState<{
    beamLevel: 1 | 2;
    stemSide: 'auto' | 'up' | 'down';
  }>({ beamLevel: 1, stemSide: 'auto' });
  const [pendingBeamStartNoteId, setPendingBeamStartNoteId] = useState<string | null>(null);
  const [dotInputPreset, setDotInputPreset] = useState<0 | 1 | 2>(1);
  const [restInputPreset, setRestInputPreset] = useState<RestInputPreset>({
    restType: 'quarter',
    dots: 0,
    voices: [1],
  });
  const [controlInputMode, setControlInputMode] = useState<ControlInputMode>('note');
  const [selectedHarmonyId, setSelectedHarmonyId] = useState<string | null>(null);
  const [editingHarmonyId, setEditingHarmonyId] = useState<string | null>(null);
  const [harmonyDraftText, setHarmonyDraftText] = useState<string>('C');
  const [harmonyEditText, setHarmonyEditText] = useState<string>('');
  const [harmonyError, setHarmonyError] = useState<string | null>(null);
  const [isHarmonyOcrLoading, setIsHarmonyOcrLoading] = useState(false);
  const [harmonyStatusMessage, setHarmonyStatusMessage] = useState<string | null>(null);
  const [showHarmonySearchBands, setShowHarmonySearchBands] = useState(true);
  const [selectedLyricId, setSelectedLyricId] = useState<string | null>(null);
  const [selectedLyricRowIds, setSelectedLyricRowIds] = useState<string[]>([]);
  const [anchorLyricRowId, setAnchorLyricRowId] = useState<string | null>(null);
  const [selectedLyricBandIds, setSelectedLyricBandIds] = useState<string[]>([]);
  const [anchorLyricBandId, setAnchorLyricBandId] = useState<string | null>(null);
  const [editingLyricCell, setEditingLyricCell] = useState<LyricCellTarget | null>(null);
  const [lyricError, setLyricError] = useState<string | null>(null);
  const [isLyricsOcrLoading, setIsLyricsOcrLoading] = useState(false);
  const [lyricsStatusMessage, setLyricsStatusMessage] = useState<string | null>(null);
  const [showLyricsSearchBands, setShowLyricsSearchBands] = useState(true);
  const [activeVerseTab, setActiveVerseTab] = useState<number>(1);
  const [verseTextDraft, setVerseTextDraft] = useState<string>('');
  const [isVerseDraftDirty, setIsVerseDraftDirty] = useState<boolean>(false);
  const prevEffectiveVerseRef = useRef<number>(1);
  const prevActiveStepRef = useRef<WorkflowStepId>(activeStep);
  const autoFetchingLyricBandsRef = useRef(false);
  const [arcInputPreset, setArcInputPreset] = useState<{
    kind: 'auto' | ArcKind;
    placement: 'auto' | ArcPlacement;
  }>({ kind: 'auto', placement: 'auto' });
  const [pendingArcStartNoteId, setPendingArcStartNoteId] = useState<string | null>(null);
  const [accidentalInputPreset, setAccidentalInputPreset] = useState<
    'none' | 'sharp' | 'flat' | 'natural'
  >('sharp');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const breadcrumbNavRef = useRef<HTMLElement>(null);
  const breadcrumbBtnRefs = useRef<Partial<Record<WorkflowStepId, HTMLButtonElement | null>>>({});
  const [isFullscreenPanelOpen, setIsFullscreenPanelOpen] = useState(true);
  const {
    sidePanelWidth,
    isResizingSidePanel,
    startSidePanelResize,
    resetSidePanelWidth,
    handleSidePanelKeyDown,
  } = useSidePanelWidth();

  const currentSourceKey = sourceBase64
    ? `${sourceFilename ?? ''}::${sourceBase64.length}::${sourceBase64.slice(0, 64)}`
    : null;

  const isHarmonyStep = activeStep === 12;
  const isLyricsStep = activeStep === 14;

  // Automatically scroll the breadcrumb tab bar horizontally until the active step tab is fully visible
  useEffect(() => {
    const navEl = breadcrumbNavRef.current;
    const btnEl = breadcrumbBtnRefs.current[activeStep];
    if (!navEl || !btnEl) return;
    const pad = 12;
    const navRect = navEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    if (btnRect.left < navRect.left + pad) {
      const delta = btnRect.left - (navRect.left + pad);
      navEl.scrollTo({
        left: Math.max(0, navEl.scrollLeft + delta),
        behavior: 'smooth',
      });
    } else if (btnRect.right > navRect.right - pad) {
      const delta = btnRect.right - (navRect.right - pad);
      navEl.scrollTo({
        left: navEl.scrollLeft + delta,
        behavior: 'smooth',
      });
    }
  }, [activeStep]);

  const verseEditorInfo = useMemo(() => {
    if (!session) {
      return {
        verseNumbers: [1],
        effectiveVerse: 1,
        computedText: '',
        rows: [] as Array<{ sys: GuidedStaffSystem; row: LyricRowBand; items: GuidedLyricItem[] }>,
      };
    }
    const currentLyrics = session.lyrics ?? [];
    const currentBands = session.lyricSearchBands ?? {};
    const sortedSystems = [...session.systems].sort((a, b) => a.leftTopY - b.leftTopY);
    const verseSet = new Set<number>();
    const allEntries: Array<{ sys: GuidedStaffSystem; row: LyricRowBand; items: GuidedLyricItem[] }> = [];

    for (const sys of sortedSystems) {
      const avgGap = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2).lineGap;
      const explicit = [...(currentBands[sys.id]?.rows ?? [])];
      const byId = new Map<string, LyricRowBand>(explicit.map((r) => [r.id, r]));
      const sysLyrics = currentLyrics.filter((ly) => ly.systemId === sys.id);
      for (const ly of sysLyrics) {
        const matched =
          (ly.rowId && byId.get(ly.rowId)) ??
          Array.from(byId.values()).find((r) => r.verses.includes(ly.verse));
        if (!matched) {
          const synId = ly.rowId || `row-${sys.id}-v${ly.verse}`;
          const yTop = Math.max(
            Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 2),
            ly.y
          );
          byId.set(synId, {
            id: synId,
            systemId: sys.id,
            yTop,
            yBottom: yTop + Math.max(17, Math.round(avgGap * 1.48)),
            verses: ly.verses && ly.verses.length > 0 ? ly.verses : [ly.verse],
            repeats: ly.repeats,
            label: ly.rowLabel,
          });
        }
      }
      const sysRows = Array.from(byId.values()).sort(
        (a, b) => a.yTop - b.yTop || (a.verses[0] ?? 1) - (b.verses[0] ?? 1)
      );
      for (const row of sysRows) {
        const vs = row.verses.length > 0 ? row.verses : [1];
        for (const v of vs) verseSet.add(v);
        const items = sysLyrics
          .filter((ly) => ly.rowId === row.id || (!ly.rowId && vs.includes(ly.verse)))
          .sort((a, b) => a.x - b.x);
        allEntries.push({ sys, row, items });
      }
    }
    for (const ly of currentLyrics) {
      if (ly.verses && ly.verses.length > 0) {
        for (const v of ly.verses) verseSet.add(v);
      } else {
        verseSet.add(ly.verse);
      }
    }

    const verseNumbers =
      verseSet.size > 0 ? Array.from(verseSet).sort((a, b) => a - b) : [1];
    const effectiveVerse = verseNumbers.includes(activeVerseTab)
      ? activeVerseTab
      : verseNumbers[0];
    const matchingRows = allEntries.filter((e) =>
      (e.row.verses.length > 0 ? e.row.verses : [1]).includes(effectiveVerse)
    );
    const computedText = matchingRows
      .map((e) => formatRowSyllablesToRunningText(e.items))
      .join('\n');

    return {
      verseNumbers,
      effectiveVerse,
      computedText,
      rows: matchingRows,
    };
  }, [session, activeVerseTab]);

  useEffect(() => {
    const verseChanged = prevEffectiveVerseRef.current !== verseEditorInfo.effectiveVerse;
    prevEffectiveVerseRef.current = verseEditorInfo.effectiveVerse;
    if (verseChanged || !isVerseDraftDirty) {
      setVerseTextDraft(verseEditorInfo.computedText);
      if (verseChanged && isVerseDraftDirty) {
        setIsVerseDraftDirty(false);
      }
    }
  }, [verseEditorInfo.computedText, verseEditorInfo.effectiveVerse, isLyricsStep, isVerseDraftDirty]);
  const omrStep: GuidedStepId | null =
    activeStep >= 2 && activeStep <= 8
      ? ((activeStep - 1) as GuidedStepId)
      : activeStep >= 9 && activeStep <= 11
        ? (activeStep as GuidedStepId)
        : activeStep === 12
          ? (11 as GuidedStepId)
          : activeStep === 13 || activeStep === 14
            ? (12 as GuidedStepId)
            : null;
  useEffect(() => {
    const prevStep = prevActiveStepRef.current;
    prevActiveStepRef.current = activeStep;

    if (!isHarmonyStep && !(activeStep === 13 && controlInputMode === 'harmony')) {
      setEditingHarmonyId(null);
    }
    if (!isLyricsStep) {
      setEditingLyricCell(null);
    }

    // Start Steps 12 (Akkorde) and 14 (Liedtext) with search-band editing ACTIVE by default
    if (isHarmonyStep && prevStep !== 12) {
      setShowHarmonySearchBands(true);
      setEditingHarmonyId(null);
      const cur = sessionRef.current;
      if (cur && (!cur.harmonySearchBands || Object.keys(cur.harmonySearchBands).length === 0)) {
        const lowerGrandIds = getGrandStaffLowerSystemIds(cur.systems);
        const defaults: Record<string, ChordSearchBand> = {};
        for (const sys of cur.systems) {
          const isActive =
            sys.chordsEnabled === true ||
            (sys.chordsEnabled === undefined && !lowerGrandIds.has(sys.id));
          if (!isActive) continue;
          const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
          const staffTop = Math.min(sys.leftTopY, sys.rightTopY);
          const topY = Math.max(4, Math.round(staffTop - g.lineGap * 6.0));
          const bottomY = Math.max(topY + 16, Math.round(staffTop - g.lineGap * 0.35));
          defaults[sys.id] = { topY, bottomY };
        }
        setSession((prev) =>
          prev && (!prev.harmonySearchBands || Object.keys(prev.harmonySearchBands).length === 0)
            ? { ...prev, harmonySearchBands: defaults }
            : prev
        );
      }
    }

    if (isLyricsStep && prevStep !== 14) {
      setShowLyricsSearchBands(true);
      setEditingLyricCell(null);
      const cur = sessionRef.current;
      if (cur && !autoFetchingLyricBandsRef.current) {
        const existingBands = cur.lyricSearchBands ?? {};
        const hasAllRows =
          cur.systems.length > 0 &&
          cur.systems.every((s) => s.lyricsEnabled === false || existingBands[s.id]?.rows !== undefined);
        if (!hasAllRows) {
          autoFetchingLyricBandsRef.current = true;
          setIsLyricsOcrLoading(true);
          setLyricError(null);
          detectLyricBands(
            {
              sessionId: cur.sessionId,
              fileBase64: sourceBase64 ?? undefined,
              mimeType: sourceMimeType ?? undefined,
              filename: cur.filename,
              systems: cur.systems,
              clefs: cur.clefs,
              keyBoxes: cur.keyBoxes,
              timeSignature: cur.timeSignature,
              timeSignatures: cur.timeSignatures,
              barlines: cur.barlines,
              beams: cur.beams ?? [],
              arcs: cur.arcs ?? [],
              noteheads: cur.noteheads,
              harmonies: cur.harmonies ?? [],
              chordSearchBands: cur.harmonySearchBands,
              searchBands: Object.keys(existingBands).length > 0 ? existingBands : undefined,
            },
            {
              fallbackError:
                uiLanguage === 'en'
                  ? 'Search band detection failed.'
                  : 'Suchbereich-Erkennung fehlgeschlagen.',
            }
          )
            .then((data) => {
              if (data.resolvedSearchBands) {
                const resolved = data.resolvedSearchBands;
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        systems: syncAutoGrandStaffLyricsEnabled(prev.systems, resolved),
                        lyricSearchBands: resolved,
                      }
                    : prev
                );
              }
            })
            .catch((err) => {
              setLyricError(
                err instanceof Error
                  ? err.message
                  : uiLanguage === 'en'
                    ? 'Error analyzing search bands.'
                    : 'Fehler bei der Suchbereich-Analyse.'
              );
            })
            .finally(() => {
              autoFetchingLyricBandsRef.current = false;
              setIsLyricsOcrLoading(false);
            });
        }
      }
    }
  }, [activeStep, isHarmonyStep, isLyricsStep, controlInputMode, sourceBase64, sourceMimeType]);
  // Steps are never locked; all edits are saved directly while lockedSteps tracks completed steps
  const isCurrentLocked = false;
  const stepMeta = STEPS_META[activeStep - 1];
  const currentHistory = omrStep ? (historyByStep[omrStep] ?? { past: [], future: [] }) : { past: [], future: [] };
  const canUndo =
    omrStep !== null && session !== null && !isCurrentLocked && !isStepLoading && currentHistory.past.length > 0;
  const canRedo =
    omrStep !== null && session !== null && !isCurrentLocked && !isStepLoading && currentHistory.future.length > 0;

  const pushHistorySnapshot = (targetOmrStep: GuidedStepId, snapshot: GuidedEditableSnapshot) => {
    setHistoryByStep((prev) => {
      const entry = prev[targetOmrStep] ?? { past: [], future: [] };
      return {
        ...prev,
        [targetOmrStep]: {
          past: [...entry.past, snapshot].slice(-60),
          future: [],
        },
      };
    });
  };

  const commitDiscreteMutation = () => {
    if (isCurrentLocked || !omrStep || !sessionRef.current) return;
    pushHistorySnapshot(omrStep, takeSessionSnapshot(sessionRef.current));
  };

  const handleInteractionStart = () => {
    if (isCurrentLocked || !omrStep || !sessionRef.current) return;
    dragSnapshotRef.current = takeSessionSnapshot(sessionRef.current);
  };

  const handleInteractionEnd = () => {
    const startSnap = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    if (!startSnap || isCurrentLocked || !omrStep || !sessionRef.current) return;
    const endSnap = takeSessionSnapshot(sessionRef.current);
    if (!snapshotsEqual(startSnap, endSnap)) {
      pushHistorySnapshot(omrStep, startSnap);
    }
  };

  const handleUndo = () => {
    if (!canUndo || !omrStep || !sessionRef.current) return;
    const entry = historyByStep[omrStep];
    if (!entry || entry.past.length === 0) return;
    const previous = entry.past[entry.past.length - 1];
    const currentSnap = takeSessionSnapshot(sessionRef.current);
    setHistoryByStep((prev) => {
      const cur = prev[omrStep] ?? { past: [], future: [] };
      return {
        ...prev,
        [omrStep]: {
          past: cur.past.slice(0, -1),
          future: [currentSnap, ...cur.future].slice(0, 60),
        },
      };
    });
    setSession((prev) => (prev ? { ...prev, ...previous } : prev));
  };

  const handleRedo = () => {
    if (!canRedo || !omrStep || !sessionRef.current) return;
    const entry = historyByStep[omrStep];
    if (!entry || entry.future.length === 0) return;
    const nextSnap = entry.future[0];
    const currentSnap = takeSessionSnapshot(sessionRef.current);
    setHistoryByStep((prev) => {
      const cur = prev[omrStep] ?? { past: [], future: [] };
      return {
        ...prev,
        [omrStep]: {
          past: [...cur.past, currentSnap].slice(-60),
          future: cur.future.slice(1),
        },
      };
    });
    setSession((prev) => (prev ? { ...prev, ...nextSnap } : prev));
  };

  const handleSelectAll = () => {
    if (!session || !omrStep || isHarmonyStep) return;
    if (isLyricsStep) {
      if (showLyricsSearchBands) {
        const ids = session.systems
          .filter((s) => s.lyricsEnabled !== false && Boolean(session.lyricSearchBands?.[s.id]))
          .map((s) => s.id);
        setSelectedLyricBandIds(ids);
        setAnchorLyricBandId(ids[0] ?? null);
      } else {
        setSelectedLyricRowIds(orderedLyricRowIds);
        setAnchorLyricRowId(orderedLyricRowIds[0] ?? null);
      }
      return;
    }
    if (omrStep === 1) {
      const ids = session.systems.map((s) => s.id);
      setSelectedSystemIds(ids);
      setAnchorSystemId(ids[0] ?? null);
    } else if (omrStep === 2) {
      const ids = session.barlines.map((b) => b.id);
      setSelectedBarlineIds(ids);
      setAnchorBarlineId(ids[0] ?? null);
    } else if (omrStep === 3) {
      const ids = session.systems.map((s) => s.id);
      setSelectedClefSystemIds(ids);
      setAnchorClefSystemId(ids[0] ?? null);
    } else if (omrStep === 4) {
      const ids = session.systems.map((s) => s.id);
      setSelectedKeyBoxSystemIds(ids);
      setAnchorKeyBoxSystemId(ids[0] ?? null);
    } else if (omrStep === 5) {
      const ids = session.systems.map((s) => s.id);
      setSelectedTimeSignatureSystemIds(ids);
      setAnchorTimeSignatureSystemId(ids[0] ?? null);
    } else if (omrStep === 6 || omrStep === 7 || omrStep === 8 || omrStep === 11) {
      const ids = session.noteheads.map((n) => n.id);
      setSelectedNoteheadIds(ids);
      setAnchorNoteheadId(ids[0] ?? null);
      if (omrStep === 7) {
        setSelectedBeamIds([]);
        setAnchorBeamId(null);
      }
    } else if (omrStep === 9) {
      const ids = (session.rests ?? []).map((r) => r.id);
      setSelectedRestIds(ids);
      setAnchorRestId(ids[0] ?? null);
    } else if (omrStep === 10) {
      const ids = (session.arcs ?? []).map((a) => a.id);
      setSelectedArcIds(ids);
      setAnchorArcId(ids[0] ?? null);
    } else if (omrStep === 12) {
      const restrictVoice = voiceDisplayMode === 'filter' && voiceFilter !== 'all';
      if (controlInputMode === 'arc') {
        const arcIds = (session.arcs ?? [])
          .filter((a) => !restrictVoice || getArcVoices(a).includes(voiceFilter))
          .map((a) => a.id);
        setSelectedArcIds(arcIds);
        setAnchorArcId(arcIds[0] ?? null);
      } else if (controlInputMode === 'clef') {
        const ids = session.systems.map((s) => s.id);
        setSelectedClefSystemIds(ids);
        setAnchorClefSystemId(ids[0] ?? null);
      } else if (controlInputMode === 'key') {
        const ids = session.systems.map((s) => s.id);
        setSelectedKeyBoxSystemIds(ids);
        setAnchorKeyBoxSystemId(ids[0] ?? null);
      } else if (controlInputMode === 'time') {
        const ids = session.systems.map((s) => s.id);
        setSelectedTimeSignatureSystemIds(ids);
        setAnchorTimeSignatureSystemId(ids[0] ?? null);
      } else if (controlInputMode === 'rest') {
        const rIds = (session.rests ?? [])
          .filter((r) => !restrictVoice || getRestVoices(r).includes(voiceFilter))
          .map((r) => r.id);
        setSelectedRestIds(rIds);
        setAnchorRestId(rIds[0] ?? null);
      } else if (controlInputMode === 'accidental') {
        const nhIds = session.noteheads
          .filter((n) => !restrictVoice || getNoteheadVoices(n).includes(voiceFilter))
          .map((n) => n.id);
        setSelectedNoteheadIds(nhIds);
        setAnchorNoteheadId(nhIds[0] ?? null);
      } else if (controlInputMode === 'note') {
        const nhIds = session.noteheads
          .filter((n) => !restrictVoice || getNoteheadVoices(n).includes(voiceFilter))
          .map((n) => n.id);
        const rIds = (session.rests ?? [])
          .filter((r) => !restrictVoice || getRestVoices(r).includes(voiceFilter))
          .map((r) => r.id);
        setSelectedNoteheadIds(nhIds);
        setAnchorNoteheadId(nhIds[0] ?? null);
        setSelectedRestIds(rIds);
        setAnchorRestId(rIds[0] ?? null);
      }
    }
  };

  const prevNonZoomToolRef = useRef<OverlayToolMode>('select');
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  if (toolMode !== 'zoom') {
    prevNonZoomToolRef.current = toolMode;
  }

  useEffect(() => {
    if (omrStep !== 7 || toolMode !== 'add' || stemAddToolKind !== 'beam' || isCurrentLocked) {
      setPendingBeamStartNoteId(null);
    }
    if (
      !(omrStep === 10 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'arc')) ||
      toolMode !== 'add' ||
      isCurrentLocked
    ) {
      setPendingArcStartNoteId(null);
    }
  }, [omrStep, isLyricsStep, controlInputMode, toolMode, stemAddToolKind, isCurrentLocked]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      shortcutHandlerRef.current(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const orderedSystemIds = useMemo(() => {
    if (!session) return [];
    return [...session.systems].sort((a, b) => a.leftTopY - b.leftTopY).map((s) => s.id);
  }, [session]);

  const systemRankMap = useMemo(() => {
    const rank: Record<string, number> = {};
    orderedSystemIds.forEach((id, idx) => {
      rank[id] = idx;
    });
    return rank;
  }, [orderedSystemIds]);

  const accoladeCountsByIndex = useMemo(() => {
    const map = new Map<number, number>();
    if (!session) return map;
    session.systems.forEach((sys, idx) => {
      const aIdx = sys.accoladeIndex ?? idx + 1;
      map.set(aIdx, (map.get(aIdx) ?? 0) + 1);
    });
    return map;
  }, [session]);

  const orderedBarlineIds = useMemo(() => {
    if (!session) return [];
    return [...session.barlines]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        return ra !== rb ? ra - rb : a.x - b.x;
      })
      .map((b) => b.id);
  }, [session, systemRankMap]);

  const orderedNoteheadIds = useMemo(() => {
    if (!session) return [];
    return [...session.noteheads]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        if (ra !== rb) return ra - rb;
        if (a.x !== b.x) return a.x - b.x;
        return a.staffPos - b.staffPos;
      })
      .map((n) => n.id);
  }, [session, systemRankMap]);

  const orderedRestIds = useMemo(() => {
    if (!session) return [];
    return [...(session.rests ?? [])]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        return ra !== rb ? ra - rb : a.x - b.x;
      })
      .map((r) => r.id);
  }, [session, systemRankMap]);

  const orderedBeamIds = useMemo(() => {
    if (!session) return [];
    return [...(session.beams ?? [])]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        return ra !== rb ? ra - rb : a.startX - b.startX;
      })
      .map((bm) => bm.id);
  }, [session, systemRankMap]);

  const orderedArcIds = useMemo(() => {
    if (!session) return [];
    const byId = new Map(session.noteheads.map((n) => [n.id, n]));
    return [...(session.arcs ?? [])]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        if (ra !== rb) return ra - rb;
        const ax = byId.get(a.startNoteId)?.x ?? 0;
        const bx = byId.get(b.startNoteId)?.x ?? 0;
        return ax - bx;
      })
      .map((arc) => arc.id);
  }, [session, systemRankMap]);

  const orderedHarmonyIds = useMemo(() => {
    if (!session) return [];
    return [...(session.harmonies ?? [])]
      .sort((a, b) => {
        const ra = systemRankMap[a.systemId] ?? 999;
        const rb = systemRankMap[b.systemId] ?? 999;
        if (ra !== rb) return ra - rb;
        return a.x - b.x;
      })
      .map((h) => h.id);
  }, [session, systemRankMap]);

  const orderedLyricRowIds = useMemo(() => {
    if (!session) return [];
    const sortedSys = [...session.systems].sort((a, b) => a.leftTopY - b.leftTopY);
    const currentBands = session.lyricSearchBands ?? {};
    const currentLyrics = session.lyrics ?? [];
    const ids: string[] = [];
    for (const sys of sortedSys) {
      const explicit = [...(currentBands[sys.id]?.rows ?? [])];
      const byId = new Map(explicit.map((r) => [r.id, r]));
      const sysLyrics = currentLyrics.filter((ly) => ly.systemId === sys.id);
      const avgGap = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2).lineGap;
      for (const ly of sysLyrics) {
        const matched =
          (ly.rowId && byId.get(ly.rowId)) ??
          Array.from(byId.values()).find((r) => r.verses.includes(ly.verse));
        if (!matched) {
          const synId = ly.rowId || `row-${sys.id}-v${ly.verse}`;
          const yTop = Math.max(
            Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 2),
            ly.y
          );
          byId.set(synId, {
            id: synId,
            systemId: sys.id,
            yTop,
            yBottom: yTop + Math.max(17, Math.round(avgGap * 1.48)),
            verses: ly.verses && ly.verses.length > 0 ? ly.verses : [ly.verse],
            repeats: ly.repeats,
            label: ly.rowLabel,
          });
        }
      }
      const rows = Array.from(byId.values()).sort(
        (a, b) => a.yTop - b.yTop || (a.verses[0] ?? 1) - (b.verses[0] ?? 1)
      );
      for (const r of rows) ids.push(r.id);
    }
    return ids;
  }, [session]);

  const handleSelectLyricRow = (rowId: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(
      orderedLyricRowIds,
      selectedLyricRowIds,
      anchorLyricRowId,
      rowId,
      opts
    );
    setSelectedLyricRowIds(res.ids);
    setAnchorLyricRowId(res.anchor);
  };

  const handleSelectSystem = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedSystemIds, selectedSystemIds, anchorSystemId, id, opts);
    setSelectedSystemIds(res.ids);
    setAnchorSystemId(res.anchor);
  };

  const handleSelectBarline = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedBarlineIds, selectedBarlineIds, anchorBarlineId, id, opts);
    setSelectedBarlineIds(res.ids);
    setAnchorBarlineId(res.anchor);
  };

  const switchControlMode = (nextMode: ControlInputMode) => {
    setControlInputMode(nextMode);
    if (nextMode !== 'harmony') {
      setEditingHarmonyId(null);
    }
    if ((nextMode === 'clef' || nextMode === 'time') && toolMode === 'add') {
      setToolMode('select');
    }
  };

  const clearOtherControlSelections = (
    keep: 'notehead' | 'beam' | 'rest' | 'arc' | 'clef' | 'keybox' | 'timesig' | 'harmony'
  ) => {
    if (keep !== 'notehead' && keep !== 'rest') {
      setSelectedNoteheadIds([]);
      setAnchorNoteheadId(null);
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
      setSelectedRestIds([]);
      setAnchorRestId(null);
    } else if (keep === 'notehead') {
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
      setSelectedRestIds([]);
      setAnchorRestId(null);
    } else if (keep === 'rest') {
      setSelectedNoteheadIds([]);
      setAnchorNoteheadId(null);
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
    }
    if (keep !== 'arc') {
      setSelectedArcIds([]);
      setAnchorArcId(null);
    }
    if (keep !== 'clef') {
      setSelectedClefSystemIds([]);
      setAnchorClefSystemId(null);
    }
    if (keep !== 'keybox') {
      setSelectedKeyBoxSystemIds([]);
      setAnchorKeyBoxSystemId(null);
    }
    if (keep !== 'timesig') {
      setSelectedTimeSignatureSystemIds([]);
      setAnchorTimeSignatureSystemId(null);
    }
    if (keep !== 'harmony') {
      setSelectedHarmonyId(null);
      setEditingHarmonyId(null);
    }
  };

  const handleSelectNotehead = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedNoteheadIds, selectedNoteheadIds, anchorNoteheadId, id, opts);
    setSelectedNoteheadIds(res.ids);
    setAnchorNoteheadId(res.anchor);
    if (id !== null) {
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
      if (omrStep === 12 && !isLyricsStep && controlInputMode !== 'accidental') {
        switchControlMode('note');
      }
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('notehead');
      }
    }
  };

  const handleSelectBeam = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedBeamIds, selectedBeamIds, anchorBeamId, id, opts);
    setSelectedBeamIds(res.ids);
    setAnchorBeamId(res.anchor);
    if (id !== null) {
      setSelectedNoteheadIds([]);
      setAnchorNoteheadId(null);
    }
  };

  const handleSelectRest = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedRestIds, selectedRestIds, anchorRestId, id, opts);
    setSelectedRestIds(res.ids);
    setAnchorRestId(res.anchor);
    if (id !== null) {
      if (omrStep === 12 && !isLyricsStep) {
        switchControlMode('rest');
      }
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('rest');
      }
    }
  };

  const handleSelectArc = (id: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(orderedArcIds, selectedArcIds, anchorArcId, id, opts);
    setSelectedArcIds(res.ids);
    setAnchorArcId(res.anchor);
    if (id !== null && omrStep === 12 && !isLyricsStep) {
      switchControlMode('arc');
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('arc');
      }
    }
  };

  const handleSelectClef = (systemId: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(
      orderedSystemIds,
      selectedClefSystemIds,
      anchorClefSystemId,
      systemId,
      opts
    );
    setSelectedClefSystemIds(res.ids);
    setAnchorClefSystemId(res.anchor);
    if (systemId !== null) {
      if (omrStep === 12 && !isLyricsStep) {
        switchControlMode('clef');
      }
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('clef');
      }
    }
  };

  const handleSelectKeyBox = (systemId: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(
      orderedSystemIds,
      selectedKeyBoxSystemIds,
      anchorKeyBoxSystemId,
      systemId,
      opts
    );
    setSelectedKeyBoxSystemIds(res.ids);
    setAnchorKeyBoxSystemId(res.anchor);
    if (systemId !== null) {
      if (omrStep === 12 && !isLyricsStep) {
        switchControlMode('key');
      }
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('keybox');
      }
    }
  };

  const handleSelectTimeSignature = (systemId: string | null, opts?: SelectionModifierOpts) => {
    const res = computeMultiSelection(
      orderedSystemIds,
      selectedTimeSignatureSystemIds,
      anchorTimeSignatureSystemId,
      systemId,
      opts
    );
    setSelectedTimeSignatureSystemIds(res.ids);
    setAnchorTimeSignatureSystemId(res.anchor);
    if (systemId !== null) {
      if (omrStep === 12 && !isLyricsStep) {
        switchControlMode('time');
      }
      if (!opts?.shiftKey && !opts?.ctrlKey) {
        clearOtherControlSelections('timesig');
      }
    }
  };

  const handleSelectHarmony = (id: string | null) => {
    if (id !== null) {
      if (omrStep === 12 && !isLyricsStep) {
        switchControlMode('harmony');
      }
      clearOtherControlSelections('harmony');
    }
    setSelectedHarmonyId(id);
    if (id) {
      const found = (session?.harmonies ?? []).find((h) => h.id === id);
      if (found) setHarmonyEditText(found.rawText);
    } else {
      setHarmonyEditText('');
    }
  };

  const handleSelectMarquee = (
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
  ) => {
    const mergeIds = (prev: string[], incoming: string[]) =>
      opts.additive ? Array.from(new Set([...prev, ...incoming])) : incoming;

    if (selection.systems !== undefined) {
      const next = mergeIds(selectedSystemIds, selection.systems);
      setSelectedSystemIds(next);
      setAnchorSystemId(next[next.length - 1] ?? null);
    }
    if (selection.barlines !== undefined) {
      const next = mergeIds(selectedBarlineIds, selection.barlines);
      setSelectedBarlineIds(next);
      setAnchorBarlineId(next[next.length - 1] ?? null);
    }
    if (selection.noteheads !== undefined) {
      const next = mergeIds(selectedNoteheadIds, selection.noteheads);
      setSelectedNoteheadIds(next);
      setAnchorNoteheadId(next[next.length - 1] ?? null);
    }
    if (selection.beams !== undefined) {
      const next = mergeIds(selectedBeamIds, selection.beams);
      setSelectedBeamIds(next);
      setAnchorBeamId(next[next.length - 1] ?? null);
      if (next.length > 0 && !opts.additive) {
        setSelectedNoteheadIds([]);
        setAnchorNoteheadId(null);
      }
    }
    if (selection.rests !== undefined) {
      const next = mergeIds(selectedRestIds, selection.rests);
      setSelectedRestIds(next);
      setAnchorRestId(next[next.length - 1] ?? null);
    }
    if (selection.arcs !== undefined) {
      const next = mergeIds(selectedArcIds, selection.arcs);
      setSelectedArcIds(next);
      setAnchorArcId(next[next.length - 1] ?? null);
    }
    if (selection.clefs !== undefined) {
      const next = mergeIds(selectedClefSystemIds, selection.clefs);
      setSelectedClefSystemIds(next);
      setAnchorClefSystemId(next[next.length - 1] ?? null);
    }
    if (selection.keyBoxes !== undefined) {
      const next = mergeIds(selectedKeyBoxSystemIds, selection.keyBoxes);
      setSelectedKeyBoxSystemIds(next);
      setAnchorKeyBoxSystemId(next[next.length - 1] ?? null);
    }
    if (selection.timeSignatures !== undefined) {
      const next = mergeIds(selectedTimeSignatureSystemIds, selection.timeSignatures);
      setSelectedTimeSignatureSystemIds(next);
      setAnchorTimeSignatureSystemId(next[next.length - 1] ?? null);
    }
    if (selection.lyricBands !== undefined) {
      const next = mergeIds(selectedLyricBandIds, selection.lyricBands);
      setSelectedLyricBandIds(next);
      setAnchorLyricBandId(next[next.length - 1] ?? null);
    }

    if (omrStep === 12 && !isLyricsStep && !opts.additive) {
      if ((selection.arcs?.length ?? 0) > 0) {
        clearOtherControlSelections('arc');
        switchControlMode('arc');
      } else if ((selection.clefs?.length ?? 0) > 0) {
        clearOtherControlSelections('clef');
        switchControlMode('clef');
      } else if ((selection.keyBoxes?.length ?? 0) > 0) {
        clearOtherControlSelections('keybox');
        switchControlMode('key');
      } else if ((selection.timeSignatures?.length ?? 0) > 0) {
        clearOtherControlSelections('timesig');
        switchControlMode('time');
      } else if ((selection.rests?.length ?? 0) > 0 && (selection.noteheads?.length ?? 0) === 0) {
        clearOtherControlSelections('rest');
        switchControlMode('rest');
      } else if ((selection.noteheads?.length ?? 0) > 0) {
        clearOtherControlSelections('notehead');
        if (controlInputMode !== 'accidental') {
          switchControlMode('note');
        }
      }
    }
  };

  const selectedSystems = useMemo(
    () => session?.systems.filter((s) => selectedSystemIds.includes(s.id)) ?? [],
    [session, selectedSystemIds]
  );
  const selectedBarlines = useMemo(
    () => session?.barlines.filter((b) => selectedBarlineIds.includes(b.id)) ?? [],
    [session, selectedBarlineIds]
  );
  const selectedNoteheads = useMemo(
    () => session?.noteheads.filter((n) => selectedNoteheadIds.includes(n.id)) ?? [],
    [session, selectedNoteheadIds]
  );
  const selectedBeams = useMemo(
    () => (session?.beams ?? []).filter((bm) => selectedBeamIds.includes(bm.id)),
    [session, selectedBeamIds]
  );
  const selectedRests = useMemo(
    () => (session?.rests ?? []).filter((r) => selectedRestIds.includes(r.id)),
    [session, selectedRestIds]
  );
  const selectedArcs = useMemo(
    () => (session?.arcs ?? []).filter((a) => selectedArcIds.includes(a.id)),
    [session, selectedArcIds]
  );
  const selectedSystem = selectedSystems.length === 1 ? selectedSystems[0] : null;
  const selectedBarline = selectedBarlines.length === 1 ? selectedBarlines[0] : null;
  const selectedNotehead = selectedNoteheads.length === 1 ? selectedNoteheads[0] : null;
  const selectedBeam = selectedBeams.length === 1 ? selectedBeams[0] : null;
  const selectedRest = selectedRests.length === 1 ? selectedRests[0] : null;
  const selectedArc = selectedArcs.length === 1 ? selectedArcs[0] : null;

  const selectedNoteBeams = useMemo(() => {
    if (!session || selectedNoteheadIds.length === 0) return [];
    const sel = new Set(selectedNoteheadIds);
    return (session.beams ?? []).filter((bm) => bm.noteIds.some((id) => sel.has(id)));
  }, [session, selectedNoteheadIds]);

  const beamedUpNoteSet = useMemo(() => {
    const s = new Set<string>();
    for (const bm of session?.beams ?? []) {
      if (bm.stemSide === 'up') bm.noteIds.forEach((id) => s.add(id));
    }
    return s;
  }, [session]);

  const beamedDownNoteSet = useMemo(() => {
    const s = new Set<string>();
    for (const bm of session?.beams ?? []) {
      if (bm.stemSide === 'down') bm.noteIds.forEach((id) => s.add(id));
    }
    return s;
  }, [session]);

  const selectedAllBeamedUp =
    selectedNoteheads.length > 0 && selectedNoteheads.every((n) => beamedUpNoteSet.has(n.id));
  const selectedAllBeamedDown =
    selectedNoteheads.length > 0 && selectedNoteheads.every((n) => beamedDownNoteSet.has(n.id));
  const selectedAllBeamedPrimary =
    selectedNoteheads.length > 0 &&
    selectedNoteheads.every((n) =>
      n.stemDirection === 'both'
        ? beamedUpNoteSet.has(n.id)
        : beamedUpNoteSet.has(n.id) || beamedDownNoteSet.has(n.id)
    );

  const syncSavedSessionAfterUpstreamEdit = (
    cur: GuidedOmrSessionState
  ): GuidedOmrSessionState => {
    const sysIds = new Set(cur.systems.map((s) => s.id));
    const validBarlines = cur.barlines.filter((b) => sysIds.has(b.systemId));
    const validRawNoteheads = cur.noteheads.filter((n) => sysIds.has(n.systemId));
    const validRests = (cur.rests ?? []).filter((r) => sysIds.has(r.systemId));
    const existingClefsBySys = new Map(cur.clefs.map((c) => [c.systemId, c]));
    const nextClefs =
      cur.clefs.length > 0
        ? cur.systems.map((s) => {
            const existing = existingClefsBySys.get(s.id);
            if (existing) return existing;
            return {
              systemId: s.id,
              clef: cur.clefs[0]?.clef ?? ('treble' as ClefType),
              x: Math.round(s.leftX + 18),
              yTop: s.leftTopY,
              yBottom: s.leftBottomY,
            };
          })
        : cur.clefs;
    const nextNoteheads = recomputeGuidedNoteheads(
      validRawNoteheads,
      cur.systems,
      nextClefs,
      cur.keyFifths,
      cur.keyBoxes
    );
    const noteIdSet = new Set(nextNoteheads.map((n) => n.id));
    const nextBeams = (cur.beams ?? [])
      .filter((bm) => sysIds.has(bm.systemId))
      .map((bm) => ({ ...bm, noteIds: bm.noteIds.filter((id) => noteIdSet.has(id)) }))
      .filter((bm) => bm.noteIds.length >= 2);
    const nextArcs = (cur.arcs ?? []).filter(
      (arc) =>
        sysIds.has(arc.systemId) &&
        noteIdSet.has(arc.startNoteId) &&
        noteIdSet.has(arc.endNoteId)
    );
    const nextTimeSignatures = cur.timeSignatures
      ? cur.timeSignatures.filter((ts) => !ts.systemId || sysIds.has(ts.systemId))
      : undefined;
    return {
      ...cur,
      barlines: validBarlines,
      rests: validRests,
      beams: nextBeams,
      arcs: nextArcs,
      clefs: nextClefs,
      noteheads: nextNoteheads,
      timeSignatures: nextTimeSignatures,
    };
  };

  const runServerStepDetection = async (
    targetOmrStep: GuidedStepId,
    overrideSession?: GuidedOmrSessionState
  ): Promise<GuidedOmrSessionState | null> => {
    const baseSession = overrideSession ?? session;
    if (!baseSession) return null;
    setIsStepLoading(true);
    setStepError(null);
    try {
      const patch = await runGuidedStep({
        sessionId: baseSession.sessionId,
        fileBase64: sourceBase64,
        mimeType: sourceMimeType,
        filename: baseSession.filename,
        targetStep: targetOmrStep,
        systems: baseSession.systems,
        barlines: baseSession.barlines,
        noteheads: baseSession.noteheads,
        ledgerLines: baseSession.ledgerLines,
        beamSpans: baseSession.beamSpans,
        beams: baseSession.beams ?? [],
        rests: baseSession.rests ?? [],
        arcs: baseSession.arcs ?? [],
        clefs: baseSession.clefs,
        keyFifths: baseSession.keyFifths,
        keyBoxes: baseSession.keyBoxes,
        timeSignature: baseSession.timeSignature,
        timeSignatures: baseSession.timeSignatures,
      });

      const mergedSession: GuidedOmrSessionState = {
        ...baseSession,
        sessionId: patch.sessionId ?? baseSession.sessionId,
        barlines: patch.barlines ?? baseSession.barlines,
        noteheads: patch.noteheads ?? baseSession.noteheads,
        ledgerLines: patch.ledgerLines !== undefined ? patch.ledgerLines : baseSession.ledgerLines,
        beamSpans: patch.beamSpans !== undefined ? patch.beamSpans : baseSession.beamSpans,
        beams: patch.beams ?? baseSession.beams ?? [],
        rests: patch.rests ?? baseSession.rests ?? [],
        arcs: patch.arcs ?? baseSession.arcs ?? [],
        clefs: patch.clefs ?? baseSession.clefs,
        keyFifths: patch.keyFifths ?? baseSession.keyFifths,
        keyBoxes: patch.keyBoxes ?? baseSession.keyBoxes,
        timeSignature: patch.timeSignature ?? baseSession.timeSignature,
        timeSignatures: patch.timeSignatures ?? baseSession.timeSignatures,
      };

      setSession(mergedSession);

      if (targetOmrStep === 2 && patch.barlines?.length) {
        setSelectedBarlineIds([patch.barlines[0].id]);
        setAnchorBarlineId(patch.barlines[0].id);
      }
      if (
        (targetOmrStep === 6 || targetOmrStep === 7 || targetOmrStep === 8 || targetOmrStep === 11) &&
        (patch.noteheads?.length || baseSession.noteheads.length)
      ) {
        const list = patch.noteheads ?? baseSession.noteheads;
        if (list.length > 0 && !selectedNoteheadIds.some((id) => list.some((n: GuidedNotehead) => n.id === id))) {
          setSelectedNoteheadIds([list[0].id]);
          setAnchorNoteheadId(list[0].id);
        }
      }
      if (targetOmrStep === 9 && patch.rests?.length) {
        setSelectedRestIds([patch.rests[0].id]);
        setAnchorRestId(patch.rests[0].id);
      }
      if (targetOmrStep === 10 && patch.arcs?.length) {
        setSelectedArcIds([patch.arcs[0].id]);
        setAnchorArcId(patch.arcs[0].id);
      }
      return mergedSession;
    } finally {
      setIsStepLoading(false);
    }
  };

  const buildCurrentPageRecord = (overrides?: Partial<PdfPageRecord>): PdfPageRecord => {
    const existing = pageRecordsRef.current[activePdfPageKey];
    return {
      pdfPageNumber: activePdfPageKey,
      session: sessionRef.current,
      sourceBase64,
      sourceMimeType,
      sourceFilename,
      initializedSourceKey,
      activeStep,
      maxReachedStep,
      lockedSteps: Array.from(lockedSteps),
      savedWorkflowSteps: Array.from(savedWorkflowSteps),
      historyByStep,
      pageScore: existing?.pageScore ?? null,
      ...overrides,
    };
  };

  const computeAndCommitCombinedScore = (records: Record<number, PdfPageRecord>) => {
    const scoreEntries = Object.keys(records)
      .map(Number)
      .sort((a, b) => a - b)
      .map((pageNum) => ({
        pdfPage: pageNum,
        score: records[pageNum]?.pageScore,
      }))
      .filter((entry): entry is { pdfPage: number; score: OmrScoreResult } => Boolean(entry.score));

    if (scoreEntries.length === 0) return null;
    const merged = mergeOmrScores(scoreEntries, isMultiPagePdf ? pdfFile?.name : undefined);
    setCombinedScore(merged);
    onScoreConfirmed(merged);
    return merged;
  };

  const handleScoreEditedInStep13 = (nextScore: OmrScoreResult) => {
    setCombinedScore(nextScore);
    onScoreConfirmed(nextScore);
    setPageRecords((prev) => {
      const keys = Object.keys(prev)
        .map(Number)
        .sort((a, b) => a - b);
      if (keys.length === 0) return prev;
      const completedKeys = keys.filter((k) => Boolean(prev[k]?.pageScore));
      const firstKey = completedKeys[0] ?? activePdfPageKey;
      const existing = prev[firstKey];
      if (!existing) return prev;
      const updatedFirstScore: OmrScoreResult =
        completedKeys.length <= 1
          ? nextScore
          : existing.pageScore
            ? {
                ...existing.pageScore,
                title: nextScore.title,
                subtitle: nextScore.subtitle,
                composer: nextScore.composer,
                lyricist: nextScore.lyricist,
                arranger: nextScore.arranger,
                copyright: nextScore.copyright,
              }
            : nextScore;
      const next = { ...prev, [firstKey]: { ...existing, pageScore: updatedFirstScore } };
      pageRecordsRef.current = next;
      return next;
    });
  };

  const clearSelectionStates = () => {
    setSelectedSystemIds([]);
    setAnchorSystemId(null);
    setSelectedBarlineIds([]);
    setAnchorBarlineId(null);
    setSelectedNoteheadIds([]);
    setAnchorNoteheadId(null);
    setSelectedBeamIds([]);
    setAnchorBeamId(null);
    setSelectedRestIds([]);
    setAnchorRestId(null);
    setSelectedArcIds([]);
    setAnchorArcId(null);
    setSelectedClefSystemIds([]);
    setAnchorClefSystemId(null);
    setSelectedKeyBoxSystemIds([]);
    setAnchorKeyBoxSystemId(null);
    setSelectedTimeSignatureSystemIds([]);
    setAnchorTimeSignatureSystemId(null);
    setSelectedHarmonyId(null);
    setEditingHarmonyId(null);
    setSelectedLyricId(null);
    setSelectedLyricRowIds([]);
    setAnchorLyricRowId(null);
    setSelectedLyricBandIds([]);
    setAnchorLyricBandId(null);
    setEditingLyricCell(null);
    setPendingBeamStartNoteId(null);
    setPendingArcStartNoteId(null);
    setVoiceFilter('all');
    setFocusTarget(null);
  };

  const switchToSavedPdfPage = (targetPdfPageNum: number) => {
    const nextRecords: Record<number, PdfPageRecord> = isAppendingPageRef.current
      ? { ...pageRecordsRef.current }
      : {
          ...pageRecordsRef.current,
          [activePdfPageKey]: buildCurrentPageRecord(),
        };
    const target = nextRecords[targetPdfPageNum];
    if (!target) return;

    setIsAppendingPage(false);
    isAppendingPageRef.current = false;
    setPendingAppendPageKey(null);
    pendingAppendPageKeyRef.current = null;

    setPageRecords(nextRecords);
    pageRecordsRef.current = nextRecords;
    setActivePdfPageKey(targetPdfPageNum);
    setSession(target.session);
    setInitializedSourceKey(target.initializedSourceKey);
    setLockedSteps(new Set(target.lockedSteps));
    setSavedWorkflowSteps(new Set(target.savedWorkflowSteps));
    setMaxReachedStep(target.maxReachedStep);
    setHistoryByStep(target.historyByStep);
    setStepError(null);
    setNextPageError(null);
    setToolMode('select');
    clearSelectionStates();
    if (target.session?.systems?.[0]?.id) {
      const firstSys = target.session.systems[0].id;
      setSelectedSystemIds([firstSys]);
      setAnchorSystemId(firstSys);
    }

    onSyncActivePageSource?.({
      pdfPage: targetPdfPageNum,
      sourceBase64: target.sourceBase64,
      sourceMimeType: target.sourceMimeType,
      sourceFilename: target.sourceFilename,
    });

    const targetStep =
      target.activeStep === 15 && !combinedScore ? (14 as WorkflowStepId) : target.activeStep;
    setActiveStep(targetStep);
  };

  const handleUploadNextPage = () => {
    const outgoingSnapshot = buildCurrentPageRecord({
      pageScore: pageRecordsRef.current[activePdfPageKey]?.pageScore ?? combinedScore,
    });
    const nextRecords: Record<number, PdfPageRecord> = {
      ...pageRecordsRef.current,
      [activePdfPageKey]: outgoingSnapshot,
    };
    setPageRecords(nextRecords);
    pageRecordsRef.current = nextRecords;

    const existingKeys = Object.keys(nextRecords).map(Number);
    const nextPageKey = Math.max(0, ...existingKeys, pdfPageCount) + 1;

    // Set ref synchronously before clearing source so the pdfFile effect preserves pageRecords
    isAppendingPageRef.current = true;
    setIsAppendingPage(true);
    pendingAppendPageKeyRef.current = nextPageKey;
    setPendingAppendPageKey(nextPageKey);
    setActivePdfPageKey(nextPageKey);
    setNextPageError(null);
    setStepError(null);

    onClearSource?.();
    setActiveStep(1);
  };

  const handleCancelAppendPage = () => {
    const keys = Object.keys(pageRecordsRef.current)
      .map(Number)
      .sort((a, b) => a - b);
    const completedKeys = keys.filter((k) => Boolean(pageRecordsRef.current[k]?.pageScore));
    const restoreKey = completedKeys[completedKeys.length - 1] ?? keys[keys.length - 1];
    if (restoreKey !== undefined && pageRecordsRef.current[restoreKey]) {
      switchToSavedPdfPage(restoreKey);
      if (combinedScore) {
        setActiveStep(15);
      }
    } else {
      isAppendingPageRef.current = false;
      setIsAppendingPage(false);
      pendingAppendPageKeyRef.current = null;
      setPendingAppendPageKey(null);
    }
  };

  const commitPageJumpInput = () => {
    if (processedPageNumbers.length === 0) return;
    const parsed = parseInt(pageJumpInput, 10);
    if (Number.isNaN(parsed)) {
      setPageJumpInput(String(Math.max(1, currentProcessPageIndex + 1)));
      return;
    }
    const clampedIdx = Math.max(1, Math.min(processedPageNumbers.length, parsed));
    setPageJumpInput(String(clampedIdx));
    const targetPdfPage = processedPageNumbers[clampedIdx - 1];
    if (targetPdfPage !== undefined && (targetPdfPage !== activePdfPageKey || isAppendingPageRef.current)) {
      switchToSavedPdfPage(targetPdfPage);
    }
  };

  const handleConfirmNextPdfPage = async (targetPdfPageNum: number) => {
    if (!isMultiPagePdf || isNextPageLoading) return;
    setNextPageError(null);

    // Existing processed page: save outgoing page and switch to it
    if (pageRecordsRef.current[targetPdfPageNum]?.session) {
      switchToSavedPdfPage(targetPdfPageNum);
      return;
    }

    if (!onRasterizePdfPage) {
      setNextPageError(
        uiLanguage === 'en'
          ? 'PDF page rasterization is not available.'
          : 'PDF-Seitenrasterung ist nicht verfügbar.'
      );
      return;
    }

    setIsNextPageLoading(true);
    try {
      const outgoingSnapshot = buildCurrentPageRecord();
      const raster = await onRasterizePdfPage(targetPdfPageNum);
      const nextSession = await onInitializeSession({
        fileBase64: raster.dataUrl,
        mimeType: 'image/png',
        filename: raster.filename,
      });
      const normalizedSession: GuidedOmrSessionState = {
        ...nextSession,
        systems: normalizeAccoladeSystems(nextSession.systems),
        beams: nextSession.beams ?? [],
        rests: nextSession.rests ?? [],
        arcs: nextSession.arcs ?? [],
      };
      const nextSourceKey = `${raster.filename}::${raster.dataUrl.length}::${raster.dataUrl.slice(0, 64)}`;
      const newPageRecord: PdfPageRecord = {
        pdfPageNumber: targetPdfPageNum,
        session: normalizedSession,
        sourceBase64: raster.dataUrl,
        sourceMimeType: 'image/png',
        sourceFilename: raster.filename,
        initializedSourceKey: nextSourceKey,
        activeStep: 2,
        maxReachedStep: 2,
        lockedSteps: [1],
        savedWorkflowSteps: [1, 2],
        historyByStep: {},
        pageScore: null,
      };

      const nextRecords: Record<number, PdfPageRecord> = {
        ...pageRecordsRef.current,
        [activePdfPageKey]: outgoingSnapshot,
        [targetPdfPageNum]: newPageRecord,
      };
      setPageRecords(nextRecords);
      pageRecordsRef.current = nextRecords;

      setActivePdfPageKey(targetPdfPageNum);
      setSession(normalizedSession);
      setInitializedSourceKey(nextSourceKey);
      clearSelectionStates();
      const firstSys = normalizedSession.systems[0]?.id ?? null;
      if (firstSys) {
        setSelectedSystemIds([firstSys]);
        setAnchorSystemId(firstSys);
      }
      setHistoryByStep({});
      setToolMode('select');
      setStepError(null);
      setLockedSteps(new Set([1]));
      setSavedWorkflowSteps(new Set([1, 2]));
      setMaxReachedStep(2);
      setActiveStep(2);
    } catch (err) {
      setNextPageError(
        err instanceof Error
          ? err.message
          : uiLanguage === 'en'
            ? `Failed to start PDF page ${targetPdfPageNum}.`
            : `Fehler beim Starten von PDF-Seite ${targetPdfPageNum}.`
      );
    } finally {
      setIsNextPageLoading(false);
    }
  };

  const handleGoToPreviousStep = () => {
    if (activeStep <= 1 || isStepLoading) return;
    const prevStep = (activeStep - 1) as WorkflowStepId;
    setToolMode((prev) => (prev === 'pan' ? 'pan' : 'select'));
    setStepError(null);
    setActiveStep(prevStep);
  };

  const handleConfirmAndAdvance = async () => {
    if (activeStep === 1) {
      if (!sourceBase64 || isSourceLoading) return;

      // Preserve saved session & all later steps if the user re-confirms the exact same source file
      const isSameSource =
        !isAppendingPageRef.current &&
        session !== null &&
        initializedSourceKey !== null &&
        initializedSourceKey === currentSourceKey &&
        savedWorkflowSteps.has(2);

      if (isSameSource) {
        setStepError(null);
        setToolMode('select');
        setLockedSteps((prev) => {
          const next = new Set(prev);
          next.add(1);
          return next;
        });
        setActiveStep(2);
        return;
      }

      setIsStepLoading(true);
      setStepError(null);
      setToolMode('select');
      const wasAppending = isAppendingPageRef.current;
      const targetPageKey =
        wasAppending && pendingAppendPageKeyRef.current !== null
          ? pendingAppendPageKeyRef.current
          : pdfPage;

      if (!wasAppending) {
        onClearScore();
      }

      try {
        const nextSession = await onInitializeSession();
        const normalizedSession: GuidedOmrSessionState = {
          ...nextSession,
          systems: normalizeAccoladeSystems(nextSession.systems),
          beams: nextSession.beams ?? [],
          rests: nextSession.rests ?? [],
          arcs: nextSession.arcs ?? [],
        };
        setSession(normalizedSession);
        setInitializedSourceKey(currentSourceKey);
        const firstSys = normalizedSession.systems[0]?.id ?? null;
        clearSelectionStates();
        setSelectedSystemIds(firstSys ? [firstSys] : []);
        setAnchorSystemId(firstSys);
        setHistoryByStep({});

        setLockedSteps(new Set([1]));
        setSavedWorkflowSteps(new Set([1, 2]));
        setMaxReachedStep(2);
        setActiveStep(2);

        const initialRecord: PdfPageRecord = {
          pdfPageNumber: targetPageKey,
          session: normalizedSession,
          sourceBase64,
          sourceMimeType,
          sourceFilename,
          initializedSourceKey: currentSourceKey,
          activeStep: 2,
          maxReachedStep: 2,
          lockedSteps: [1],
          savedWorkflowSteps: [1, 2],
          historyByStep: {},
          pageScore: null,
        };
        const nextRecords: Record<number, PdfPageRecord> = wasAppending
          ? { ...pageRecordsRef.current, [targetPageKey]: initialRecord }
          : { [targetPageKey]: initialRecord };
        setPageRecords(nextRecords);
        pageRecordsRef.current = nextRecords;
        setActivePdfPageKey(targetPageKey);

        if (wasAppending) {
          isAppendingPageRef.current = false;
          setIsAppendingPage(false);
          pendingAppendPageKeyRef.current = null;
          setPendingAppendPageKey(null);
        }
      } catch (err) {
        setStepError(
          err instanceof Error
            ? err.message
            : uiLanguage === 'en'
              ? 'Local preprocessing failed.'
              : 'Fehler bei der lokalen Vorverarbeitung.'
        );
      } finally {
        setIsStepLoading(false);
      }
      return;
    }

    if (!session || !omrStep) return;

    if (activeStep === 14) {
      const nextLocked = new Set(lockedSteps);
      nextLocked.add(14);
      const nextSaved = new Set(savedWorkflowSteps);
      nextSaved.add(14);
      nextSaved.add(15);

      const pageScore = buildFinalScoreFromGuided({
        filename: session.filename,
        systems: session.systems,
        barlines: session.barlines,
        noteheads: recomputeGuidedNoteheads(
          session.noteheads,
          session.systems,
          session.clefs,
          session.keyFifths,
          session.keyBoxes
        ),
        rests: session.rests ?? [],
        arcs: session.arcs ?? [],
        clefs: session.clefs,
        keyFifths: session.keyFifths,
        keyBoxes: session.keyBoxes,
        timeSignature: session.timeSignature,
        timeSignatures: session.timeSignatures,
        harmonies: session.harmonies ?? [],
        chordNotationMode: session.chordNotationMode ?? 'auto',
        lyrics: session.lyrics ?? [],
        lang: uiLanguage,
      });

      const updatedRecord = buildCurrentPageRecord({
        activeStep: 15,
        maxReachedStep: 15,
        lockedSteps: Array.from(nextLocked),
        savedWorkflowSteps: Array.from(nextSaved),
        pageScore,
      });
      const nextRecords: Record<number, PdfPageRecord> = {
        ...pageRecordsRef.current,
        [activePdfPageKey]: updatedRecord,
      };
      setPageRecords(nextRecords);
      pageRecordsRef.current = nextRecords;
      if (Object.keys(nextRecords).length > 1 || isMultiPagePdf) {
        computeAndCommitCombinedScore(nextRecords);
      } else {
        setCombinedScore(pageScore);
        onScoreConfirmed(pageScore);
      }

      setLockedSteps(nextLocked);
      setSavedWorkflowSteps(nextSaved);
      setMaxReachedStep(15);
      setActiveStep(15);
      return;
    }

    if (activeStep === 11 || activeStep === 12 || activeStep === 13) {
      const nextStep = (activeStep + 1) as WorkflowStepId;
      setStepError(null);
      setToolMode('select');
      setSession((prev) => (prev ? syncSavedSessionAfterUpstreamEdit(prev) : prev));
      setLockedSteps((prev) => {
        const next = new Set(prev);
        next.add(activeStep);
        return next;
      });
      setSavedWorkflowSteps((prev) => {
        const next = new Set(prev);
        next.add(activeStep);
        next.add(nextStep);
        return next;
      });
      setMaxReachedStep((prevMax) => (nextStep > prevMax ? nextStep : prevMax));
      setActiveStep(nextStep);
      return;
    }

    const nextWorkflowStep = (activeStep + 1) as WorkflowStepId;
    const nextOmrStep = (activeStep === 8 ? 9 : omrStep + 1) as GuidedStepId;
    setStepError(null);
    setToolMode('select');

    // If nextWorkflowStep was already saved/computed, preserve all saved inputs & results!
    if (savedWorkflowSteps.has(nextWorkflowStep)) {
      setSession((prev) => (prev ? syncSavedSessionAfterUpstreamEdit(prev) : prev));
      setLockedSteps((prev) => {
        const next = new Set(prev);
        next.add(activeStep);
        return next;
      });
      setMaxReachedStep((prevMax) => (nextWorkflowStep > prevMax ? nextWorkflowStep : prevMax));
      setActiveStep(nextWorkflowStep);
      return;
    }

    try {
      const patched = await runServerStepDetection(nextOmrStep);
      // Merged Step 8 ("Notenwert & Punktierungen"): immediately chain dot detection (internal omrStep 8)
      if (nextOmrStep === 7 && patched) {
        await runServerStepDetection(8, patched);
      }
      setLockedSteps((prev) => {
        const next = new Set(prev);
        next.add(activeStep);
        return next;
      });
      setSavedWorkflowSteps((prev) => {
        const next = new Set(prev);
        next.add(activeStep);
        next.add(nextWorkflowStep);
        return next;
      });
      setMaxReachedStep((prevMax) => (nextWorkflowStep > prevMax ? nextWorkflowStep : prevMax));
      setActiveStep(nextWorkflowStep);
    } catch (err) {
      setStepError(
        err instanceof Error
          ? err.message
          : uiLanguage === 'en'
            ? 'Error executing the next step.'
            : 'Fehler beim Ausführen des nächsten Schritts.'
      );
    }
  };

  const handleRedetectCurrentStep = async () => {
    if (!omrStep || omrStep < 2 || isCurrentLocked || isStepLoading) return;
    commitDiscreteMutation();
    try {
      const patched = await runServerStepDetection(omrStep);
      if (omrStep === 7 && patched) {
        await runServerStepDetection(8, patched);
      }
    } catch (err) {
      setStepError(
        err instanceof Error
          ? err.message
          : uiLanguage === 'en'
            ? 'Local re-detection failed.'
            : 'Fehler bei der erneuten lokalen Erkennung.'
      );
    }
  };

  const updateAutoDetectStepStatus = (stepId: WorkflowStepId, status: AutoDetectStepStatus, detail?: string) => {
    setAutoDetectState((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.stepId === stepId ? { ...s, status, detail } : s)),
    }));
  };

  const handleCancelAutoDetect = () => {
    if (!autoDetectRunningRef.current) return;
    autoDetectCancelRef.current = true;
    autoDetectAbortRef.current?.abort();
    setAutoDetectState((prev) => ({ ...prev, isCancelling: true }));
  };

  const handleCloseAutoDetectModal = () => {
    if (autoDetectRunningRef.current) return;
    setAutoDetectState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleOpenLastAutoDetectStep = (stepId: WorkflowStepId) => {
    if (autoDetectRunningRef.current) return;
    setAutoDetectState((prev) => ({ ...prev, isOpen: false }));
    setToolMode('select');
    setStepError(null);
    setActiveStep(stepId);
  };

  const fetchGuidedStepWithSignal = async (
    baseSession: GuidedOmrSessionState,
    targetOmrStep: GuidedStepId,
    signal: AbortSignal
  ): Promise<GuidedOmrSessionState> => {
    const patch = await runGuidedStep(
      {
        sessionId: baseSession.sessionId,
        fileBase64: sourceBase64,
        mimeType: sourceMimeType,
        filename: baseSession.filename,
        targetStep: targetOmrStep,
        systems: baseSession.systems,
        barlines: baseSession.barlines,
        noteheads: baseSession.noteheads,
        ledgerLines: baseSession.ledgerLines,
        beamSpans: baseSession.beamSpans,
        beams: baseSession.beams ?? [],
        rests: baseSession.rests ?? [],
        arcs: baseSession.arcs ?? [],
        clefs: baseSession.clefs,
        keyFifths: baseSession.keyFifths,
        keyBoxes: baseSession.keyBoxes,
        timeSignature: baseSession.timeSignature,
        timeSignatures: baseSession.timeSignatures,
      },
      { signal }
    );
    return {
      ...baseSession,
      sessionId: patch.sessionId ?? baseSession.sessionId,
      barlines: patch.barlines ?? baseSession.barlines,
      noteheads: patch.noteheads ?? baseSession.noteheads,
      ledgerLines: patch.ledgerLines !== undefined ? patch.ledgerLines : baseSession.ledgerLines,
      beamSpans: patch.beamSpans !== undefined ? patch.beamSpans : baseSession.beamSpans,
      beams: patch.beams ?? baseSession.beams ?? [],
      rests: patch.rests ?? baseSession.rests ?? [],
      arcs: patch.arcs ?? baseSession.arcs ?? [],
      clefs: patch.clefs ?? baseSession.clefs,
      keyFifths: patch.keyFifths ?? baseSession.keyFifths,
      keyBoxes: patch.keyBoxes ?? baseSession.keyBoxes,
      timeSignature: patch.timeSignature ?? baseSession.timeSignature,
      timeSignatures: patch.timeSignatures ?? baseSession.timeSignatures,
    };
  };

  const handleRunFullAutoDetect = async () => {
    if (!sourceBase64 || isSourceLoading || isStepLoading || autoDetectRunningRef.current) return;

    const isResume = activeStep >= 2 && session !== null;
    const startStep: WorkflowStepId = isResume
      ? (Math.min(15, activeStep + 1) as WorkflowStepId)
      : 1;
    const targetStep = autoDetectTargetStep;
    if (isResume && targetStep < startStep) return;

    autoDetectRunningRef.current = true;
    autoDetectCancelRef.current = false;
    const abortController = new AbortController();
    autoDetectAbortRef.current = abortController;

    const wasAppending = !isResume && isAppendingPageRef.current;
    const targetPageKey = isResume
      ? activePdfPageKey
      : wasAppending && pendingAppendPageKeyRef.current !== null
        ? pendingAppendPageKeyRef.current
        : pdfPage;

    setStepError(null);
    setToolMode('select');
    setIsStepLoading(true);
    setAutoDetectState({
      isOpen: true,
      isRunning: true,
      isCancelling: false,
      isComplete: false,
      errorMessage: null,
      warningMessage: null,
      lastCompletedStep: isResume ? activeStep : null,
      startStep,
      targetStep,
      steps: makeInitialAutoDetectSteps(startStep, targetStep),
    });

    if (!isResume && !wasAppending) {
      onClearScore();
    }

    let currentSession: GuidedOmrSessionState | null =
      isResume && session ? syncSavedSessionAfterUpstreamEdit(session) : null;
    let lastCompleted: WorkflowStepId = isResume ? activeStep : 1;
    let currentStepId: WorkflowStepId = startStep;
    const completedLocked = isResume ? new Set<WorkflowStepId>(lockedSteps) : new Set<WorkflowStepId>();
    const completedSaved = isResume ? new Set<WorkflowStepId>(savedWorkflowSteps) : new Set<WorkflowStepId>([1]);
    if (isResume) {
      completedLocked.add(activeStep);
      completedSaved.add(activeStep);
    }
    const warningParts: string[] = [];

    const commitPartialState = (
      finalStep: WorkflowStepId,
      markAllDone = false,
      pageScore: OmrScoreResult | null = null
    ) => {
      if (!currentSession) return;
      const lockedArr = Array.from(completedLocked);
      const savedArr = Array.from(completedSaved);
      const nextHistory = isResume ? historyByStep : {};
      const nextMaxReached = isResume
        ? (Math.max(maxReachedStep, finalStep) as WorkflowStepId)
        : finalStep;
      const record: PdfPageRecord = {
        pdfPageNumber: targetPageKey,
        session: currentSession,
        sourceBase64,
        sourceMimeType,
        sourceFilename,
        initializedSourceKey: currentSourceKey,
        activeStep: finalStep,
        maxReachedStep: nextMaxReached,
        lockedSteps: lockedArr,
        savedWorkflowSteps: savedArr,
        historyByStep: nextHistory,
        pageScore: pageScore ?? (isResume ? pageRecordsRef.current[targetPageKey]?.pageScore ?? null : null),
      };
      const nextRecords: Record<number, PdfPageRecord> =
        wasAppending || isResume
          ? { ...pageRecordsRef.current, [targetPageKey]: record }
          : { [targetPageKey]: record };
      setPageRecords(nextRecords);
      pageRecordsRef.current = nextRecords;
      setActivePdfPageKey(targetPageKey);
      if (pageScore) {
        if (Object.keys(nextRecords).length > 1 || isMultiPagePdf) {
          computeAndCommitCombinedScore(nextRecords);
        } else {
          setCombinedScore(pageScore);
          onScoreConfirmed(pageScore);
        }
      }
      if (wasAppending && markAllDone) {
        isAppendingPageRef.current = false;
        setIsAppendingPage(false);
        pendingAppendPageKeyRef.current = null;
        setPendingAppendPageKey(null);
      }
      setSession(currentSession);
      setInitializedSourceKey(currentSourceKey);
      setHistoryByStep(nextHistory);
      clearSelectionStates();
      if (!isResume) {
        const firstSys = currentSession.systems[0]?.id ?? null;
        setSelectedSystemIds(firstSys ? [firstSys] : []);
        setAnchorSystemId(firstSys);
      }
      setLockedSteps(new Set(completedLocked));
      setSavedWorkflowSteps(new Set(completedSaved));
      setMaxReachedStep(nextMaxReached);
    };

    const finishAtTarget = (
      finalStep: WorkflowStepId,
      pageScore: OmrScoreResult | null = null
    ) => {
      if (finalStep !== 15) {
        completedLocked.delete(finalStep);
      }
      completedSaved.add(finalStep);
      lastCompleted = finalStep;
      commitPartialState(finalStep, true, pageScore);
      setAutoDetectState((prev) => ({
        ...prev,
        isRunning: false,
        isCancelling: false,
        isComplete: true,
        warningMessage: warningParts.length > 0 ? warningParts.join(' · ') : null,
        lastCompletedStep: finalStep,
      }));
      setIsStepLoading(false);
      autoDetectRunningRef.current = false;

      window.setTimeout(() => {
        setAutoDetectState((prev) => ({ ...prev, isOpen: false }));
        setActiveStep(finalStep);
      }, 450);
    };

    const throwIfCancelled = () => {
      if (autoDetectCancelRef.current || abortController.signal.aborted) {
        throw new Error('__AUTO_DETECT_CANCELLED__');
      }
    };

    try {
      // Step 1: Initialize session & detect staff systems (fresh start only)
      if (startStep <= 1) {
        currentStepId = 1;
        updateAutoDetectStepStatus(1, 'running');
        const initSession = await onInitializeSession();
        currentSession = {
          ...initSession,
          systems: normalizeAccoladeSystems(initSession.systems),
          beams: initSession.beams ?? [],
          rests: initSession.rests ?? [],
          arcs: initSession.arcs ?? [],
        };
        completedSaved.add(1);
        lastCompleted = 1;
        updateAutoDetectStepStatus(1, 'done');
        setAutoDetectState((prev) => ({ ...prev, lastCompletedStep: 1 }));
        throwIfCancelled();

        if (targetStep === 1) {
          finishAtTarget(1);
          return;
        }

        completedLocked.add(1);
        completedSaved.add(2);
      }

      if (!currentSession) {
        throw new Error(
          uiLanguage === 'en' ? 'No active session found.' : 'Keine aktive Sitzung vorhanden.'
        );
      }

      // Step 2: Staff systems ready from init
      if (startStep <= 2 && targetStep >= 2) {
        currentStepId = 2;
        updateAutoDetectStepStatus(2, 'running');
        lastCompleted = 2;
        updateAutoDetectStepStatus(2, 'done');
        setAutoDetectState((prev) => ({ ...prev, lastCompletedStep: 2 }));
        throwIfCancelled();

        if (targetStep === 2) {
          finishAtTarget(2);
          return;
        }

        completedLocked.add(2);
      }

      // Steps 3..11: Run server OMR detection in exact manual order for startStep..targetStep
      const serverStepPlan: Array<{ uiStep: WorkflowStepId; omrSteps: GuidedStepId[] }> = [
        { uiStep: 3, omrSteps: [2] },       // Barlines
        { uiStep: 4, omrSteps: [3] },       // Clefs
        { uiStep: 5, omrSteps: [4] },       // Key signature
        { uiStep: 6, omrSteps: [5] },       // Time signature
        { uiStep: 7, omrSteps: [6] },       // Noteheads
        { uiStep: 8, omrSteps: [7, 8] },    // Note values + chained dots
        { uiStep: 9, omrSteps: [9] },       // Rests + rest dots
        { uiStep: 10, omrSteps: [10] },     // Ties & slurs
        { uiStep: 11, omrSteps: [11] },     // Local accidentals
      ];

      for (const stage of serverStepPlan) {
        if (stage.uiStep < startStep) continue;
        if (stage.uiStep > targetStep) break;
        throwIfCancelled();
        currentStepId = stage.uiStep;
        updateAutoDetectStepStatus(stage.uiStep, 'running');
        for (const omrTarget of stage.omrSteps) {
          currentSession = await fetchGuidedStepWithSignal(
            currentSession,
            omrTarget,
            abortController.signal
          );
          throwIfCancelled();
        }
        completedSaved.add(stage.uiStep);
        lastCompleted = stage.uiStep;
        updateAutoDetectStepStatus(stage.uiStep, 'done');
        setAutoDetectState((prev) => ({ ...prev, lastCompletedStep: stage.uiStep }));

        if (targetStep === stage.uiStep) {
          finishAtTarget(stage.uiStep);
          return;
        }
        completedLocked.add(stage.uiStep);
      }

      // Step 12: Optional chord symbols OCR (non-fatal if no chords or OCR unavailable)
      if (startStep <= 12 && targetStep >= 12) {
        throwIfCancelled();
        currentStepId = 12;
        updateAutoDetectStepStatus(12, 'running');
        try {
          const data = await detectHarmonies(
            {
              sessionId: currentSession.sessionId,
              fileBase64: sourceBase64 ?? undefined,
              mimeType: sourceMimeType ?? undefined,
              filename: currentSession.filename,
              systems: currentSession.systems,
              clefs: currentSession.clefs,
              keyBoxes: currentSession.keyBoxes,
              timeSignature: currentSession.timeSignature,
              timeSignatures: currentSession.timeSignatures,
              noteheads: currentSession.noteheads,
              rests: currentSession.rests ?? [],
              notationMode: currentSession.chordNotationMode ?? 'auto',
            },
            { signal: abortController.signal }
          );
          currentSession = {
            ...currentSession,
            harmonies: Array.isArray(data.harmonies) ? data.harmonies : [],
            harmonySearchBands: data.resolvedSearchBands ?? currentSession.harmonySearchBands,
          };
          updateAutoDetectStepStatus(12, 'done');
        } catch (err) {
          if (autoDetectCancelRef.current || abortController.signal.aborted) {
            throw new Error('__AUTO_DETECT_CANCELLED__');
          }
          const msg = err instanceof Error ? err.message : 'OCR error';
          warningParts.push(wt.autoDetectChordWarning(msg));
          updateAutoDetectStepStatus(12, 'warning', msg);
        }

        completedSaved.add(12);
        if (targetStep === 12) {
          finishAtTarget(12);
          return;
        }
        completedLocked.add(12);
      }

      if (targetStep === 13) {
        finishAtTarget(13);
        return;
      }

      completedLocked.add(13);
      completedSaved.add(13);

      // Step 14: Optional lyrics OCR (non-fatal if no lyrics or OCR unavailable)
      if (startStep <= 14 && targetStep >= 14) {
        throwIfCancelled();
        currentStepId = 14;
        updateAutoDetectStepStatus(14, 'running');
        try {
          const data = await detectLyrics(
            {
              sessionId: currentSession.sessionId,
              fileBase64: sourceBase64 ?? undefined,
              mimeType: sourceMimeType ?? undefined,
              filename: currentSession.filename,
              systems: currentSession.systems,
              clefs: currentSession.clefs,
              keyBoxes: currentSession.keyBoxes,
              timeSignature: currentSession.timeSignature,
              timeSignatures: currentSession.timeSignatures,
              barlines: currentSession.barlines,
              beams: currentSession.beams ?? [],
              arcs: currentSession.arcs ?? [],
              noteheads: currentSession.noteheads,
              rests: currentSession.rests ?? [],
              harmonies: currentSession.harmonies ?? [],
              chordSearchBands: currentSession.harmonySearchBands,
              searchBands: currentSession.lyricSearchBands,
              language: currentSession.lyricOcrLanguage ?? 'deu+eng',
            },
            { signal: abortController.signal }
          );
          const resolved = data.resolvedSearchBands;
          currentSession = {
            ...currentSession,
            systems: resolved
              ? syncAutoGrandStaffLyricsEnabled(currentSession.systems, resolved)
              : currentSession.systems,
            lyrics: Array.isArray(data.lyrics) ? data.lyrics : [],
            lyricSearchBands: resolved ?? currentSession.lyricSearchBands,
          };
          updateAutoDetectStepStatus(14, 'done');
        } catch (err) {
          if (autoDetectCancelRef.current || abortController.signal.aborted) {
            throw new Error('__AUTO_DETECT_CANCELLED__');
          }
          const msg = err instanceof Error ? err.message : 'OCR error';
          warningParts.push(wt.autoDetectLyricsWarning(msg));
          updateAutoDetectStepStatus(14, 'warning', msg);
        }

        completedSaved.add(14);
        if (targetStep === 14) {
          finishAtTarget(14);
          return;
        }

        completedLocked.add(14);
      }

      // Step 15: Build confirmed score
      throwIfCancelled();
      currentStepId = 15;
      updateAutoDetectStepStatus(15, 'running');
      const pageScore = buildFinalScoreFromGuided({
        filename: currentSession.filename,
        systems: currentSession.systems,
        barlines: currentSession.barlines,
        noteheads: recomputeGuidedNoteheads(
          currentSession.noteheads,
          currentSession.systems,
          currentSession.clefs,
          currentSession.keyFifths,
          currentSession.keyBoxes
        ),
        rests: currentSession.rests ?? [],
        arcs: currentSession.arcs ?? [],
        clefs: currentSession.clefs,
        keyFifths: currentSession.keyFifths,
        keyBoxes: currentSession.keyBoxes,
        timeSignature: currentSession.timeSignature,
        timeSignatures: currentSession.timeSignatures,
        harmonies: currentSession.harmonies ?? [],
        chordNotationMode: currentSession.chordNotationMode ?? 'auto',
        lyrics: currentSession.lyrics ?? [],
        lang: uiLanguage,
      });
      updateAutoDetectStepStatus(15, 'done');
      finishAtTarget(15, pageScore);
    } catch (err) {
      const isCancelled =
        autoDetectCancelRef.current ||
        abortController.signal.aborted ||
        (err instanceof Error && err.message === '__AUTO_DETECT_CANCELLED__');

      if (currentSession) {
        const resumeStep = (
          lastCompleted <= 1 ? 1 : Math.min(targetStep, lastCompleted)
        ) as WorkflowStepId;
        commitPartialState(resumeStep, false);
        if (wasAppending) {
          isAppendingPageRef.current = false;
          setIsAppendingPage(false);
          pendingAppendPageKeyRef.current = null;
          setPendingAppendPageKey(null);
        }
      }

      if (isCancelled) {
        updateAutoDetectStepStatus(currentStepId, 'pending');
        setAutoDetectState((prev) => ({
          ...prev,
          isRunning: false,
          isCancelling: false,
          errorMessage: wt.autoDetectCancelledMsg,
          lastCompletedStep: lastCompleted >= 2 ? lastCompleted : null,
        }));
      } else {
        const rawMsg = err instanceof Error ? err.message : 'Unknown error';
        updateAutoDetectStepStatus(currentStepId, 'error', rawMsg);
        setAutoDetectState((prev) => ({
          ...prev,
          isRunning: false,
          isCancelling: false,
          errorMessage: wt.autoDetectFailedAt(currentStepId, rawMsg),
          lastCompletedStep: lastCompleted >= 2 ? lastCompleted : null,
        }));
      }
      setIsStepLoading(false);
      autoDetectRunningRef.current = false;
    } finally {
      autoDetectAbortRef.current = null;
    }
  };

  const renderAutoDetectGroup = (compact: boolean) => {
    const startStep: WorkflowStepId =
      activeStep >= 2 ? (Math.min(15, activeStep + 1) as WorkflowStepId) : 1;
    const isTargetValid = activeStep === 1 || (session !== null && autoDetectTargetStep >= startStep);

    return (
      <div
        role="group"
        aria-label={wt.autoDetectButton}
        className="flex items-stretch w-full h-9 rounded-lg overflow-hidden"
      >
        <div className={`relative flex items-stretch ${compact ? 'flex-1 min-w-0' : 'shrink-0'}`}>
          <select
            value={autoDetectTargetStep}
            disabled={isStepLoading || autoDetectState.isRunning}
            onChange={(e) =>
              setAutoDetectTargetStep(Number(e.target.value) as WorkflowStepId)
            }
            aria-label={wt.autoDetectTargetLabel}
            title={wt.autoDetectTargetLabel}
            className="w-full h-full appearance-none pl-2.5 pr-6 py-0 bg-slate-700 hover:bg-slate-600 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-medium leading-normal focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-400 cursor-pointer disabled:cursor-not-allowed"
          >
            {STEPS_META.map((step) => {
              const isDoneOrCurrent = activeStep >= 2 && step.id <= activeStep;
              return (
                <option
                  key={step.id}
                  value={step.id}
                  disabled={isDoneOrCurrent}
                  className={
                    isDoneOrCurrent ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-900'
                  }
                >
                  {isDoneOrCurrent ? `✓ ${step.id}. ${step.short}` : `${step.id}. ${step.short}`}
                </option>
              );
            })}
          </select>
          <ChevronDown
            className={`w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${
              isStepLoading || autoDetectState.isRunning ? 'text-slate-500' : 'text-slate-200'
            }`}
            aria-hidden="true"
          />
        </div>
        <button
          type="button"
          disabled={
            !sourceBase64 ||
            isSourceLoading ||
            isStepLoading ||
            autoDetectState.isRunning ||
            !isTargetValid
          }
          onClick={handleRunFullAutoDetect}
          title={wt.autoDetectButtonTitle(autoDetectTargetStep, startStep)}
          className={`h-full min-w-0 px-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
            compact ? 'shrink-0' : 'flex-1'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {compact ? wt.autoDetectButtonShort : wt.autoDetectButton}
          </span>
        </button>
      </div>
    );
  };

  const canClearCurrentStep = useMemo(() => {
    if (isCurrentLocked || isStepLoading) return false;
    if (activeStep === 1) return isAppendingPage ? Boolean(sourceBase64) : Boolean(sourceBase64 || session);
    if (!session || !omrStep) return false;
    if (isHarmonyStep) {
      return (session.harmonies ?? []).length > 0;
    }
    if (isLyricsStep) {
      return (session.lyrics ?? []).length > 0;
    }
    switch (omrStep) {
      case 1:
        return session.systems.length > 0;
      case 2:
        return session.barlines.length > 0;
      case 3:
        return session.clefs.length > 0;
      case 4:
        return session.keyFifths !== 0 || session.keyBoxes.length > 0;
      case 5:
        return (
          !session.timeSignature.cleared ||
          (session.timeSignatures ?? []).some((ts) => !ts.cleared)
        );
      case 6:
        return session.noteheads.length > 0;
      case 7:
        return (
          (session.beams ?? []).length > 0 ||
          session.noteheads.some(
            (n) =>
              n.stemDirection !== 'none' ||
              n.beamLevel > 0 ||
              (n.downBeamLevel ?? 0) > 0 ||
              n.dots > 0
          )
        );
      case 8:
        return session.noteheads.some((n) => n.dots > 0);
      case 9:
        return (session.rests ?? []).length > 0;
      case 10:
        return (session.arcs ?? []).length > 0;
      case 11:
        return session.noteheads.some((n) => n.localAccidental !== 'none');
      case 12:
        return (
          session.noteheads.some((n) => getNoteheadVoice(n) !== 1 || n.stemDirection === 'both') ||
          (session.rests ?? []).some((r) => getRestVoice(r) !== 1)
        );
    }
  }, [activeStep, isAppendingPage, isCurrentLocked, isHarmonyStep, isLyricsStep, isStepLoading, omrStep, session, sourceBase64]);

  const handleClearCurrentStep = () => {
    if (isCurrentLocked || isStepLoading) return;
    if (activeStep === 1) {
      if (isAppendingPageRef.current) {
        setStepError(null);
        onClearSource?.();
        return;
      }
      setSession(null);
      setInitializedSourceKey(null);
      setLockedSteps(new Set());
      setSavedWorkflowSteps(new Set());
      setMaxReachedStep(1);
      setHistoryByStep({});
      setSelectedSystemIds([]);
      setAnchorSystemId(null);
      setSelectedBarlineIds([]);
      setAnchorBarlineId(null);
      setSelectedNoteheadIds([]);
      setAnchorNoteheadId(null);
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
      setSelectedRestIds([]);
      setAnchorRestId(null);
      setSelectedArcIds([]);
      setAnchorArcId(null);
      setSelectedClefSystemIds([]);
      setAnchorClefSystemId(null);
      setSelectedKeyBoxSystemIds([]);
      setAnchorKeyBoxSystemId(null);
      setSelectedTimeSignatureSystemIds([]);
      setAnchorTimeSignatureSystemId(null);
      setSelectedHarmonyId(null);
      setEditingHarmonyId(null);
      setSelectedLyricId(null);
      setSelectedLyricRowIds([]);
      setAnchorLyricRowId(null);
      setSelectedLyricBandIds([]);
      setAnchorLyricBandId(null);
      setEditingLyricCell(null);
      setPendingArcStartNoteId(null);
      setVoiceFilter('all');
      setFocusTarget(null);
      setStepError(null);
      setPageRecords({});
      pageRecordsRef.current = {};
      setCombinedScore(null);
      setPageJumpInput('1');
      setNextPageError(null);
      onClearSource?.();
      return;
    }
    if (!session || !omrStep) return;
    commitDiscreteMutation();

    if (isHarmonyStep) {
      setSession((prev) => (prev ? { ...prev, harmonies: [] } : prev));
      setSelectedHarmonyId(null);
      setEditingHarmonyId(null);
      setHarmonyEditText('');
      setHarmonyStatusMessage(null);
      return;
    }
    if (isLyricsStep) {
      setSession((prev) => (prev ? { ...prev, lyrics: [] } : prev));
      setSelectedLyricId(null);
      setEditingLyricCell(null);
      setLyricsStatusMessage(null);
      return;
    }

    switch (omrStep) {
      case 1:
        setSession((prev) => (prev ? { ...prev, systems: [] } : prev));
        setSelectedSystemIds([]);
        setAnchorSystemId(null);
        break;
      case 2:
        setSession((prev) => (prev ? { ...prev, barlines: [] } : prev));
        setSelectedBarlineIds([]);
        setAnchorBarlineId(null);
        break;
      case 3:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                clefs: [],
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads,
                  prev.systems,
                  [],
                  prev.keyFifths,
                  prev.keyBoxes
                ),
              }
            : prev
        );
        setSelectedClefSystemIds([]);
        setAnchorClefSystemId(null);
        break;
      case 4:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                keyFifths: 0,
                keyBoxes: [],
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads,
                  prev.systems,
                  prev.clefs,
                  0,
                  []
                ),
              }
            : prev
        );
        setSelectedKeyBoxSystemIds([]);
        setAnchorKeyBoxSystemId(null);
        break;
      case 5:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                timeSignature: {
                  ...prev.timeSignature,
                  cleared: true,
                },
                timeSignatures: prev.timeSignatures?.map((ts) => ({
                  ...ts,
                  cleared: true,
                })),
              }
            : prev
        );
        setSelectedTimeSignatureSystemIds([]);
        setAnchorTimeSignatureSystemId(null);
        break;
      case 6:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                noteheads: [],
                ledgerLines: undefined,
                beamSpans: undefined,
                beams: [],
                arcs: [],
              }
            : prev
        );
        setEraseTargetOverlay('none');
        setSelectedNoteheadIds([]);
        setAnchorNoteheadId(null);
        setSelectedBeamIds([]);
        setSelectedArcIds([]);
        break;
      case 7:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                beams: [],
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads.map((nh) => ({
                    ...nh,
                    stemDirection: 'none',
                    stemLength: 0,
                    beamLevel: 0,
                    dots: 0,
                    downStemLength: undefined,
                    downBeamLevel: undefined,
                  })),
                  prev.systems,
                  prev.clefs,
                  prev.keyFifths,
                  prev.keyBoxes
                ),
              }
            : prev
        );
        setSelectedBeamIds([]);
        setAnchorBeamId(null);
        setPendingBeamStartNoteId(null);
        break;
      case 8:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads.map((nh) => ({ ...nh, dots: 0 })),
                  prev.systems,
                  prev.clefs,
                  prev.keyFifths,
                  prev.keyBoxes
                ),
              }
            : prev
        );
        break;
      case 9:
        setSession((prev) => (prev ? { ...prev, rests: [] } : prev));
        setSelectedRestIds([]);
        setAnchorRestId(null);
        break;
      case 10:
        setSession((prev) => (prev ? { ...prev, arcs: [] } : prev));
        setSelectedArcIds([]);
        setAnchorArcId(null);
        setPendingArcStartNoteId(null);
        break;
      case 11:
        setSession((prev) =>
          prev
            ? {
                ...prev,
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads.map((nh) => ({ ...nh, localAccidental: 'none' })),
                  prev.systems,
                  prev.clefs,
                  prev.keyFifths,
                  prev.keyBoxes
                ),
              }
            : prev
        );
        break;
      case 12:
        setVoiceFilter('all');
        setSession((prev) =>
          prev
            ? {
                ...prev,
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads.map((nh) => ({
                    ...nh,
                    voice: 1,
                    stemDirection: nh.stemDirection === 'both' ? 'up' : nh.stemDirection,
                    downStemLength: undefined,
                    downBeamLevel: undefined,
                  })),
                  prev.systems,
                  prev.clefs,
                  prev.keyFifths,
                  prev.keyBoxes
                ),
                rests: (prev.rests ?? []).map((r) => ({ ...r, voice: 1 })),
              }
            : prev
        );
        break;
    }
  };

  const savedOmrSteps = useMemo<GuidedStepId[]>(() => {
    const out = new Set<GuidedStepId>();
    for (const ws of savedWorkflowSteps) {
      if (ws >= 2 && ws <= 8) {
        out.add((ws - 1) as GuidedStepId);
        if (ws === 8) out.add(8);
      } else if (ws >= 9 && ws <= 11) {
        out.add(ws as GuidedStepId);
      } else if (ws === 13) {
        out.add(12);
      }
    }
    return Array.from(out);
  }, [savedWorkflowSteps]);

  const handleBreadcrumbJump = (stepId: WorkflowStepId) => {
    if (stepId > maxReachedStep) return;
    if (stepId >= 2 && isAppendingPageRef.current) {
      const keys = Object.keys(pageRecordsRef.current)
        .map(Number)
        .sort((a, b) => a - b);
      const completedKeys = keys.filter((k) => Boolean(pageRecordsRef.current[k]?.pageScore));
      const restoreKey = completedKeys[completedKeys.length - 1] ?? keys[keys.length - 1];
      if (restoreKey !== undefined && pageRecordsRef.current[restoreKey]) {
        switchToSavedPdfPage(restoreKey);
        if (stepId !== 15 || combinedScore) {
          setActiveStep(stepId);
        }
        return;
      }
      isAppendingPageRef.current = false;
      setIsAppendingPage(false);
      pendingAppendPageKeyRef.current = null;
      setPendingAppendPageKey(null);
    }
    if (stepId >= 2 && !session) return;
    if (stepId === 15 && !combinedScore) return;
    setToolMode((prev) => (prev === 'pan' ? 'pan' : 'select'));
    setStepError(null);
    setActiveStep(stepId);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isCurrentLocked || isSourceLoading || isStepLoading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
      restoreDesktopWindowFocus();
    }
  };

  // Editing Helpers (Steps 2..9 / OMR 1..8)
  const addNewSystemBelow = () => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    const last = session.systems[session.systems.length - 1];
    const leftX = last ? last.leftX : Math.round(session.imageWidth * 0.06);
    const rightX = last ? last.rightX : Math.round(session.imageWidth * 0.94);
    const height = last ? Math.max(28, last.leftBottomY - last.leftTopY) : 48;
    const topY = last
      ? Math.min(session.imageHeight - height - 10, last.leftBottomY + Math.round(height * 1.4))
      : Math.round(session.imageHeight * 0.25);

    const nextAcc =
      session.systems.reduce((max, s, idx) => Math.max(max, s.accoladeIndex ?? idx + 1), 0) + 1;
    const nextSys: GuidedStaffSystem = {
      id: `sys-${Date.now()}`,
      leftX,
      rightX,
      leftTopY: topY,
      leftBottomY: topY + height,
      rightTopY: topY,
      rightBottomY: topY + height,
      lineThickness: 2,
      accoladeIndex: nextAcc,
      trackIndex: 1,
      staffGroupType: 'single',
    };
    setSession((prev) =>
      prev ? { ...prev, systems: normalizeAccoladeSystems([...prev.systems, nextSys]) } : prev
    );
    setSelectedSystemIds([nextSys.id]);
    setAnchorSystemId(nextSys.id);
  };

  const getNextAccoladeIndex = (list: GuidedStaffSystem[]): number =>
    list.reduce((max, s, idx) => Math.max(max, s.accoladeIndex ?? idx + 1), 0) + 1;

  const updateSelectedSystemsGrouping = (patch: {
    accoladeIndex?: number;
    trackIndex?: number;
    partName?: string;
    partAbbreviation?: string;
    transpose?: GuidedStaffSystem['transpose'] | null;
    midiProgram?: number | null;
    staffGroupType?: StaffGroupType;
    voiceCount?: VoiceNumber;
  }) => {
    if (!session || selectedSystemIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedSystemIds);
    setSession((prev) => {
      if (!prev) return prev;
      let nextSystems = prev.systems;
      const hasMetaPatch =
        patch.partName !== undefined ||
        patch.partAbbreviation !== undefined ||
        patch.transpose !== undefined ||
        patch.midiProgram !== undefined;

      if (patch.accoladeIndex !== undefined) {
        nextSystems = applyAccoladeChangeAction(nextSystems, selectedSystemIds, patch.accoladeIndex);
      }
      if (patch.staffGroupType !== undefined) {
        nextSystems = applySystemGroupAction(nextSystems, selectedSystemIds, patch.staffGroupType);
      }
      if (patch.trackIndex !== undefined) {
        nextSystems = applyTrackChangeAction(nextSystems, selectedSystemIds, patch.trackIndex);
      }
      if (hasMetaPatch) {
        nextSystems = applyTrackInstrumentAction(nextSystems, selectedSystemIds, {
          partName: patch.partName,
          partAbbreviation: patch.partAbbreviation,
          transpose: patch.transpose,
          midiProgram: patch.midiProgram,
        });
      }
      if (patch.voiceCount !== undefined) {
        nextSystems = nextSystems.map((s) =>
          sel.has(s.id) ? { ...s, voiceCount: patch.voiceCount } : s
        );
        const isSingle = patch.voiceCount === 1;
        const clampedNoteheads = prev.noteheads.map((nh) => {
          if (!sel.has(nh.systemId)) return nh;
          const sys = nextSystems.find((s) => s.id === nh.systemId);
          const nextVoices = clampVoicesForSystem(getNoteheadVoices(nh), sys);
          if (!isSingle) {
            return {
              ...nh,
              voices: nextVoices,
              voice: voicesToLegacyVoice(nextVoices),
            };
          }
          const nextDir = getStandardSingleVoiceStemDirection(nh.staffPos, nh.noteType);
          const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
          const stdLen = nh.stemLength > 0 ? nh.stemLength : Math.round(g * 3);
          return {
            ...nh,
            voices: nextVoices,
            voice: voicesToLegacyVoice(nextVoices),
            stemDirection: nextDir,
            stemLength: nextDir === 'none' ? 0 : stdLen,
            downStemLength: undefined,
            downBeamLevel: undefined,
          };
        });
        const clampedRests = (prev.rests ?? []).map((r) => {
          if (!sel.has(r.systemId)) return r;
          const sys = nextSystems.find((s) => s.id === r.systemId);
          const nextVoices = clampVoicesForSystem(getRestVoices(r), sys);
          return { ...r, voices: nextVoices, voice: voicesToLegacyVoice(nextVoices) };
        });
        const clampedArcs = (prev.arcs ?? []).map((a) => {
          if (!sel.has(a.systemId)) return a;
          const sys = nextSystems.find((s) => s.id === a.systemId);
          const nextVoices = clampVoicesForSystem(getArcVoices(a), sys);
          return { ...a, voices: nextVoices, voice: voicesToLegacyVoice(nextVoices) };
        });
        return {
          ...prev,
          systems: nextSystems,
          noteheads: clampedNoteheads,
          rests: clampedRests,
          arcs: clampedArcs,
        };
      }
      return {
        ...prev,
        systems: nextSystems,
      };
    });
  };

  const updateSelectedSystemsInstrumentName = (nextName: string) => {
    if (!session || selectedSystemIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: applyTrackInstrumentAction(prev.systems, selectedSystemIds, {
              partName: nextName,
            }),
          }
        : prev
    );
  };

  const detectInstrumentsFromScore = async () => {
    if (!session || session.systems.length === 0 || isCurrentLocked || isDetectingInstruments) {
      return;
    }
    setIsDetectingInstruments(true);
    setInstrumentOcrHint(null);
    setStepError(null);
    try {
      const data = await detectInstruments({
        sessionId: session.sessionId,
        fileBase64: sourceBase64,
        mimeType: sourceMimeType,
        filename: session.filename,
        systems: session.systems,
        overwriteExisting: true,
      });
      if (!Array.isArray(data.systems)) {
        throw new Error(data?.error || 'Instrumentennamen konnten nicht erkannt werden.');
      }
      commitDiscreteMutation();
      setSession((prev) =>
        prev ? { ...prev, systems: normalizeAccoladeSystems(data.systems!) } : prev
      );
      const count = data.detectedCount ?? 0;
      setInstrumentOcrHint(
        count === 0
          ? 'Keine neuen Instrumentennamen links neben den Zeilen gefunden.'
          : count === 1
            ? '1 Instrumentenname erkannt.'
            : `${count} Instrumentennamen erkannt.`
      );
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : 'Instrumentennamen konnten nicht erkannt werden.'
      );
    } finally {
      setIsDetectingInstruments(false);
    }
  };

  const groupSelectedSystemsAsAccolade = (
    mode: boolean | 'system' | 'bracket' | 'grand-staff' = false
  ) => {
    const resolvedMode: 'system' | 'bracket' | 'grand-staff' =
      mode === true ? 'grand-staff' : mode === false ? 'bracket' : mode;
    if (!session || selectedSystemIds.length < 2 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: applySystemGroupAction(prev.systems, selectedSystemIds, resolvedMode),
          }
        : prev
    );
  };

  const resetAllSystemGrouping = () => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const sorted = [...prev.systems].sort((a, b) => a.leftTopY - b.leftTopY);
      const accById = new Map<string, number>();
      sorted.forEach((s, idx) => accById.set(s.id, idx + 1));
      return {
        ...prev,
        systems: normalizeAccoladeSystems(
          prev.systems.map((s) => ({
            ...s,
            accoladeIndex: accById.get(s.id) ?? 1,
            staffGroupType: 'single',
            grandStaffGroupId: undefined,
          }))
        ),
      };
    });
  };

  const selectAccoladeSystems = (accIdx: number) => {
    if (!session) return;
    const ids = session.systems
      .filter((s, idx) => (s.accoladeIndex ?? idx + 1) === accIdx)
      .map((s) => s.id);
    if (ids.length === 0) return;
    setSelectedSystemIds(ids);
    setAnchorSystemId(ids[0]);
    const first = session.systems.find((s) => s.id === ids[0]);
    if (first) focusPoint(first.leftX + 80, (first.leftTopY + first.leftBottomY) / 2);
  };

  const nudgeSelectedSystemsHeight = (deltaPx: number) => {
    if (!session || selectedSystemIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedSystemIds);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: prev.systems.map((s) =>
              sel.has(s.id)
                ? {
                    ...s,
                    leftBottomY: Math.max(s.leftTopY + 18, s.leftBottomY + deltaPx),
                    rightBottomY: Math.max(s.rightTopY + 18, s.rightBottomY + deltaPx),
                  }
                : s
            ),
          }
        : prev
    );
  };

  const removeSelectedSystems = () => {
    if (!session || selectedSystemIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedSystemIds);
    const remaining = normalizeAccoladeSystems(session.systems.filter((s) => !sel.has(s.id)));
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: remaining,
            barlines: prev.barlines.filter((b) => !sel.has(b.systemId)),
            noteheads: prev.noteheads.filter((n) => !sel.has(n.systemId)),
            beams: (prev.beams ?? []).filter((bm) => !sel.has(bm.systemId)),
            rests: (prev.rests ?? []).filter((r) => !sel.has(r.systemId)),
            arcs: (prev.arcs ?? []).filter((a) => !sel.has(a.systemId)),
            clefs: prev.clefs.filter((c) => !sel.has(c.systemId)),
            timeSignatures: prev.timeSignatures?.filter(
              (ts) => !ts.systemId || !sel.has(ts.systemId)
            ),
          }
        : prev
    );
    const nextId = pickNextIdAfterRemoval(
      orderedSystemIds,
      sel,
      selectedSystemIds[selectedSystemIds.length - 1] ?? anchorSystemId
    );
    setSelectedSystemIds(nextId ? [nextId] : []);
    setAnchorSystemId(nextId);
    const nextSys = nextId ? remaining.find((s) => s.id === nextId) : null;
    if (nextSys) {
      focusPoint(
        (nextSys.leftX + nextSys.rightX) / 2,
        (nextSys.leftTopY + nextSys.leftBottomY) / 2
      );
    }
  };

  const updateSelectedBarlinesKind = (kind: BarlineKind) => {
    if (!session || selectedBarlineIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedBarlineIds);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            barlines: prev.barlines.map((b) => (sel.has(b.id) ? { ...b, kind } : b)),
          }
        : prev
    );
  };

  const removeSelectedBarlines = () => {
    if (!session || selectedBarlineIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedBarlineIds);
    const remaining = session.barlines.filter((b) => !sel.has(b.id));
    setSession((prev) => (prev ? { ...prev, barlines: remaining } : prev));
    const nextId = pickNextIdAfterRemoval(
      orderedBarlineIds,
      sel,
      selectedBarlineIds[selectedBarlineIds.length - 1] ?? anchorBarlineId
    );
    setSelectedBarlineIds(nextId ? [nextId] : []);
    setAnchorBarlineId(nextId);
    const nextBar = nextId ? remaining.find((b) => b.id === nextId) : null;
    const sys = nextBar ? session.systems.find((s) => s.id === nextBar.systemId) : null;
    if (nextBar && sys) {
      const g = getSystemGeometryAtX(sys, nextBar.x);
      focusPoint(nextBar.x, (g.topY + g.bottomY) / 2);
    }
  };

  const selectNeighborSystem = (dir: -1 | 1) => {
    if (!session || orderedSystemIds.length === 0) return;
    const refId = selectedSystemIds[selectedSystemIds.length - 1] ?? anchorSystemId;
    const idx = refId ? orderedSystemIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedSystemIds.length - 1
        : (idx + dir + orderedSystemIds.length) % orderedSystemIds.length;
    const nextId = orderedSystemIds[nextIdx];
    setSelectedSystemIds([nextId]);
    setAnchorSystemId(nextId);
    const sys = session.systems.find((s) => s.id === nextId);
    if (sys) {
      const midX = (sys.leftX + sys.rightX) / 2;
      const midY = (sys.leftTopY + sys.leftBottomY + sys.rightTopY + sys.rightBottomY) / 4;
      focusPoint(midX, midY);
    }
  };

  const selectNeighborBarline = (dir: -1 | 1) => {
    if (!session || orderedBarlineIds.length === 0) return;
    const refId = selectedBarlineIds[selectedBarlineIds.length - 1] ?? anchorBarlineId;
    const idx = refId ? orderedBarlineIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedBarlineIds.length - 1
        : (idx + dir + orderedBarlineIds.length) % orderedBarlineIds.length;
    const nextId = orderedBarlineIds[nextIdx];
    setSelectedBarlineIds([nextId]);
    setAnchorBarlineId(nextId);
    const bar = session.barlines.find((b) => b.id === nextId);
    const sys = bar ? session.systems.find((s) => s.id === bar.systemId) : null;
    if (bar && sys) {
      const g = getSystemGeometryAtX(sys, bar.x);
      focusPoint(bar.x, (g.topY + g.bottomY) / 2);
    }
  };

  const selectNeighborClef = (dir: -1 | 1) => {
    if (!session || orderedSystemIds.length === 0) return;
    const refId = selectedClefSystemIds[selectedClefSystemIds.length - 1] ?? anchorClefSystemId;
    const idx = refId ? orderedSystemIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedSystemIds.length - 1
        : (idx + dir + orderedSystemIds.length) % orderedSystemIds.length;
    const nextId = orderedSystemIds[nextIdx];
    setSelectedClefSystemIds([nextId]);
    setAnchorClefSystemId(nextId);
    const clef = session.clefs.find((c) => c.systemId === nextId);
    const sys = session.systems.find((s) => s.id === nextId);
    if (clef) {
      focusPoint(clef.x, (clef.yTop + clef.yBottom) / 2);
    } else if (sys) {
      const g = getSystemGeometryAtX(sys, sys.leftX);
      focusPoint(sys.leftX + g.lineGap * 1.5, (g.topY + g.bottomY) / 2);
    }
  };

  const selectNeighborKeyBox = (dir: -1 | 1) => {
    if (!session || orderedSystemIds.length === 0) return;
    const refId = selectedKeyBoxSystemIds[selectedKeyBoxSystemIds.length - 1] ?? anchorKeyBoxSystemId;
    const idx = refId ? orderedSystemIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedSystemIds.length - 1
        : (idx + dir + orderedSystemIds.length) % orderedSystemIds.length;
    const nextId = orderedSystemIds[nextIdx];
    setSelectedKeyBoxSystemIds([nextId]);
    setAnchorKeyBoxSystemId(nextId);
    const kb = session.keyBoxes.find((k) => k.systemId === nextId);
    const sys = session.systems.find((s) => s.id === nextId);
    if (kb) {
      focusPoint((kb.x + kb.endX) / 2, (kb.yTop + kb.yBottom) / 2);
    } else if (sys) {
      const g = getSystemGeometryAtX(sys, sys.leftX);
      focusPoint(sys.leftX + g.lineGap * 3.0, (g.topY + g.bottomY) / 2);
    }
  };

  const selectNeighborTimeSignature = (dir: -1 | 1) => {
    if (!session || orderedSystemIds.length === 0) return;
    const refId =
      selectedTimeSignatureSystemIds[selectedTimeSignatureSystemIds.length - 1] ??
      anchorTimeSignatureSystemId;
    const idx = refId ? orderedSystemIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedSystemIds.length - 1
        : (idx + dir + orderedSystemIds.length) % orderedSystemIds.length;
    const nextId = orderedSystemIds[nextIdx];
    setSelectedTimeSignatureSystemIds([nextId]);
    setAnchorTimeSignatureSystemId(nextId);
    const effMap = resolveEffectiveTimeSignaturesBySystem(
      session.systems,
      session.timeSignature,
      session.timeSignatures
    );
    const ts =
      session.timeSignatures?.find((t) => t.systemId === nextId) ?? effMap.get(nextId)?.source;
    const sys = session.systems.find((s) => s.id === nextId);
    if (ts && !ts.cleared) {
      focusPoint(ts.x, (ts.yTop + ts.yBottom) / 2);
    } else if (sys) {
      const g = getSystemGeometryAtX(sys, sys.leftX);
      focusPoint(sys.leftX + g.lineGap * 4.5, (g.topY + g.bottomY) / 2);
    }
  };

  const updateSelectedNoteheads = (
    patchOrFn: Partial<GuidedNotehead> | ((nh: GuidedNotehead) => Partial<GuidedNotehead>)
  ) => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    setSession((prev) => {
      if (!prev) return prev;
      let nextBeams = [...(prev.beams ?? [])];
      let shouldAutoBeam = false;
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!sel.has(nh.id)) return nh;
        const patch = typeof patchOrFn === 'function' ? patchOrFn(nh) : patchOrFn;
        const idSet = new Set([nh.id]);
        if (patch.fill === 'hollow' || patch.stemDirection === 'none') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'up',
            'down',
          ]);
        } else if (patch.stemDirection === 'up') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'down',
          ]);
        } else if (patch.stemDirection === 'down') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'up',
          ]);
        }
        if (patch.beamLevel === 0) {
          const sides: ('up' | 'down')[] =
            nh.stemDirection === 'both' ? ['up'] : ['up', 'down'];
          nextBeams = detachNoteheadsFromBeams(
            nextBeams,
            idSet,
            prev.systems,
            prev.noteheads,
            sides
          );
        }
        if (patch.downBeamLevel === 0) {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'down',
          ]);
        }
        if (
          (patch.beamLevel !== undefined && patch.beamLevel >= 1) ||
          (patch.downBeamLevel !== undefined && patch.downBeamLevel >= 1)
        ) {
          shouldAutoBeam = true;
        }

        const merged = { ...nh, ...patch };
        const noteType = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return {
          ...merged,
          noteType,
          durationBeats: noteTypeToBeats(noteType, merged.dots),
        };
      });
      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        nextBeams,
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      void shouldAutoBeam;
      return {
        ...prev,
        ...reconciled,
      };
    });
  };

  const toggleSelectedNoteheadVoice = (v: VoiceNumber) => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    const shouldAdd = !selectedNoteheads.every((n) => getNoteheadVoices(n).includes(v));

    setSession((prev) => {
      if (!prev) return prev;
      let nextBeams = [...(prev.beams ?? [])];
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!sel.has(nh.id)) return nh;
        const sys = prev.systems.find((s) => s.id === nh.systemId);
        const curVoices = getNoteheadVoices(nh);
        let rawNextVoices: VoiceNumber[];
        if (shouldAdd) {
          rawNextVoices = Array.from(new Set([...curVoices, v])).sort((a, b) => a - b) as VoiceNumber[];
        } else {
          const filtered = curVoices.filter((cv) => cv !== v);
          rawNextVoices = filtered.length > 0 ? filtered : curVoices;
        }
        const nextVoices = clampVoicesForSystem(rawNextVoices, sys);
        const nextLegacyVoice = voicesToLegacyVoice(nextVoices);
        const nextDir =
          getSystemVoiceCount(sys) === 1
            ? getStandardSingleVoiceStemDirection(nh.staffPos, nh.noteType)
            : deriveStemDirectionFromVoices(nextVoices, nh.noteType);
        const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
        const stdLen = nh.stemLength > 0 ? nh.stemLength : Math.round(g * 3);
        const idSet = new Set([nh.id]);

        if (nextDir === 'up') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'down',
          ]);
        } else if (nextDir === 'down') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'up',
          ]);
        } else if (nextDir === 'none') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'up',
            'down',
          ]);
        }

        const updated: GuidedNotehead = {
          ...nh,
          voices: nextVoices,
          voice: nextLegacyVoice,
          stemDirection: nextDir,
          stemLength: nextDir === 'none' ? 0 : stdLen,
          downStemLength:
            nextDir === 'both'
              ? nh.downStemLength && nh.downStemLength > 0
                ? nh.downStemLength
                : stdLen
              : undefined,
          downBeamLevel: nextDir === 'both' ? (nh.downBeamLevel ?? nh.beamLevel) : undefined,
        };
        const noteType = deriveNoteType(updated.fill, updated.stemDirection, updated.beamLevel);
        return {
          ...updated,
          noteType,
          durationBeats: noteTypeToBeats(noteType, updated.dots),
        };
      });

      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        nextBeams,
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      return {
        ...prev,
        ...reconciled,
      };
    });
  };

  const applySelectedNoteStemSide = (side: 'auto' | 'left' | 'right') => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    setSession((prev) => {
      if (!prev) return prev;
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!sel.has(nh.id)) return nh;
        if (side === 'auto') {
          return {
            ...nh,
            upStemSide: undefined,
            downStemSide: undefined,
          };
        }
        return {
          ...nh,
          upStemSide:
            nh.stemDirection === 'up' || nh.stemDirection === 'both' ? side : nh.upStemSide,
          downStemSide:
            nh.stemDirection === 'down' || nh.stemDirection === 'both' ? side : nh.downStemSide,
        };
      });
      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        prev.beams ?? [],
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      return {
        ...prev,
        ...reconciled,
      };
    });
  };

  const applySelectedNoteDuration = (targetType: NoteType, shouldAutoBeam = false) => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    const beamLevelByType: Record<NoteType, 0 | 1 | 2 | 3 | 4> = {
      whole: 0,
      half: 0,
      quarter: 0,
      eighth: 1,
      '16th': 2,
      '32nd': 3,
      '64th': 4,
    };
    const targetBeamLevel = beamLevelByType[targetType];

    setSession((prev) => {
      if (!prev) return prev;
      let nextBeams = [...(prev.beams ?? [])];

      if (targetType === 'whole' || targetType === 'half' || targetType === 'quarter') {
        nextBeams = detachNoteheadsFromBeams(nextBeams, sel, prev.systems, prev.noteheads, [
          'up',
          'down',
        ]);
      } else {
        const updatedBeams: GuidedBeam[] = [];
        for (const bm of nextBeams) {
          const hasAnySel = bm.noteIds.some((id) => sel.has(id));
          if (!hasAnySel) {
            updatedBeams.push(bm);
            continue;
          }
          const allSel = bm.noteIds.every((id) => sel.has(id));
          if (allSel) {
            updatedBeams.push({
              ...bm,
              beamLevel: targetBeamLevel as 1 | 2 | 3 | 4,
            });
          } else {
            // Subset selected: detach selected notes so they can freely take the chosen duration
            const detached = detachNoteheadsFromBeams([bm], sel, prev.systems, prev.noteheads, [
              bm.stemSide,
            ]);
            updatedBeams.push(...detached);
          }
        }
        nextBeams = updatedBeams;
      }

      const rawUpdated = prev.noteheads.map((nh) => {
        if (!sel.has(nh.id)) return nh;
        const sys = prev.systems.find((s) => s.id === nh.systemId);
        const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
        const stdLen = nh.stemLength > 0 ? nh.stemLength : Math.round(g * 3);
        const nhVoices = clampVoicesForSystem(getNoteheadVoices(nh), sys);
        const ensuredDir: StemDirection =
          targetType === 'whole'
            ? 'none'
            : getSystemVoiceCount(sys) === 1
              ? nh.stemDirection === 'up' || nh.stemDirection === 'down'
                ? nh.stemDirection
                : getStandardSingleVoiceStemDirection(nh.staffPos, targetType)
              : deriveStemDirectionFromVoices(nhVoices, targetType);

        let merged: GuidedNotehead;
        if (targetType === 'whole') {
          merged = {
            ...nh,
            fill: 'hollow',
            stemDirection: 'none',
            stemLength: 0,
            beamLevel: 0,
            downStemLength: undefined,
            downBeamLevel: undefined,
          };
        } else if (targetType === 'half') {
          merged = {
            ...nh,
            fill: 'hollow',
            stemDirection: ensuredDir,
            stemLength: stdLen,
            beamLevel: 0,
            downStemLength: ensuredDir === 'both' ? (nh.downStemLength && nh.downStemLength > 0 ? nh.downStemLength : stdLen) : undefined,
            downBeamLevel: ensuredDir === 'both' ? 0 : undefined,
          };
        } else if (targetType === 'quarter') {
          merged = {
            ...nh,
            fill: 'filled',
            stemDirection: ensuredDir,
            stemLength: stdLen,
            beamLevel: 0,
            downStemLength: ensuredDir === 'both' ? (nh.downStemLength && nh.downStemLength > 0 ? nh.downStemLength : stdLen) : undefined,
            downBeamLevel: ensuredDir === 'both' ? 0 : undefined,
          };
        } else {
          merged = {
            ...nh,
            fill: 'filled',
            stemDirection: ensuredDir,
            stemLength: stdLen,
            beamLevel: targetBeamLevel,
            downStemLength: ensuredDir === 'both' ? (nh.downStemLength && nh.downStemLength > 0 ? nh.downStemLength : stdLen) : undefined,
            downBeamLevel: ensuredDir === 'both' ? targetBeamLevel : undefined,
          };
        }

        const noteType = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return {
          ...merged,
          noteType,
          durationBeats: noteTypeToBeats(noteType, merged.dots),
        };
      });

      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        nextBeams,
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      void shouldAutoBeam;
      void targetBeamLevel;
      return {
        ...prev,
        ...reconciled,
      };
    });
  };

  const removeSelectedNoteheads = () => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    const remaining = session.noteheads.filter((n) => !sel.has(n.id));
    setSession((prev) => (prev ? { ...prev, noteheads: remaining } : prev));
    const nextId = pickNextIdAfterRemoval(
      orderedNoteheadIds,
      sel,
      selectedNoteheadIds[selectedNoteheadIds.length - 1] ?? anchorNoteheadId
    );
    setSelectedNoteheadIds(nextId ? [nextId] : []);
    setAnchorNoteheadId(nextId);
    const nextNh = nextId ? remaining.find((n) => n.id === nextId) : null;
    if (nextNh) {
      focusPoint(nextNh.x, nextNh.y);
    }
  };

  const selectNeighborNotehead = (dir: -1 | 1) => {
    if (!session || orderedNoteheadIds.length === 0) return;
    const refId = selectedNoteheadIds[selectedNoteheadIds.length - 1] ?? anchorNoteheadId;
    const idx = refId ? orderedNoteheadIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedNoteheadIds.length - 1
        : (idx + dir + orderedNoteheadIds.length) % orderedNoteheadIds.length;
    const nextId = orderedNoteheadIds[nextIdx];
    setSelectedNoteheadIds([nextId]);
    setAnchorNoteheadId(nextId);
    const nh = session.noteheads.find((n) => n.id === nextId);
    if (nh) focusPoint(nh.x, nh.y);
  };

  const handleApplyNoteheadInput = (noteheadId: string) => {
    if (!session || isCurrentLocked || !omrStep) return;
    const target = session.noteheads.find((n) => n.id === noteheadId);
    if (!target) return;
    commitDiscreteMutation();

    setSession((prev) => {
      if (!prev) return prev;
      let nextBeams = [...(prev.beams ?? [])];
      const idSet = new Set([noteheadId]);

      const targetSys = prev.systems.find((s) => s.id === target.systemId);
      const pType = stemInputPreset.noteType;
      const pVoices = clampVoicesForSystem(
        stemInputPreset.voices.length > 0 ? stemInputPreset.voices : ([1] as VoiceNumber[]),
        targetSys
      );
      const pDir =
        getSystemVoiceCount(targetSys) === 1
          ? getStandardSingleVoiceStemDirection(target.staffPos, pType)
          : deriveStemDirectionFromVoices(pVoices, pType);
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
      const pFill: 'filled' | 'hollow' = pType === 'whole' || pType === 'half' ? 'hollow' : 'filled';

      if (omrStep === 7) {
        if (pType === 'whole' || pType === 'half' || pType === 'quarter') {
          nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
            'up',
            'down',
          ]);
        } else {
          if (pDir === 'up') {
            nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
              'down',
            ]);
          } else if (pDir === 'down') {
            nextBeams = detachNoteheadsFromBeams(nextBeams, idSet, prev.systems, prev.noteheads, [
              'up',
            ]);
          }
          nextBeams = nextBeams.flatMap((bm) => {
            if (!bm.noteIds.includes(noteheadId)) return [bm];
            if (bm.noteIds.length <= 2 || bm.noteIds.every((id) => idSet.has(id))) {
              return [{ ...bm, beamLevel: pBeamLevel as 1 | 2 | 3 | 4 }];
            }
            return detachNoteheadsFromBeams([bm], idSet, prev.systems, prev.noteheads, [
              bm.stemSide,
            ]);
          });
        }
      }

      const rawUpdated = prev.noteheads.map((nh) => {
        if (nh.id !== noteheadId) return nh;
        let merged: GuidedNotehead = { ...nh };

        if (omrStep === 7) {
          const sys = prev.systems.find((s) => s.id === nh.systemId);
          const g = sys ? getSystemGeometryAtX(sys, nh.x).lineGap : 12;
          const stdLen = Math.round(g * 3);
          const pLegacyVoice = voicesToLegacyVoice(pVoices);
          const pStemSide = stemInputPreset.stemSide ?? 'auto';
          merged = {
            ...merged,
            fill: pFill,
            voices: pVoices,
            voice: pLegacyVoice,
            stemDirection: pDir,
            stemLength: pDir === 'none' ? 0 : merged.stemLength > 0 ? merged.stemLength : stdLen,
            beamLevel: pType === 'whole' ? 0 : pBeamLevel,
            dots: stemInputPreset.dots !== undefined ? stemInputPreset.dots : merged.dots,
            upStemSide:
              pStemSide === 'auto'
                ? undefined
                : pDir === 'up' || pDir === 'both'
                  ? pStemSide
                  : merged.upStemSide,
            downStemSide:
              pStemSide === 'auto'
                ? undefined
                : pDir === 'down' || pDir === 'both'
                  ? pStemSide
                  : merged.downStemSide,
            downStemLength:
              pDir === 'both'
                ? merged.downStemLength && merged.downStemLength > 0
                  ? merged.downStemLength
                  : stdLen
                : undefined,
            downBeamLevel: pDir === 'both' ? pBeamLevel : undefined,
          };
        } else if (omrStep === 8) {
          merged = { ...merged, dots: dotInputPreset };
        } else if (
          omrStep === 11 ||
          (omrStep === 12 && !isLyricsStep && controlInputMode === 'accidental')
        ) {
          merged = { ...merged, localAccidental: accidentalInputPreset };
        }

        const noteType = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return {
          ...merged,
          noteType,
          durationBeats: noteTypeToBeats(noteType, merged.dots),
        };
      });

      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        nextBeams,
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      return {
        ...prev,
        ...reconciled,
      };
    });

    setSelectedNoteheadIds([noteheadId]);
    setAnchorNoteheadId(noteheadId);
  };

  const beamSelectedNoteheads = (beamLevel: 1 | 2) => {
    if (!session || selectedNoteheads.length < 2 || isCurrentLocked) return;
    const targetSysId = selectedNoteheads[0].systemId;
    const group = selectedNoteheads
      .filter((n) => n.systemId === targetSysId)
      .sort((a, b) => a.x - b.x);
    if (group.length < 2) return;

    const sys = session.systems.find((s) => s.id === targetSysId);
    if (!sys) return;

    commitDiscreteMutation();
    const g = getSystemGeometryAtX(sys, group[0].x).lineGap;
    const rx = Math.max(4.5, g * 0.54);
    const avgStaffPos = group.reduce((s, n) => s + n.staffPos, 0) / group.length;
    const downVotes = group.filter((n) => n.stemDirection === 'down').length;
    const upVotes = group.filter((n) => n.stemDirection === 'up').length;
    const stemSide: 'up' | 'down' =
      downVotes > upVotes ? 'down' : upVotes > downVotes ? 'up' : avgStaffPos >= 4 ? 'down' : 'up';

    const first = group[0];
    const last = group[group.length - 1];
    const startX = Math.round(stemSide === 'up' ? first.x + rx * 0.9 : first.x - rx * 0.9);
    const endX = Math.round(stemSide === 'up' ? last.x + rx * 0.9 : last.x - rx * 0.9);
    const baseOffset = Math.round(g * (beamLevel === 2 ? 3.2 : 3.0));

    let startY = stemSide === 'up' ? Math.round(first.y - baseOffset) : Math.round(first.y + baseOffset);
    let endY = stemSide === 'up' ? Math.round(last.y - baseOffset) : Math.round(last.y + baseOffset);
    const maxSlope = Math.round(g * 1.4);
    if (endY - startY > maxSlope) endY = startY + maxSlope;
    if (startY - endY > maxSlope) endY = startY - maxSlope;

    const spanX = Math.max(1, endX - startX);
    for (const nh of group) {
      const sx = stemSide === 'up' ? nh.x + rx * 0.9 : nh.x - rx * 0.9;
      const t = (sx - startX) / spanX;
      const lineY = startY + (endY - startY) * t;
      if (stemSide === 'up') {
        const minTip = nh.y - g * 1.9;
        if (lineY > minTip) {
          const shift = Math.ceil(lineY - minTip);
          startY -= shift;
          endY -= shift;
        }
      } else {
        const minTip = nh.y + g * 1.9;
        if (lineY < minTip) {
          const shift = Math.ceil(minTip - lineY);
          startY += shift;
          endY += shift;
        }
      }
    }

    const groupIdSet = new Set(group.map((n) => n.id));
    const newBeam: GuidedBeam = {
      id: `beam-${Date.now()}`,
      systemId: targetSysId,
      noteIds: group.map((n) => n.id),
      stemSide,
      beamLevel,
      startX,
      startY,
      endX,
      endY,
    };

    setSession((prev) => {
      if (!prev) return prev;
      const filteredBeams = detachNoteheadsFromBeams(
        prev.beams ?? [],
        groupIdSet,
        prev.systems,
        prev.noteheads,
        [stemSide]
      );
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!groupIdSet.has(nh.id)) return nh;
        const sx = stemSide === 'up' ? nh.x + rx * 0.9 : nh.x - rx * 0.9;
        const t = (sx - startX) / spanX;
        const lineY = startY + (endY - startY) * t;
        const len = Math.max(Math.round(g * 1.5), Math.round(Math.abs(lineY - nh.y)));
        const isBoth = nh.stemDirection === 'both' && getSystemVoiceCount(sys) >= 2;
        const merged: GuidedNotehead =
          stemSide === 'up'
            ? {
                ...nh,
                fill: 'filled',
                stemDirection: isBoth ? 'both' : 'up',
                stemLength: len,
                beamLevel,
              }
            : isBoth
              ? {
                  ...nh,
                  fill: 'filled',
                  downStemLength: len,
                  downBeamLevel: beamLevel,
                }
              : {
                  ...nh,
                  fill: 'filled',
                  stemDirection: 'down',
                  stemLength: len,
                  beamLevel,
                };
        const nt = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return {
          ...merged,
          noteType: nt,
          durationBeats: noteTypeToBeats(nt, merged.dots),
        };
      });
      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        [...filteredBeams, newBeam],
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      return {
        ...prev,
        ...reconciled,
      };
    });

    setSelectedNoteheadIds([]);
    setAnchorNoteheadId(null);
    setSelectedBeamIds([newBeam.id]);
    setAnchorBeamId(newBeam.id);
  };

  const handlePickBeamNote = (noteheadId: string) => {
    if (!session || isCurrentLocked) return;
    const picked = session.noteheads.find((n) => n.id === noteheadId);
    if (!picked || picked.fill !== 'filled') return;

    if (!pendingBeamStartNoteId) {
      setPendingBeamStartNoteId(noteheadId);
      return;
    }
    if (pendingBeamStartNoteId === noteheadId) {
      setPendingBeamStartNoteId(null);
      return;
    }

    const startNh = session.noteheads.find((n) => n.id === pendingBeamStartNoteId);
    if (!startNh || startNh.systemId !== picked.systemId || startNh.fill !== 'filled') {
      setPendingBeamStartNoteId(noteheadId);
      return;
    }

    const sys = session.systems.find((s) => s.id === startNh.systemId);
    if (!sys) {
      setPendingBeamStartNoteId(null);
      return;
    }

    const g = getSystemGeometryAtX(sys, startNh.x).lineGap;
    const sysNotes = session.noteheads.filter((n) => n.systemId === sys.id);
    const isPolySys = isSystemPolyphonicNotes(sys, sysNotes);
    const startV = getNoteheadVoice(startNh);
    const minX = Math.min(startNh.x, picked.x) - g * 0.3;
    const maxX = Math.max(startNh.x, picked.x) + g * 0.3;

    const group = sysNotes
      .filter((n) => {
        if (n.fill !== 'filled' || n.x < minX || n.x > maxX) return false;
        if (n.id === startNh.id || n.id === picked.id) return true;
        if (!isPolySys) return true;
        const nv = getNoteheadVoice(n);
        return startV === 'both' || nv === 'both' || nv === startV;
      })
      .sort((a, b) => a.x - b.x);

    if (group.length < 2) {
      setPendingBeamStartNoteId(null);
      return;
    }

    const stemSide: 'up' | 'down' =
      beamInputPreset.stemSide !== 'auto'
        ? beamInputPreset.stemSide
        : isPolySys
          ? startV === 2
            ? 'down'
            : 'up'
          : group.filter((n) => n.stemDirection === 'down').length >
              group.filter((n) => n.stemDirection === 'up').length
            ? 'down'
            : group.reduce((s, n) => s + n.staffPos, 0) / group.length >= 4
              ? 'down'
              : 'up';

    const newBeam = buildBeamForNoteGroup(
      sys,
      group,
      stemSide,
      beamInputPreset.beamLevel,
      `beam-${Date.now()}`
    );
    if (!newBeam) {
      setPendingBeamStartNoteId(null);
      return;
    }

    commitDiscreteMutation();
    const groupIdSet = new Set(group.map((n) => n.id));
    const spanX = Math.max(1, newBeam.endX - newBeam.startX);

    setSession((prev) => {
      if (!prev) return prev;
      const filteredBeams = detachNoteheadsFromBeams(
        prev.beams ?? [],
        groupIdSet,
        prev.systems,
        prev.noteheads,
        [stemSide]
      );
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!groupIdSet.has(nh.id)) return nh;
        const nhG = getSystemGeometryAtX(sys, nh.x).lineGap;
        const sx = getNoteheadStemX(nh, stemSide, nhG);
        const t = (sx - newBeam.startX) / spanX;
        const lineY = newBeam.startY + (newBeam.endY - newBeam.startY) * t;
        const len = Math.max(Math.round(nhG * 1.5), Math.round(Math.abs(lineY - nh.y)));
        const isBoth = nh.stemDirection === 'both' && getSystemVoiceCount(sys) >= 2;
        const merged: GuidedNotehead =
          stemSide === 'up'
            ? {
                ...nh,
                fill: 'filled',
                stemDirection: isBoth ? 'both' : 'up',
                stemLength: len,
                beamLevel: beamInputPreset.beamLevel,
              }
            : isBoth
              ? {
                  ...nh,
                  fill: 'filled',
                  downStemLength: len,
                  downBeamLevel: beamInputPreset.beamLevel,
                }
              : {
                  ...nh,
                  fill: 'filled',
                  stemDirection: 'down',
                  stemLength: len,
                  beamLevel: beamInputPreset.beamLevel,
                };
        const nt = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return {
          ...merged,
          noteType: nt,
          durationBeats: noteTypeToBeats(nt, merged.dots),
        };
      });
      const reconciled = reconcileBeamsAndNoteheads(
        rawUpdated,
        [...filteredBeams, newBeam],
        prev.systems,
        prev.clefs,
        prev.keyFifths,
        prev.keyBoxes
      );
      return {
        ...prev,
        ...reconciled,
      };
    });

    setPendingBeamStartNoteId(null);
    setSelectedNoteheadIds([]);
    setAnchorNoteheadId(null);
    setSelectedBeamIds([newBeam.id]);
    setAnchorBeamId(newBeam.id);
  };

  const applyNotationRuleBeaming = () => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const res = autoBeamFlaggedNotesByRules({
        systems: prev.systems,
        barlines: prev.barlines,
        noteheads: prev.noteheads,
        beams: prev.beams ?? [],
        rests: prev.rests ?? [],
        timeSignature: prev.timeSignature,
        timeSignatures: prev.timeSignatures,
        clefs: prev.clefs,
        keyFifths: prev.keyFifths,
        keyBoxes: prev.keyBoxes,
      });
      return {
        ...prev,
        ...res,
      };
    });
  };

  const updateSelectedBeamsLevel = (beamLevel: 1 | 2) => {
    if (!session || selectedBeamIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedBeamIds);
    setSession((prev) => {
      if (!prev) return prev;
      const upIds = new Set<string>();
      const downIds = new Set<string>();
      const nextBeams = (prev.beams ?? []).map((bm) => {
        if (!sel.has(bm.id)) return bm;
        bm.noteIds.forEach((id) => (bm.stemSide === 'up' ? upIds.add(id) : downIds.add(id)));
        return { ...bm, beamLevel };
      });
      const rawUpdated = prev.noteheads.map((nh) => {
        if (!upIds.has(nh.id) && !downIds.has(nh.id)) return nh;
        let merged = { ...nh };
        if (upIds.has(nh.id)) merged.beamLevel = beamLevel;
        if (downIds.has(nh.id)) {
          if (merged.stemDirection === 'both') merged.downBeamLevel = beamLevel;
          else merged.beamLevel = beamLevel;
        }
        const nt = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return { ...merged, noteType: nt, durationBeats: noteTypeToBeats(nt, merged.dots) };
      });
      return {
        ...prev,
        beams: nextBeams,
        noteheads: recomputeGuidedNoteheads(
          rawUpdated,
          prev.systems,
          prev.clefs,
          prev.keyFifths,
          prev.keyBoxes
        ),
      };
    });
  };

  const flipSelectedBeamsSide = (stemSide: 'up' | 'down') => {
    if (!session || selectedBeamIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedBeamIds);
    setSession((prev) => {
      if (!prev) return prev;
      const noteMap = new Map(prev.noteheads.map((n) => [n.id, n]));
      const noteUpdates = new Map<string, Partial<GuidedNotehead>>();

      const nextBeams = (prev.beams ?? []).map((bm) => {
        if (!sel.has(bm.id) || bm.stemSide === stemSide) return bm;
        const sys = prev.systems.find((s) => s.id === bm.systemId);
        const group = bm.noteIds
          .map((id) => noteMap.get(id))
          .filter((n): n is GuidedNotehead => Boolean(n))
          .sort((a, b) => a.x - b.x);
        if (!sys || group.length < 2) return { ...bm, stemSide };
        const g = getSystemGeometryAtX(sys, group[0].x).lineGap;
        const lastG = getSystemGeometryAtX(sys, group[group.length - 1].x).lineGap;
        const startX = Math.round(getNoteheadStemX(group[0], stemSide, g));
        const endX = Math.round(getNoteheadStemX(group[group.length - 1], stemSide, lastG));
        const offset = Math.round(g * (bm.beamLevel === 2 ? 3.2 : 3.0));
        let startY =
          stemSide === 'up'
            ? Math.round(group[0].y - offset)
            : Math.round(group[0].y + offset);
        let endY =
          stemSide === 'up'
            ? Math.round(group[group.length - 1].y - offset)
            : Math.round(group[group.length - 1].y + offset);
        const spanX = Math.max(1, endX - startX);
        for (const nh of group) {
          const sx = getNoteheadStemX(nh, stemSide, getSystemGeometryAtX(sys, nh.x).lineGap);
          const lineY = startY + ((endY - startY) * (sx - startX)) / spanX;
          if (stemSide === 'up' && lineY > nh.y - g * 1.9) {
            const shift = Math.ceil(lineY - (nh.y - g * 1.9));
            startY -= shift;
            endY -= shift;
          } else if (stemSide === 'down' && lineY < nh.y + g * 1.9) {
            const shift = Math.ceil(nh.y + g * 1.9 - lineY);
            startY += shift;
            endY += shift;
          }
        }
        for (const nh of group) {
          const sx = getNoteheadStemX(nh, stemSide, getSystemGeometryAtX(sys, nh.x).lineGap);
          const lineY = startY + ((endY - startY) * (sx - startX)) / spanX;
          const len = Math.max(Math.round(g * 1.5), Math.round(Math.abs(lineY - nh.y)));
          const allowBoth = nh.stemDirection === 'both' && getSystemVoiceCount(sys) >= 2;
          noteUpdates.set(nh.id, {
            stemDirection: allowBoth ? 'both' : stemSide,
            ...(stemSide === 'up'
              ? { stemLength: len, beamLevel: bm.beamLevel }
              : allowBoth
                ? { downStemLength: len, downBeamLevel: bm.beamLevel }
                : { stemLength: len, beamLevel: bm.beamLevel }),
          });
        }
        return { ...bm, stemSide, startX, startY, endX, endY };
      });

      const rawUpdated = prev.noteheads.map((nh) => {
        const upd = noteUpdates.get(nh.id);
        if (!upd) return nh;
        const merged = { ...nh, ...upd };
        const nt = deriveNoteType(merged.fill, merged.stemDirection, merged.beamLevel);
        return { ...merged, noteType: nt, durationBeats: noteTypeToBeats(nt, merged.dots) };
      });
      return {
        ...prev,
        beams: nextBeams,
        noteheads: recomputeGuidedNoteheads(
          rawUpdated,
          prev.systems,
          prev.clefs,
          prev.keyFifths,
          prev.keyBoxes
        ),
      };
    });
  };

  const detachSelectedNoteheadsFromBeams = () => {
    if (!session || selectedNoteheadIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedNoteheadIds);
    setSession((prev) => {
      if (!prev) return prev;
      const nextBeams = detachNoteheadsFromBeams(
        prev.beams ?? [],
        sel,
        prev.systems,
        prev.noteheads
      );
      return {
        ...prev,
        beams: nextBeams,
        noteheads: recomputeGuidedNoteheads(
          prev.noteheads,
          prev.systems,
          prev.clefs,
          prev.keyFifths,
          prev.keyBoxes
        ),
      };
    });
  };

  const removeSelectedBeams = () => {
    if (!session || selectedBeamIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedBeamIds);
    const remaining = (session.beams ?? []).filter((bm) => !sel.has(bm.id));
    setSession((prev) => (prev ? { ...prev, beams: remaining } : prev));
    const nextId = pickNextIdAfterRemoval(
      orderedBeamIds,
      sel,
      selectedBeamIds[selectedBeamIds.length - 1] ?? anchorBeamId
    );
    setSelectedBeamIds(nextId ? [nextId] : []);
    setAnchorBeamId(nextId);
    const nextBeam = nextId ? remaining.find((bm) => bm.id === nextId) : null;
    if (nextBeam) {
      focusPoint((nextBeam.startX + nextBeam.endX) / 2, (nextBeam.startY + nextBeam.endY) / 2);
    }
  };

  const handleAddArcBetween = (startNoteId: string, endNoteId?: string | null) => {
    if (!session || isCurrentLocked) return;
    const nhA = session.noteheads.find((n) => n.id === startNoteId);
    if (!nhA) return;
    const nhB = endNoteId
      ? session.noteheads.find((n) => n.id === endNoteId && n.systemId === nhA.systemId) ?? null
      : findNextArcTargetNote(nhA, session.systems, session.noteheads);
    if (!nhB || nhB.id === nhA.id) return;

    const [startNh, endNh] = nhA.x <= nhB.x ? [nhA, nhB] : [nhB, nhA];
    const sys = session.systems.find((s) => s.id === startNh.systemId);
    const sysNotes = sys ? session.noteheads.filter((n) => n.systemId === sys.id) : [];
    const isPolySys = sys ? isSystemPolyphonicNotes(sys, sysNotes) : false;
    const vStart = getNoteheadVoice(startNh);
    const vEnd = getNoteheadVoice(endNh);
    const resolvedVoice: VoiceAssignment =
      vStart === 2 && vEnd === 2
        ? 2
        : vStart === 1 && vEnd === 1
          ? 1
          : isPolySys && (vStart === 2 || vEnd === 2)
            ? 2
            : vStart;

    const kind: ArcKind =
      arcInputPreset.kind !== 'auto'
        ? arcInputPreset.kind
        : startNh.staffPos === endNh.staffPos &&
            (startNh.finalPitch?.alter ?? 0) === (endNh.finalPitch?.alter ?? 0)
          ? 'tie'
          : 'slur';
    const placement: ArcPlacement =
      arcInputPreset.placement !== 'auto'
        ? arcInputPreset.placement
        : isPolySys
          ? resolvedVoice === 2 ||
            (resolvedVoice === 1 &&
              startNh.stemDirection === 'down' &&
              endNh.stemDirection === 'down')
            ? 'below'
            : 'above'
          : startNh.stemDirection === 'down' && endNh.stemDirection === 'down'
            ? 'above'
            : startNh.stemDirection === 'up' && endNh.stemDirection === 'up'
              ? 'below'
              : startNh.staffPos >= 4 || endNh.staffPos >= 4
                ? 'above'
                : 'below';

    const existing = (session.arcs ?? []).find(
      (a) =>
        a.systemId === startNh.systemId &&
        a.startNoteId === startNh.id &&
        a.endNoteId === endNh.id &&
        a.placement === placement
    );
    if (existing) {
      setSelectedArcIds([existing.id]);
      setAnchorArcId(existing.id);
      return;
    }

    const startVoices = getNoteheadVoices(startNh);
    const endVoices = getNoteheadVoices(endNh);
    const sharedVoices = startVoices.filter((v) => endVoices.includes(v));
    const resolvedVoices: VoiceNumber[] =
      sharedVoices.length > 0
        ? sharedVoices
        : isPolySys && (vStart === 2 || vEnd === 2)
          ? ([2] as VoiceNumber[])
          : startVoices;
    const newArc: GuidedArc = {
      id: `arc-${Date.now()}`,
      systemId: startNh.systemId,
      kind,
      startNoteId: startNh.id,
      endNoteId: endNh.id,
      placement,
      archHeight: Math.min(28, Math.max(12, Math.round(Math.abs(endNh.x - startNh.x) * 0.16))),
      voice: voicesToLegacyVoice(resolvedVoices),
      voices: resolvedVoices,
    };
    commitDiscreteMutation();
    setSession((prev) =>
      prev ? { ...prev, arcs: [...(prev.arcs ?? []), newArc] } : prev
    );
    setPendingArcStartNoteId(null);
    setSelectedArcIds([newArc.id]);
    setAnchorArcId(newArc.id);
  };

  const toggleSelectedArcVoice = (v: VoiceNumber) => {
    if (!session || selectedArcIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedArcIds);
    const shouldAdd = !selectedArcs.every((a) => getArcVoices(a).includes(v));
    setSession((prev) =>
      prev
        ? {
            ...prev,
            arcs: (prev.arcs ?? []).map((arc) => {
              if (!sel.has(arc.id)) return arc;
              const sys = prev.systems.find((s) => s.id === arc.systemId);
              const cur = getArcVoices(arc);
              const rawNextVoices: VoiceNumber[] = shouldAdd
                ? (Array.from(new Set([...cur, v])).sort((a, b) => a - b) as VoiceNumber[])
                : cur.filter((cv) => cv !== v).length > 0
                  ? (cur.filter((cv) => cv !== v) as VoiceNumber[])
                  : cur;
              const nextVoices = clampVoicesForSystem(rawNextVoices, sys);
              return { ...arc, voices: nextVoices, voice: voicesToLegacyVoice(nextVoices) };
            }),
          }
        : prev
    );
  };

  const toggleSelectedRestVoice = (v: VoiceNumber) => {
    if (!session || selectedRestIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedRestIds);
    const shouldAdd = !selectedRests.every((r) => getRestVoices(r).includes(v));
    setSession((prev) =>
      prev
        ? {
            ...prev,
            rests: (prev.rests ?? []).map((r) => {
              if (!sel.has(r.id)) return r;
              const sys = prev.systems.find((s) => s.id === r.systemId);
              const cur = getRestVoices(r);
              const rawNextVoices: VoiceNumber[] = shouldAdd
                ? (Array.from(new Set([...cur, v])).sort((a, b) => a - b) as VoiceNumber[])
                : cur.filter((cv) => cv !== v).length > 0
                  ? (cur.filter((cv) => cv !== v) as VoiceNumber[])
                  : cur;
              const nextVoices = clampVoicesForSystem(rawNextVoices, sys);
              return { ...r, voices: nextVoices, voice: voicesToLegacyVoice(nextVoices) };
            }),
          }
        : prev
    );
  };

  const updateSelectedArcs = (
    patchOrFn: Partial<GuidedArc> | ((arc: GuidedArc) => Partial<GuidedArc>)
  ) => {
    if (!session || selectedArcIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedArcIds);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            arcs: (prev.arcs ?? []).map((arc) => {
              if (!sel.has(arc.id)) return arc;
              const patch = typeof patchOrFn === 'function' ? patchOrFn(arc) : patchOrFn;
              return { ...arc, ...patch };
            }),
          }
        : prev
    );
  };

  const removeSelectedArcs = () => {
    if (!session || selectedArcIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedArcIds);
    const remaining = (session.arcs ?? []).filter((a) => !sel.has(a.id));
    setSession((prev) => (prev ? { ...prev, arcs: remaining } : prev));
    const nextId = pickNextIdAfterRemoval(
      orderedArcIds,
      sel,
      selectedArcIds[selectedArcIds.length - 1] ?? anchorArcId
    );
    setSelectedArcIds(nextId ? [nextId] : []);
    setAnchorArcId(nextId);
    const nextArc = nextId ? remaining.find((a) => a.id === nextId) : null;
    if (nextArc) {
      const s = session.noteheads.find((n) => n.id === nextArc.startNoteId);
      const e = session.noteheads.find((n) => n.id === nextArc.endNoteId);
      if (s && e) focusPoint((s.x + e.x) / 2, (s.y + e.y) / 2);
      else if (s) focusPoint(s.x, s.y);
    }
  };

  const selectNeighborArc = (dir: -1 | 1) => {
    if (!session || orderedArcIds.length === 0) return;
    const list = session.arcs ?? [];
    const refId = selectedArcIds[selectedArcIds.length - 1] ?? anchorArcId;
    const idx = refId ? orderedArcIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedArcIds.length - 1
        : (idx + dir + orderedArcIds.length) % orderedArcIds.length;
    const nextId = orderedArcIds[nextIdx];
    setSelectedArcIds([nextId]);
    setAnchorArcId(nextId);
    const arc = list.find((a) => a.id === nextId);
    if (arc) {
      const s = session.noteheads.find((n) => n.id === arc.startNoteId);
      const e = session.noteheads.find((n) => n.id === arc.endNoteId);
      if (s && e) focusPoint((s.x + e.x) / 2, (s.y + e.y) / 2);
      else if (s) focusPoint(s.x, s.y);
    }
  };

  const selectNeighborHarmony = (dir: -1 | 1) => {
    if (!session || orderedHarmonyIds.length === 0) return;
    const list = session.harmonies ?? [];
    const idx = selectedHarmonyId ? orderedHarmonyIds.indexOf(selectedHarmonyId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedHarmonyIds.length - 1
        : (idx + dir + orderedHarmonyIds.length) % orderedHarmonyIds.length;
    const nextId = orderedHarmonyIds[nextIdx];
    setEditingHarmonyId(null);
    setHarmonyError(null);
    handleSelectHarmony(nextId);
    const harm = list.find((h) => h.id === nextId);
    if (harm) {
      focusPoint(harm.x + Math.max(24, harm.width) / 2, harm.y + harm.height / 2);
    }
  };

  const getHarmonyAnchorColumns = (systemId: string) => {
    const sys = session?.systems.find((s) => s.id === systemId);
    if (!session || !sys) return [];
    const sysNotes = session.noteheads
      .filter((n) => n.systemId === systemId)
      .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id));
    const items =
      sysNotes.length > 0
        ? sysNotes.map((n) => ({ id: n.id, x: n.x, y: n.y }))
        : session.rests
            .filter((r) => r.systemId === systemId)
            .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id))
            .map((r) => ({ id: r.id, x: r.x, y: r.y }));
    const columns: { id: string; x: number; memberIds: Set<string> }[] = [];
    for (const item of items) {
      const g = getSystemGeometryAtX(sys, item.x).lineGap;
      const mergeTol = Math.max(4, Math.round(g * 0.45));
      const last = columns[columns.length - 1];
      if (last && item.x - last.x <= mergeTol) {
        last.memberIds.add(item.id);
      } else {
        columns.push({ id: item.id, x: item.x, memberIds: new Set([item.id]) });
      }
    }
    return columns;
  };

  const moveSelectedHarmonyToNeighborNote = (delta: -1 | 1) => {
    if (!session || !selectedHarmonyId || isCurrentLocked) return;
    const list = session.harmonies ?? [];
    const target = list.find((h) => h.id === selectedHarmonyId);
    if (!target) return;
    const sys = session.systems.find((s) => s.id === target.systemId);
    if (!sys) return;
    const columns = getHarmonyAnchorColumns(target.systemId);
    if (columns.length === 0) return;
    const cx = target.x + Math.max(24, target.width) / 2;
    let curIdx = target.anchorNoteId
      ? columns.findIndex((c) => c.memberIds.has(target.anchorNoteId!))
      : -1;
    if (curIdx < 0) {
      let bestDist = Infinity;
      columns.forEach((c, idx) => {
        const d = Math.abs(c.x - cx);
        if (d < bestDist) {
          bestDist = d;
          curIdx = idx;
        }
      });
    }
    const nextIdx = Math.max(0, Math.min(columns.length - 1, curIdx + delta));
    if (nextIdx === curIdx && target.anchorNoteId === columns[nextIdx].id) return;
    const nextAnchor = columns[nextIdx];
    const w = Math.max(24, target.width);
    const nextX = Math.round(
      Math.max(sys.leftX + 4, Math.min(sys.rightX - w - 4, nextAnchor.x - w / 2))
    );
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            harmonies: (prev.harmonies ?? [])
              .map((h) =>
                h.id === target.id
                  ? { ...h, x: nextX, anchorNoteId: nextAnchor.id }
                  : h
              )
              .sort((a, b) => a.x - b.x),
          }
        : prev
    );
    focusPoint(nextX + w / 2, target.y + target.height / 2);
  };

  const updateSelectedRests = (
    patchOrFn: Partial<GuidedRest> | ((r: GuidedRest) => Partial<GuidedRest>)
  ) => {
    if (!session || selectedRestIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedRestIds);
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rests: (prev.rests ?? []).map((r) => {
          if (!sel.has(r.id)) return r;
          const patch = typeof patchOrFn === 'function' ? patchOrFn(r) : patchOrFn;
          const merged = { ...r, ...patch };
          const sys = prev.systems.find((s) => s.id === merged.systemId);
          const g = sys ? getSystemGeometryAtX(sys, merged.x) : null;
          const nextY = g
            ? merged.restType === 'whole'
              ? Math.round(g.lines[1] + g.lineGap * 0.25)
              : merged.restType === 'half'
                ? Math.round(g.lines[2] - g.lineGap * 0.25)
                : Math.round(g.lines[2])
            : merged.y;
          return {
            ...merged,
            y: nextY,
            durationBeats: noteTypeToBeats(merged.restType, merged.dots),
          };
        }),
      };
    });
  };

  const removeSelectedRests = () => {
    if (!session || selectedRestIds.length === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    const sel = new Set(selectedRestIds);
    const remaining = (session.rests ?? []).filter((r) => !sel.has(r.id));
    setSession((prev) => (prev ? { ...prev, rests: remaining } : prev));
    const nextId = pickNextIdAfterRemoval(
      orderedRestIds,
      sel,
      selectedRestIds[selectedRestIds.length - 1] ?? anchorRestId
    );
    setSelectedRestIds(nextId ? [nextId] : []);
    setAnchorRestId(nextId);
    const nextRest = nextId ? remaining.find((r) => r.id === nextId) : null;
    if (nextRest) {
      focusPoint(nextRest.x, nextRest.y);
    }
  };

  const clearNoteheadsStems = (ids: Set<string>) => {
    if (!session || ids.size === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const cleared = prev.noteheads.map((nh) =>
        ids.has(nh.id)
          ? {
              ...nh,
              stemDirection: 'none' as StemDirection,
              stemLength: 0,
              beamLevel: 0 as const,
              downStemLength: undefined,
              downBeamLevel: undefined,
            }
          : nh
      );
      const nextBeams = detachNoteheadsFromBeams(
        prev.beams ?? [],
        ids,
        prev.systems,
        cleared
      );
      return {
        ...prev,
        beams: nextBeams,
        noteheads: recomputeGuidedNoteheads(
          cleared,
          prev.systems,
          prev.clefs,
          prev.keyFifths,
          prev.keyBoxes
        ),
      };
    });
  };

  const clearNoteheadsDots = (ids: Set<string>) => {
    if (!session || ids.size === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            noteheads: recomputeGuidedNoteheads(
              prev.noteheads.map((nh) => (ids.has(nh.id) ? { ...nh, dots: 0 as const } : nh)),
              prev.systems,
              prev.clefs,
              prev.keyFifths,
              prev.keyBoxes
            ),
          }
        : prev
    );
  };

  const clearNoteheadsAccidentals = (ids: Set<string>) => {
    if (!session || ids.size === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            noteheads: recomputeGuidedNoteheads(
              prev.noteheads.map((nh) =>
                ids.has(nh.id) ? { ...nh, localAccidental: 'none' as const } : nh
              ),
              prev.systems,
              prev.clefs,
              prev.keyFifths,
              prev.keyBoxes
            ),
          }
        : prev
    );
  };

  const selectedDeleteCount = useMemo(() => {
    if (!session || !omrStep) return 0;
    if (isHarmonyStep) return selectedHarmonyId ? 1 : 0;
    if (isLyricsStep) {
      return showLyricsSearchBands ? selectedLyricBandIds.length : selectedLyricId ? 1 : 0;
    }
    switch (omrStep) {
      case 1:
        return selectedSystemIds.length;
      case 2:
        return selectedBarlineIds.length;
      case 5: {
        const effMap = resolveEffectiveTimeSignaturesBySystem(
          session.systems,
          session.timeSignature,
          session.timeSignatures
        );
        return selectedTimeSignatureSystemIds.filter((sysId) => {
          const ts = effMap.get(sysId)?.source;
          return ts && !ts.cleared && ts.detectedBy !== 'inherited';
        }).length;
      }
      case 6:
        return selectedNoteheadIds.length;
      case 7:
        return selectedNoteheads.filter(
          (n) => n.stemDirection !== 'none' || n.beamLevel > 0 || (n.downBeamLevel ?? 0) > 0
        ).length;
      case 8:
        return selectedNoteheads.filter((n) => n.dots > 0).length;
      case 9:
        return selectedRestIds.length;
      case 10:
        return selectedArcIds.length;
      case 11:
        return selectedNoteheads.filter((n) => n.localAccidental !== 'none').length;
      case 12: {
        const effMap = resolveEffectiveTimeSignaturesBySystem(
          session.systems,
          session.timeSignature,
          session.timeSignatures
        );
        const tsDeleteCount = selectedTimeSignatureSystemIds.filter((sysId) => {
          const ts = effMap.get(sysId)?.source;
          return ts && !ts.cleared && ts.detectedBy !== 'inherited';
        }).length;
        const kbDeleteCount = selectedKeyBoxSystemIds.filter((sysId) =>
          session.keyBoxes.some((kb) => kb.systemId === sysId)
        ).length;
        return (
          selectedNoteheadIds.length +
          selectedRestIds.length +
          selectedArcIds.length +
          (selectedHarmonyId ? 1 : 0) +
          tsDeleteCount +
          kbDeleteCount
        );
      }
      default:
        return 0;
    }
  }, [
    isHarmonyStep,
    isLyricsStep,
    omrStep,
    selectedArcIds.length,
    selectedBarlineIds.length,
    selectedBeamIds.length,
    selectedHarmonyId,
    selectedKeyBoxSystemIds,
    selectedLyricBandIds.length,
    selectedLyricId,
    selectedNoteheadIds.length,
    selectedNoteheads,
    selectedRestIds.length,
    selectedSystemIds.length,
    selectedTimeSignatureSystemIds,
    session,
    showLyricsSearchBands,
  ]);

  const deleteSelectedLabel = useMemo(() => {
    const isEn = uiLanguage === 'en';
    if (isHarmonyStep) {
      return isEn ? 'Remove selected chord symbol' : 'Ausgewähltes Akkordsymbol entfernen';
    }
    if (isLyricsStep) {
      return showLyricsSearchBands
        ? selectedLyricBandIds.length > 1
          ? isEn
            ? 'Remove selected lyric bands'
            : 'Ausgewählte Textbereiche entfernen'
          : isEn
            ? 'Remove selected lyric band'
            : 'Ausgewählten Textbereich entfernen'
        : isEn
          ? 'Remove selected syllable'
          : 'Ausgewählte Silbe entfernen';
    }
    switch (omrStep) {
      case 1:
        return isEn ? 'Remove selected staff(s)' : 'Ausgewählte Notenzeile(n) entfernen';
      case 2:
        return isEn ? 'Remove selected barline(s)' : 'Ausgewählte Taktstrich(e) entfernen';
      case 4:
        return isEn ? 'Remove selected key signature box(es)' : 'Ausgewählte Tonart-Rahmen entfernen';
      case 5:
        return isEn ? 'Remove selected time signature(s)' : 'Ausgewählte Taktangabe(n) entfernen';
      case 6:
        return isEn ? 'Remove selected note(s)' : 'Ausgewählte Note(n) entfernen';
      case 7:
        return isEn
          ? 'Remove stems from selected notes'
          : 'Notenhälse der ausgewählten Noten entfernen';
      case 8:
        return isEn
          ? 'Remove dots from selected notes'
          : 'Punktierung der ausgewählten Noten entfernen';
      case 9:
        return isEn ? 'Remove selected rest(s)' : 'Ausgewählte Pause(n) entfernen';
      case 10:
        return isEn ? 'Remove selected arc(s)' : 'Ausgewählte(n) Bögen entfernen';
      case 11:
        return isEn
          ? 'Remove local accidental from selected notes'
          : 'Lokales Vorzeichen der ausgewählten Noten entfernen';
      case 12:
        return selectedHarmonyId
          ? isEn
            ? 'Remove selected chord symbol'
            : 'Ausgewähltes Akkordsymbol entfernen'
          : selectedArcIds.length > 0
            ? isEn
              ? 'Remove selected arc(s)'
              : 'Ausgewählte(n) Bögen entfernen'
            : isEn
              ? 'Remove selected items'
              : 'Ausgewählte Elemente entfernen';
      default:
        return isEn ? 'Remove selected items' : 'Ausgewählte Elemente entfernen';
    }
  }, [
    isHarmonyStep,
    isLyricsStep,
    omrStep,
    selectedArcIds.length,
    selectedHarmonyId,
    selectedLyricBandIds.length,
    showLyricsSearchBands,
    uiLanguage,
  ]);

  const clearTimeSignaturesForSystems = (sysIds: Set<string>) => {
    if (!session || sysIds.size === 0 || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const effMap = resolveEffectiveTimeSignaturesBySystem(
        prev.systems,
        prev.timeSignature,
        prev.timeSignatures
      );
      const rawBySys = new Map<string, GuidedTimeSignature>();
      for (const item of prev.timeSignatures ?? []) {
        if (item.systemId) rawBySys.set(item.systemId, item);
      }
      const nextList: GuidedTimeSignature[] = prev.systems.map((sys) => {
        const eff = effMap.get(sys.id);
        const cur: GuidedTimeSignature =
          rawBySys.get(sys.id) ??
          (eff ? { ...eff.source, beats: eff.beats, beatType: eff.beatType } : prev.timeSignature);
        return sysIds.has(sys.id)
          ? { ...cur, systemId: sys.id, cleared: true }
          : { ...cur, systemId: sys.id };
      });
      const firstActive =
        nextList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ??
        nextList[0] ?? { ...prev.timeSignature, cleared: true };
      return {
        ...prev,
        timeSignatures: nextList,
        timeSignature: firstActive,
      };
    });
    setSelectedTimeSignatureSystemIds((prev) => prev.filter((id) => !sysIds.has(id)));
    if (anchorTimeSignatureSystemId && sysIds.has(anchorTimeSignatureSystemId)) {
      setAnchorTimeSignatureSystemId(null);
    }
  };

  const handleDeleteSelected = () => {
    if (!session || isCurrentLocked || !omrStep) return;
    if (isHarmonyStep) {
      if (!selectedHarmonyId) return;
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              harmonies: (prev.harmonies ?? []).filter((h) => h.id !== selectedHarmonyId),
            }
          : prev
      );
      setSelectedHarmonyId(null);
      setEditingHarmonyId(null);
      setHarmonyEditText('');
      return;
    }
    if (isLyricsStep) {
      if (showLyricsSearchBands) {
        if (selectedLyricBandIds.length === 0) return;
        const removeIds = new Set(selectedLyricBandIds);
        commitDiscreteMutation();
        setSession((prev) => {
          if (!prev) return prev;
          const nextBands: Record<string, LyricSearchBand> = {};
          for (const [k, v] of Object.entries(prev.lyricSearchBands ?? {})) {
            if (!removeIds.has(k)) nextBands[k] = v;
          }
          return {
            ...prev,
            systems: prev.systems.map((s) =>
              removeIds.has(s.id) ? { ...s, lyricsEnabled: false } : s
            ),
            lyricSearchBands: nextBands,
          };
        });
        setSelectedLyricBandIds([]);
        setAnchorLyricBandId(null);
        return;
      }
      if (!selectedLyricId) return;
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              lyrics: (prev.lyrics ?? []).filter((ly) => ly.id !== selectedLyricId),
            }
          : prev
      );
      setSelectedLyricId(null);
      setEditingLyricCell(null);
      return;
    }
    switch (omrStep) {
      case 1:
        removeSelectedSystems();
        break;
      case 2:
        removeSelectedBarlines();
        break;
      case 5:
        clearTimeSignaturesForSystems(new Set(selectedTimeSignatureSystemIds));
        break;
      case 6:
        removeSelectedNoteheads();
        break;
      case 7: {
        const ids = new Set(
          selectedNoteheads
            .filter(
              (n) => n.stemDirection !== 'none' || n.beamLevel > 0 || (n.downBeamLevel ?? 0) > 0
            )
            .map((n) => n.id)
        );
        clearNoteheadsStems(ids);
        break;
      }
      case 8: {
        const ids = new Set(selectedNoteheads.filter((n) => n.dots > 0).map((n) => n.id));
        clearNoteheadsDots(ids);
        break;
      }
      case 9:
        removeSelectedRests();
        break;
      case 10:
        removeSelectedArcs();
        break;
      case 11: {
        const ids = new Set(
          selectedNoteheads.filter((n) => n.localAccidental !== 'none').map((n) => n.id)
        );
        clearNoteheadsAccidentals(ids);
        break;
      }
      case 12: {
        if (selectedNoteheadIds.length > 0 || selectedRestIds.length > 0) {
          commitDiscreteMutation();
          const nhSel = new Set(selectedNoteheadIds);
          const rSel = new Set(selectedRestIds);
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  noteheads: prev.noteheads.filter((n) => !nhSel.has(n.id)),
                  beams: (prev.beams ?? [])
                    .map((bm) => ({ ...bm, noteIds: bm.noteIds.filter((id) => !nhSel.has(id)) }))
                    .filter((bm) => bm.noteIds.length >= 2),
                  arcs: (prev.arcs ?? []).filter(
                    (a) => !nhSel.has(a.startNoteId) && !nhSel.has(a.endNoteId)
                  ),
                  rests: (prev.rests ?? []).filter((r) => !rSel.has(r.id)),
                }
              : prev
          );
          setSelectedNoteheadIds([]);
          setAnchorNoteheadId(null);
          setSelectedRestIds([]);
          setAnchorRestId(null);
        }
        if (selectedArcIds.length > 0) {
          removeSelectedArcs();
        }
        if (selectedHarmonyId) {
          commitDiscreteMutation();
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  harmonies: (prev.harmonies ?? []).filter((h) => h.id !== selectedHarmonyId),
                }
              : prev
          );
          setSelectedHarmonyId(null);
          setEditingHarmonyId(null);
          setHarmonyEditText('');
        }
        if (selectedTimeSignatureSystemIds.length > 0) {
          clearTimeSignaturesForSystems(new Set(selectedTimeSignatureSystemIds));
        }
        if (selectedKeyBoxSystemIds.length > 0) {
          const kbSel = new Set(selectedKeyBoxSystemIds);
          const hasAnyBox = session.keyBoxes.some((kb) => kbSel.has(kb.systemId));
          if (hasAnyBox) {
            commitDiscreteMutation();
            setSession((prev) => {
              if (!prev) return prev;
              const nextKeyBoxes = prev.keyBoxes.filter((kb) => !kbSel.has(kb.systemId));
              const firstSysId = prev.systems[0]?.id;
              const nextGlobalFifths =
                nextKeyBoxes.length === 0 || (firstSysId && kbSel.has(firstSysId))
                  ? 0
                  : firstSysId
                    ? getSystemKeyFifths(firstSysId, nextKeyBoxes, 0)
                    : 0;
              return {
                ...prev,
                keyFifths: nextGlobalFifths,
                keyBoxes: nextKeyBoxes,
                noteheads: recomputeGuidedNoteheads(
                  prev.noteheads,
                  prev.systems,
                  prev.clefs,
                  nextGlobalFifths,
                  nextKeyBoxes
                ),
              };
            });
            setSelectedKeyBoxSystemIds([]);
            setAnchorKeyBoxSystemId(null);
          }
        }
        break;
      }
    }
  };

  const handleEraseElement = (target: EraseTarget) => {
    if (!session || isCurrentLocked) return;
    if (target.kind === 'system') {
      commitDiscreteMutation();
      const remaining = normalizeAccoladeSystems(
        session.systems.filter((s) => s.id !== target.id)
      );
      setSession((prev) =>
        prev
          ? {
              ...prev,
              systems: remaining,
              barlines: prev.barlines.filter((b) => b.systemId !== target.id),
              noteheads: prev.noteheads.filter((n) => n.systemId !== target.id),
              beams: (prev.beams ?? []).filter((bm) => bm.systemId !== target.id),
              rests: (prev.rests ?? []).filter((r) => r.systemId !== target.id),
              arcs: (prev.arcs ?? []).filter((a) => a.systemId !== target.id),
              clefs: prev.clefs.filter((c) => c.systemId !== target.id),
              timeSignatures: prev.timeSignatures?.filter(
                (ts) => !ts.systemId || ts.systemId !== target.id
              ),
              harmonies: (prev.harmonies ?? []).filter((h) => h.systemId !== target.id),
              lyrics: (prev.lyrics ?? []).filter((ly) => ly.systemId !== target.id),
            }
          : prev
      );
      setSelectedSystemIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorSystemId === target.id) setAnchorSystemId(null);
      return;
    }
    if (target.kind === 'lyric') {
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? { ...prev, lyrics: (prev.lyrics ?? []).filter((ly) => ly.id !== target.id) }
          : prev
      );
      if (selectedLyricId === target.id) setSelectedLyricId(null);
      return;
    }
    if (target.kind === 'keybox') {
      commitDiscreteMutation();
      setSession((prev) => {
        if (!prev) return prev;
        const nextKeyBoxes = prev.keyBoxes.filter((kb) => kb.systemId !== target.id);
        const firstSysId = prev.systems[0]?.id;
        const nextGlobalFifths =
          nextKeyBoxes.length === 0 || firstSysId === target.id
            ? 0
            : firstSysId
              ? getSystemKeyFifths(firstSysId, nextKeyBoxes, 0)
              : 0;
        return {
          ...prev,
          keyFifths: nextGlobalFifths,
          keyBoxes: nextKeyBoxes,
          noteheads: recomputeGuidedNoteheads(
            prev.noteheads,
            prev.systems,
            prev.clefs,
            nextGlobalFifths,
            nextKeyBoxes
          ),
        };
      });
      setSelectedKeyBoxSystemIds((prev) => prev.filter((id) => id !== target.id));
      return;
    }
    if (target.kind === 'timesig') {
      clearTimeSignaturesForSystems(new Set([target.id]));
      return;
    }
    if (target.kind === 'barline') {
      commitDiscreteMutation();
      setSession((prev) =>
        prev ? { ...prev, barlines: prev.barlines.filter((b) => b.id !== target.id) } : prev
      );
      setSelectedBarlineIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorBarlineId === target.id) setAnchorBarlineId(null);
      return;
    }
    if (target.kind === 'beam') {
      commitDiscreteMutation();
      setSession((prev) =>
        prev ? { ...prev, beams: (prev.beams ?? []).filter((bm) => bm.id !== target.id) } : prev
      );
      setSelectedBeamIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorBeamId === target.id) setAnchorBeamId(null);
      return;
    }
    if (target.kind === 'arc') {
      commitDiscreteMutation();
      setSession((prev) =>
        prev ? { ...prev, arcs: (prev.arcs ?? []).filter((a) => a.id !== target.id) } : prev
      );
      setSelectedArcIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorArcId === target.id) setAnchorArcId(null);
      return;
    }
    if (target.kind === 'rest') {
      commitDiscreteMutation();
      setSession((prev) =>
        prev ? { ...prev, rests: (prev.rests ?? []).filter((r) => r.id !== target.id) } : prev
      );
      setSelectedRestIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorRestId === target.id) setAnchorRestId(null);
      return;
    }
    if (target.kind === 'notehead') {
      if (omrStep === 11) {
        clearNoteheadsAccidentals(new Set([target.id]));
        return;
      }
      if (omrStep === 8) {
        clearNoteheadsDots(new Set([target.id]));
        return;
      }
      if (omrStep === 7) {
        clearNoteheadsStems(new Set([target.id]));
        return;
      }
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              noteheads: prev.noteheads.filter((n) => n.id !== target.id),
              beams: (prev.beams ?? [])
                .map((bm) => ({ ...bm, noteIds: bm.noteIds.filter((id) => id !== target.id) }))
                .filter((bm) => bm.noteIds.length >= 2),
              arcs: (prev.arcs ?? []).filter(
                (a) => a.startNoteId !== target.id && a.endNoteId !== target.id
              ),
            }
          : prev
      );
      setSelectedNoteheadIds((prev) => prev.filter((id) => id !== target.id));
      if (anchorNoteheadId === target.id) setAnchorNoteheadId(null);
    }
  };

  const selectNeighborRest = (dir: -1 | 1) => {
    if (!session || orderedRestIds.length === 0) return;
    const list = session.rests ?? [];
    const refId = selectedRestIds[selectedRestIds.length - 1] ?? anchorRestId;
    const idx = refId ? orderedRestIds.indexOf(refId) : -1;
    const nextIdx =
      idx < 0
        ? dir > 0
          ? 0
          : orderedRestIds.length - 1
        : (idx + dir + orderedRestIds.length) % orderedRestIds.length;
    const nextId = orderedRestIds[nextIdx];
    setSelectedRestIds([nextId]);
    setAnchorRestId(nextId);
    const r = list.find((item) => item.id === nextId);
    if (r) focusPoint(r.x, r.y);
  };

  const updateClefs = (clef: ClefType, targetSystemIds?: string[]) => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    const targetSet =
      targetSystemIds && targetSystemIds.length > 0 ? new Set(targetSystemIds) : null;
    setSession((prev) => {
      if (!prev) return prev;
      const existingBySys = new Map(prev.clefs.map((c) => [c.systemId, c]));
      const nextClefs: GuidedClefItem[] = [];
      for (const sys of prev.systems) {
        const existing = existingBySys.get(sys.id);
        const shouldUpdate = !targetSet || targetSet.has(sys.id);
        if (shouldUpdate) {
          if (existing) {
            nextClefs.push({ ...existing, clef });
          } else {
            const g = getSystemGeometryAtX(sys, sys.leftX);
            nextClefs.push({
              systemId: sys.id,
              clef,
              x: Math.round(sys.leftX + Math.max(12, g.lineGap * 0.8)),
              yTop: Math.round(g.topY - g.lineGap * 0.8),
              yBottom: Math.round(g.bottomY + g.lineGap * 0.8),
            });
          }
        } else if (existing) {
          nextClefs.push(existing);
        }
      }
      for (const existing of prev.clefs) {
        if (!prev.systems.some((sys) => sys.id === existing.systemId)) {
          nextClefs.push(existing);
        }
      }
      return {
        ...prev,
        clefs: nextClefs,
        noteheads: recomputeGuidedNoteheads(
          prev.noteheads,
          prev.systems,
          nextClefs,
          prev.keyFifths,
          prev.keyBoxes
        ),
      };
    });
  };

  const updateClefForSystem = (systemId: string, clef: ClefType) => {
    updateClefs(clef, [systemId]);
  };

  const updateKeyFifths = (keyFifths: number, targetSystemIds?: string[]) => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    const clamped = Math.max(-7, Math.min(7, keyFifths));
    const targetSet =
      targetSystemIds && targetSystemIds.length > 0 ? new Set(targetSystemIds) : null;
    setSession((prev) => {
      if (!prev) return prev;
      const existingBySys = new Map(prev.keyBoxes.map((kb) => [kb.systemId, kb]));
      const nextKeyBoxes = prev.systems.flatMap((sys) => {
        const existing = existingBySys.get(sys.id);
        const shouldUpdate = !targetSet || targetSet.has(sys.id);
        if (!existing && targetSet && !shouldUpdate) {
          return [];
        }
        const nextFifths = shouldUpdate
          ? clamped
          : existing && typeof existing.fifths === 'number'
            ? existing.fifths
            : 0;
        const g = getSystemGeometryAtX(sys, sys.leftX);
        const firstBarX =
          prev.barlines
            .filter((b) => b.systemId === sys.id && b.x > sys.leftX + g.lineGap * 3)
            .sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
        const oneAccSpan = Math.round(g.lineGap * 1.4);
        const absNew = Math.abs(nextFifths);
        const minSpanForNew =
          absNew === 0
            ? Math.max(8, Math.round(oneAccSpan / 2))
            : Math.round(Math.max(oneAccSpan, absNew * g.lineGap * 0.85 + g.lineGap * 0.35));

        if (existing) {
          if (!shouldUpdate) {
            return [{ ...existing, fifths: nextFifths }];
          }
          const prevAbs = Math.abs(existing.fifths ?? prev.keyFifths);
          let nextEndX = existing.endX;
          if (absNew === 0) {
            nextEndX = existing.x + minSpanForNew;
          } else if (absNew > prevAbs) {
            nextEndX = Math.min(firstBarX - 2, Math.max(existing.endX, existing.x + minSpanForNew));
          } else if (absNew < prevAbs) {
            nextEndX = Math.min(firstBarX - 2, existing.x + minSpanForNew);
          }
          return [
            {
              ...existing,
              fifths: nextFifths,
              endX:
                absNew === 0
                  ? Math.max(existing.x + 8, nextEndX)
                  : Math.max(existing.x + Math.round(g.lineGap * 1.1), nextEndX),
            },
          ];
        }
        const startX = Math.round(sys.leftX + g.lineGap * 2.8);
        return [
          {
            systemId: sys.id,
            fifths: nextFifths,
            x: startX,
            endX: Math.min(firstBarX - 2, startX + minSpanForNew),
            yTop: Math.round(g.topY - g.lineGap * 0.5),
            yBottom: Math.round(g.bottomY + g.lineGap * 0.5),
          },
        ];
      });
      const firstSysId = prev.systems[0]?.id;
      const nextGlobalFifths = targetSet
        ? firstSysId
          ? getSystemKeyFifths(firstSysId, nextKeyBoxes, 0)
          : clamped
        : clamped;
      return {
        ...prev,
        keyFifths: nextGlobalFifths,
        keyBoxes: nextKeyBoxes,
        noteheads: recomputeGuidedNoteheads(
          prev.noteheads,
          prev.systems,
          prev.clefs,
          nextGlobalFifths,
          nextKeyBoxes
        ),
      };
    });
  };

  const updateKeyFifthsForSystem = (systemId: string, keyFifths: number) => {
    updateKeyFifths(keyFifths, [systemId]);
  };

  const handleAddKeyBoxForSystem = (systemId: string) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    const sys = cur.systems.find((s) => s.id === systemId);
    if (!sys) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      if (prev.keyBoxes.some((kb) => kb.systemId === systemId)) return prev;
      const g = getSystemGeometryAtX(sys, sys.leftX);
      const clef = prev.clefs.find((c) => c.systemId === systemId);
      const startX = clef
        ? Math.round(clef.x + (clef.width ?? g.lineGap * 2.2) + 4)
        : Math.round(sys.leftX + g.lineGap * 2.8);
      const span = Math.max(8, Math.round((g.lineGap * 1.4) / 2));
      const newBox = {
        systemId,
        fifths: 0,
        x: startX,
        endX: startX + span,
        yTop: Math.round(g.topY - g.lineGap * 0.5),
        yBottom: Math.round(g.bottomY + g.lineGap * 0.5),
      };
      const nextKeyBoxes = [...prev.keyBoxes, newBox];
      const firstSysId = prev.systems[0]?.id;
      const nextGlobalFifths =
        firstSysId === systemId
          ? 0
          : firstSysId
            ? getSystemKeyFifths(firstSysId, nextKeyBoxes, prev.keyFifths)
            : prev.keyFifths;
      return {
        ...prev,
        keyFifths: nextGlobalFifths,
        keyBoxes: nextKeyBoxes,
        noteheads: recomputeGuidedNoteheads(
          prev.noteheads,
          prev.systems,
          prev.clefs,
          nextGlobalFifths,
          nextKeyBoxes
        ),
      };
    });
    setSelectedKeyBoxSystemIds([systemId]);
  };

  const updateTimeSignatures = (
    patch: { beats?: number; beatType?: number },
    targetSystemIds?: string[]
  ) => {
    if (!session || isCurrentLocked) return;
    commitDiscreteMutation();
    const targetSet =
      targetSystemIds && targetSystemIds.length > 0 ? new Set(targetSystemIds) : null;
    setSession((prev) => {
      if (!prev) return prev;
      const effMap = resolveEffectiveTimeSignaturesBySystem(
        prev.systems,
        prev.timeSignature,
        prev.timeSignatures
      );
      const existingBySys = new Map<string, GuidedTimeSignature>();
      if (prev.timeSignatures && prev.timeSignatures.length > 0) {
        prev.timeSignatures.forEach((ts, idx) => {
          const sId = ts.systemId ?? prev.systems[idx]?.id ?? prev.systems[0]?.id;
          if (sId) existingBySys.set(sId, ts);
        });
      } else if (prev.systems[0]) {
        existingBySys.set(prev.systems[0].id, {
          ...prev.timeSignature,
          systemId: prev.systems[0].id,
        });
      }

      const nextList: GuidedTimeSignature[] = prev.systems.map((sys, idx) => {
        const effEntry = effMap.get(sys.id);
        const eff: GuidedTimeSignature = effEntry
          ? {
              ...effEntry.source,
              beats: effEntry.beats,
              beatType: effEntry.beatType,
              systemId: sys.id,
            }
          : { ...prev.timeSignature, systemId: sys.id };
        const raw = existingBySys.get(sys.id);
        const g = getSystemGeometryAtX(sys, sys.leftX);
        const kb = prev.keyBoxes.find((k) => k.systemId === sys.id);
        const clef = prev.clefs.find((c) => c.systemId === sys.id);
        const fallbackX = Math.round(
          kb
            ? kb.endX + g.lineGap * 1.4
            : clef
              ? clef.x + g.lineGap * 2.6
              : sys.leftX + g.lineGap * 3.4
        );
        const baseX = raw?.x ?? eff.x ?? fallbackX;
        const xg = getSystemGeometryAtX(sys, baseX);
        const baseTop = raw?.yTop ?? Math.round(xg.topY - xg.lineGap * 0.35);
        const baseBot = raw?.yBottom ?? Math.round(xg.bottomY + xg.lineGap * 0.35);

        if (!targetSet) {
          const wasInherited = (raw?.detectedBy ?? eff.detectedBy) === 'inherited' && idx > 0;
          const wasCleared = Boolean(raw ? raw.cleared : eff.cleared);
          return {
            systemId: sys.id,
            beats: patch.beats ?? eff.beats,
            beatType: patch.beatType ?? eff.beatType,
            x: baseX,
            yTop: baseTop,
            yBottom: baseBot,
            detectedBy: wasInherited
              ? 'inherited'
              : wasCleared
                ? (raw?.detectedBy ?? eff.detectedBy)
                : 'manual',
            cleared: wasCleared,
          };
        }
        if (targetSet.has(sys.id)) {
          return {
            systemId: sys.id,
            beats: patch.beats ?? eff.beats,
            beatType: patch.beatType ?? eff.beatType,
            x: baseX,
            yTop: baseTop,
            yBottom: baseBot,
            detectedBy: 'manual',
            cleared: false,
          };
        }
        return raw ? { ...raw, systemId: sys.id } : { ...eff, systemId: sys.id };
      });

      const fallbackPrimary =
        nextList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ??
        nextList[0] ??
        prev.timeSignature;
      const resolvedMap = resolveEffectiveTimeSignaturesBySystem(
        prev.systems,
        fallbackPrimary,
        nextList
      );
      const syncedList = nextList.map((item) => {
        if (item.detectedBy === 'inherited' && item.systemId) {
          const r = resolvedMap.get(item.systemId);
          return r ? { ...item, beats: r.beats, beatType: r.beatType } : item;
        }
        return item;
      });
      const firstActive =
        syncedList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ??
        syncedList[0] ??
        prev.timeSignature;
      return {
        ...prev,
        timeSignature: firstActive,
        timeSignatures: syncedList,
      };
    });
  };

  const handleAddTimeSignatureForSystem = (systemId: string, x?: number) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    const sys = cur.systems.find((s) => s.id === systemId);
    if (!sys) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const existingBySys = new Map<string, GuidedTimeSignature>();
      if (prev.timeSignatures && prev.timeSignatures.length > 0) {
        prev.timeSignatures.forEach((ts, idx) => {
          const sId = ts.systemId ?? prev.systems[idx]?.id ?? prev.systems[0]?.id;
          if (sId) existingBySys.set(sId, ts);
        });
      } else if (prev.systems[0]) {
        existingBySys.set(prev.systems[0].id, {
          ...prev.timeSignature,
          systemId: prev.systems[0].id,
        });
      }
      const existing = existingBySys.get(systemId);
      if (existing && !existing.cleared && existing.detectedBy !== 'inherited') {
        return prev;
      }
      const g = getSystemGeometryAtX(sys, x ?? sys.leftX);
      const kb = prev.keyBoxes.find((k) => k.systemId === systemId);
      const clef = prev.clefs.find((c) => c.systemId === systemId);
      const fallbackX = Math.round(
        kb
          ? kb.endX + g.lineGap * 1.4
          : clef
            ? clef.x + g.lineGap * 2.6
            : sys.leftX + g.lineGap * 3.4
      );
      const targetX = Math.round(
        Math.max(sys.leftX + 6, Math.min(sys.rightX - 6, x ?? existing?.x ?? fallbackX))
      );
      const xg = getSystemGeometryAtX(sys, targetX);
      const newEntry: GuidedTimeSignature = {
        systemId,
        beats: timeSignatureInputPreset.beats,
        beatType: timeSignatureInputPreset.beatType,
        x: targetX,
        yTop: Math.round(xg.topY - xg.lineGap * 0.35),
        yBottom: Math.round(xg.bottomY + xg.lineGap * 0.35),
        detectedBy: 'manual',
        cleared: false,
      };
      const nextList: GuidedTimeSignature[] = prev.systems.map((s) => {
        if (s.id === systemId) return newEntry;
        const raw = existingBySys.get(s.id);
        return raw ? { ...raw, systemId: s.id } : { ...prev.timeSignature, systemId: s.id };
      });
      const resolvedMap = resolveEffectiveTimeSignaturesBySystem(
        prev.systems,
        prev.timeSignature,
        nextList
      );
      const syncedList = nextList.map((item) => {
        if (item.detectedBy === 'inherited' && item.systemId) {
          const r = resolvedMap.get(item.systemId);
          return r ? { ...item, beats: r.beats, beatType: r.beatType } : item;
        }
        return item;
      });
      const firstActive =
        syncedList.find((item) => !item.cleared && item.detectedBy !== 'inherited') ??
        newEntry;
      return {
        ...prev,
        timeSignature: firstActive,
        timeSignatures: syncedList,
      };
    });
    setSelectedTimeSignatureSystemIds([systemId]);
    setAnchorTimeSignatureSystemId(systemId);
  };

  const measureAnalysis = useMemo(() => {
    if (!session) {
      return {
        expectedBeats: 4,
        hasAnyVoice2: false,
        hasMultiTrack: false,
        measureCount: 0,
        okMeasureCount: 0,
        measures: [],
      };
    }
    return analyzeGuidedMeasures({
      systems: session.systems,
      barlines: session.barlines,
      noteheads: session.noteheads,
      rests: session.rests ?? [],
      clefs: session.clefs,
      keyFifths: session.keyFifths,
      keyBoxes: session.keyBoxes,
      timeSignature: session.timeSignature,
      timeSignatures: session.timeSignatures,
    });
  }, [session]);

  const showPageJumpControl =
    processedPageNumbers.length > 0 &&
    (isMultiPagePdf || processedPageNumbers.length > 1 || isAppendingPage);

  const buildFallbackLyricBand = (
    sys: GuidedStaffSystem,
    imgHeight: number
  ): LyricSearchBand => {
    const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
    const staffBot = Math.max(sys.leftBottomY, sys.rightBottomY);
    const topY = Math.round(staffBot + g.lineGap * 0.55);
    const bottomY = Math.min(
      Math.max(topY + 28, imgHeight - 4),
      Math.max(topY + 28, Math.round(staffBot + g.lineGap * 5.2))
    );
    return { topY, bottomY };
  };

  const fetchAndMergeLyricBandsForTargets = async (
    targetSystemIds: string[],
    systemsOverride?: GuidedStaffSystem[],
    bandsOverride?: Record<string, LyricSearchBand>
  ) => {
    const cur = sessionRef.current;
    if (!cur || targetSystemIds.length === 0) return;
    const reqSystems = systemsOverride ?? cur.systems;
    const baseBands = bandsOverride ?? cur.lyricSearchBands ?? {};
    const targetSet = new Set(targetSystemIds);
    const reqBands: Record<string, LyricSearchBand> = {};
    for (const sys of reqSystems) {
      if (sys.lyricsEnabled === false) continue;
      const b = baseBands[sys.id];
      if (!b) continue;
      // Omit rows for target systems so the backend clusters fresh text rows inside the new/re-enabled band
      reqBands[sys.id] = targetSet.has(sys.id)
        ? { topY: b.topY, bottomY: b.bottomY }
        : b;
    }
    try {
      const data = await detectLyricBands({
        sessionId: cur.sessionId,
        fileBase64: sourceBase64 ?? undefined,
        mimeType: sourceMimeType ?? undefined,
        filename: cur.filename,
        systems: reqSystems,
        clefs: cur.clefs,
        keyBoxes: cur.keyBoxes,
        timeSignature: cur.timeSignature,
        timeSignatures: cur.timeSignatures,
        barlines: cur.barlines,
        beams: cur.beams ?? [],
        arcs: cur.arcs ?? [],
        noteheads: cur.noteheads,
        harmonies: cur.harmonies ?? [],
        chordSearchBands: cur.harmonySearchBands,
        searchBands: Object.keys(reqBands).length > 0 ? reqBands : undefined,
      });
      if (!data.resolvedSearchBands) return;
      setSession((prev) => {
        if (!prev) return prev;
        const merged: Record<string, LyricSearchBand> = {
          ...(prev.lyricSearchBands ?? {}),
        };
        for (const sysId of targetSystemIds) {
          const curSys = prev.systems.find((s) => s.id === sysId);
          if (!curSys || curSys.lyricsEnabled === false) continue;
          const nextBand = data.resolvedSearchBands?.[sysId];
          if (!nextBand) continue;
          merged[sysId] = nextBand;
        }
        return { ...prev, lyricSearchBands: merged };
      });
    } catch {
      // Keep fallback/manual band on transient network failure
    }
  };

  const handleAddLyricBandForSystem = (systemId: string) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    const targetSys = cur.systems.find((s) => s.id === systemId);
    if (!targetSys) return;
    const nextSystems = cur.systems.map((s) =>
      s.id === systemId ? { ...s, lyricsEnabled: true } : s
    );
    const nextBands: Record<string, LyricSearchBand> = {
      ...(cur.lyricSearchBands ?? {}),
      [systemId]:
        cur.lyricSearchBands?.[systemId] ??
        buildFallbackLyricBand(targetSys, cur.imageHeight),
    };
    commitDiscreteMutation();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: prev.systems.map((s) =>
              s.id === systemId ? { ...s, lyricsEnabled: true } : s
            ),
            lyricSearchBands: {
              ...(prev.lyricSearchBands ?? {}),
              [systemId]: nextBands[systemId],
            },
          }
        : prev
    );
    setSelectedLyricBandIds([systemId]);
    setAnchorLyricBandId(systemId);
    setLyricError(null);
    void fetchAndMergeLyricBandsForTargets([systemId], nextSystems, nextBands);
  };

  const handleDeleteLyricBand = (systemId: string) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const nextBands: Record<string, LyricSearchBand> = {};
      for (const [k, v] of Object.entries(prev.lyricSearchBands ?? {})) {
        if (k !== systemId) nextBands[k] = v;
      }
      return {
        ...prev,
        systems: prev.systems.map((s) =>
          s.id === systemId ? { ...s, lyricsEnabled: false } : s
        ),
        lyricSearchBands: nextBands,
      };
    });
    setSelectedLyricBandIds((prev) => prev.filter((id) => id !== systemId));
    setAnchorLyricBandId((prev) => (prev === systemId ? null : prev));
    setLyricError(null);
  };

  const buildFallbackHarmonyBand = (sys: GuidedStaffSystem): ChordSearchBand => {
    const g = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
    const staffTop = Math.min(sys.leftTopY, sys.rightTopY);
    const topY = Math.max(4, Math.round(staffTop - g.lineGap * 6.0));
    const bottomY = Math.max(topY + 16, Math.round(staffTop - g.lineGap * 0.35));
    return { topY, bottomY };
  };

  const handleAddHarmonyBandForSystem = (systemId: string) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    const targetSys = cur.systems.find((s) => s.id === systemId);
    if (!targetSys) return;
    commitDiscreteMutation();
    const band = cur.harmonySearchBands?.[systemId] ?? buildFallbackHarmonyBand(targetSys);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            systems: prev.systems.map((s) =>
              s.id === systemId ? { ...s, chordsEnabled: true } : s
            ),
            harmonySearchBands: {
              ...(prev.harmonySearchBands ?? {}),
              [systemId]: band,
            },
          }
        : prev
    );
    setHarmonyError(null);
  };

  const handleDeleteHarmonyBand = (systemId: string) => {
    const cur = sessionRef.current;
    if (!cur || isCurrentLocked) return;
    commitDiscreteMutation();
    setSession((prev) => {
      if (!prev) return prev;
      const nextBands: Record<string, ChordSearchBand> = {};
      for (const [k, v] of Object.entries(prev.harmonySearchBands ?? {})) {
        if (k !== systemId) nextBands[k] = v;
      }
      return {
        ...prev,
        systems: prev.systems.map((s) =>
          s.id === systemId ? { ...s, chordsEnabled: false } : s
        ),
        harmonySearchBands: nextBands,
      };
    });
    setHarmonyError(null);
  };

  const formatGroupedStaffRowLabel = (sys: GuidedStaffSystem, allSystems: GuidedStaffSystem[]) => {
    const idx = allSystems.findIndex((s) => s.id === sys.id);
    const accIdx = sys.accoladeIndex ?? (idx >= 0 ? idx + 1 : 1);
    const accCount = accoladeCountsByIndex.get(accIdx) ?? 1;
    if (accCount >= 2) {
      const badge = formatStaffTrackBadge(sys, allSystems);
      return `${badge}${sys.partName ? ` · ${sys.partName}` : ''}`;
    }
    return sys.partName ? sys.partName : uiLanguage === 'en' ? 'Single staff' : 'Einzelzeile';
  };

  const renderClefsPanel = (inControl = false) => {
    if (!session) return null;
    const hasClefSelection = selectedClefSystemIds.length > 0;
    const targetSystems = hasClefSelection
      ? session.systems.filter((sys) => selectedClefSystemIds.includes(sys.id))
      : session.systems;
    const targetClefs = targetSystems.map(
      (sys) => session.clefs.find((c) => c.systemId === sys.id)?.clef ?? null
    );
    const nonNullClefs = targetClefs.filter((c): c is ClefType => c !== null);
    const uniqueClefs = Array.from(new Set(nonNullClefs));
    const allAssigned = targetSystems.length > 0 && nonNullClefs.length === targetSystems.length;
    const allMatch = allAssigned && uniqueClefs.length === 1;

    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-700 tabular-nums">
            {uiLanguage === 'en' ? 'Clefs' : 'Notenschlüssel'}: {session.clefs.length}
          </span>
          {session.systems.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => selectNeighborClef(-1)}
                title={wt.previousItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
              </button>
              <button
                type="button"
                onClick={() => selectNeighborClef(1)}
                title={wt.nextItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
              </button>
            </div>
          )}
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
          <div>
            <span className="block font-semibold text-slate-800 mb-1.5">
              {hasClefSelection
                ? uiLanguage === 'en'
                  ? `Apply to selected staves (${targetSystems.length})`
                  : `Für ausgewählte Zeilen übernehmen (${targetSystems.length})`
                : session.systems.length > 1
                  ? uiLanguage === 'en'
                    ? 'Apply to all staves'
                    : 'Für alle Zeilen übernehmen'
                  : uiLanguage === 'en'
                    ? 'Clef'
                    : 'Notenschlüssel'}
            </span>
            <ClefIconBar
              ariaLabel={
                hasClefSelection
                  ? uiLanguage === 'en'
                    ? `Clef for ${targetSystems.length} selected staves`
                    : `Notenschlüssel für ${targetSystems.length} ausgewählte Zeilen`
                  : uiLanguage === 'en'
                    ? 'Clef for all staves'
                    : 'Notenschlüssel für alle Zeilen'
              }
              disabled={isCurrentLocked || targetSystems.length === 0}
              value={allMatch ? uniqueClefs[0] : ''}
              onChange={(nextClef) =>
                updateClefs(nextClef, hasClefSelection ? selectedClefSystemIds : undefined)
              }
            />
            {!allMatch && (
              <p className="text-[11px] text-slate-500 mt-1">
                {uniqueClefs.length > 1
                  ? uiLanguage === 'en'
                    ? `Mixed (${uniqueClefs.length} clefs) — choose a symbol to align`
                    : `Unterschiedlich (${uniqueClefs.length} Schlüssel) — Symbol zum Angleichen wählen`
                  : uiLanguage === 'en'
                    ? 'No clef assigned yet — choose a symbol'
                    : 'Noch kein Schlüssel zugewiesen — Symbol wählen'}
              </p>
            )}
          </div>

          {session.systems.length > 1 && (
            <div className="space-y-1.5 pt-1 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2">
                <span className="block font-semibold text-slate-800">
                  {hasClefSelection
                    ? uiLanguage === 'en'
                      ? `Selected clefs (${targetSystems.length} of ${session.systems.length}):`
                      : `Ausgewählte Notenschlüssel (${targetSystems.length} von ${session.systems.length}):`
                    : uiLanguage === 'en'
                      ? 'Clef per instrument / staff:'
                      : 'Notenschlüssel je Instrument / Zeile:'}
                </span>
                {hasClefSelection && (
                  <button
                    type="button"
                    onClick={() => handleSelectClef(null)}
                    title={uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                    className="text-[11px] font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer shrink-0"
                  >
                    {uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                  </button>
                )}
              </div>
              <GroupedStaffList
                systems={targetSystems}
                showAccoladeLabels
                accoladeCountsByIndex={accoladeCountsByIndex}
                className="space-y-1.5 pr-0.5"
                renderRow={(sys) => {
                  const existing = session.clefs.find((c) => c.systemId === sys.id);
                  const isSel = selectedClefSystemIds.includes(sys.id);
                  const sysLabel = formatGroupedStaffRowLabel(sys, session.systems);
                  return (
                    <div
                      onClick={() => handleSelectClef(sys.id)}
                      className={`flex items-center justify-between gap-2 border rounded-md px-2 py-1.5 cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-red-50/70 border-red-300'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-[11px] font-medium text-slate-700 truncate" title={sysLabel}>
                        {sysLabel}
                      </span>
                      <ClefIconBar
                        compact
                        ariaLabel={`${uiLanguage === 'en' ? 'Clef for' : 'Notenschlüssel für'} ${sysLabel}`}
                        disabled={isCurrentLocked}
                        value={existing?.clef ?? ''}
                        onChange={(nextClef) => updateClefForSystem(sys.id, nextClef)}
                      />
                    </div>
                  );
                }}
              />
            </div>
          )}
        </div>
        {!inControl && !hasClefSelection && session.systems.length > 1 && (
          <p className="text-[11px] text-slate-500">
            {uiLanguage === 'en'
              ? 'Click a clef on the score (or Shift + drag) to filter the list or move it along the staff lines.'
              : 'Klicke einen Notenschlüssel im Blatt an (oder Umschalt + Rahmen), um die Liste zu filtern oder entlang der Notenlinien zu verschieben.'}
          </p>
        )}
      </div>
    );
  };

  const renderKeySignaturesPanel = (inControl = false) => {
    if (!session) return null;
    const hasKeySelection = selectedKeyBoxSystemIds.length > 0;
    const targetSystems = hasKeySelection
      ? session.systems.filter((sys) => selectedKeyBoxSystemIds.includes(sys.id))
      : session.systems;
    const sysFifthsList = targetSystems.map((sys) =>
      getSystemKeyFifths(sys.id, session.keyBoxes, session.keyFifths)
    );
    const uniqueFifths = Array.from(new Set(sysFifthsList));
    const allMatch = uniqueFifths.length <= 1;

    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-700 tabular-nums">
            {uiLanguage === 'en' ? 'Key signatures' : 'Tonarten'}: {session.systems.length}
          </span>
          {session.systems.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => selectNeighborKeyBox(-1)}
                title={wt.previousItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
              </button>
              <button
                type="button"
                onClick={() => selectNeighborKeyBox(1)}
                title={wt.nextItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
              </button>
            </div>
          )}
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 space-y-2.5">
          <div>
            <label htmlFor="key-sig-count" className="block font-semibold text-amber-950 mb-1.5">
              {hasKeySelection
                ? uiLanguage === 'en'
                  ? `Apply to selected staves (${targetSystems.length})`
                  : `Für ausgewählte Zeilen übernehmen (${targetSystems.length})`
                : session.systems.length > 1
                  ? uiLanguage === 'en'
                    ? 'Apply to all staves'
                    : 'Für alle Zeilen übernehmen'
                  : uiLanguage === 'en'
                    ? 'Key signature'
                    : 'Tonart / Generalvorzeichen'}
            </label>
            <KeySignatureControl
              inputId="key-sig-count"
              ariaLabel={
                hasKeySelection
                  ? uiLanguage === 'en'
                    ? `Key signature for ${targetSystems.length} selected staves`
                    : `Tonart für ${targetSystems.length} ausgewählte Zeilen`
                  : uiLanguage === 'en'
                    ? 'Key signature for all staves'
                    : 'Tonart für alle Zeilen'
              }
              disabled={isCurrentLocked}
              value={allMatch ? (uniqueFifths[0] ?? session.keyFifths) : ''}
              onChange={(nextFifths) =>
                updateKeyFifths(
                  nextFifths,
                  hasKeySelection ? selectedKeyBoxSystemIds : undefined
                )
              }
            />
            {!allMatch ? (
              <p className="text-[11px] text-amber-900/80 mt-1">
                {uiLanguage === 'en'
                  ? `Mixed (${uniqueFifths.length} keys) — choose a symbol or number to align`
                  : `Unterschiedlich (${uniqueFifths.length} Tonarten) — Symbol oder Zahl zum Angleichen wählen`}
              </p>
            ) : (
              <p className="text-[10px] text-slate-500 mt-1">
                {uiLanguage === 'en'
                  ? 'Positive = sharps (♯), negative = flats (♭), 0 = C major / A minor.'
                  : 'Positive Werte = Kreuze (♯), negative Werte = b (♭), 0 = C-Dur / a-Moll.'}
              </p>
            )}
          </div>

          {session.systems.length > 1 && (
            <div className="space-y-1.5 pt-1 border-t border-amber-200/80">
              <div className="flex items-center justify-between gap-2">
                <span className="block font-semibold text-amber-950">
                  {hasKeySelection
                    ? uiLanguage === 'en'
                      ? `Key signature for selected staves (${targetSystems.length} of ${session.systems.length}):`
                      : `Tonart für ausgewählte Zeilen (${targetSystems.length} von ${session.systems.length}):`
                    : uiLanguage === 'en'
                      ? 'Key signature per instrument / staff:'
                      : 'Tonart je Instrument / Zeile:'}
                </span>
                {hasKeySelection && (
                  <button
                    type="button"
                    onClick={() => handleSelectKeyBox(null)}
                    title={uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                    className="text-[11px] font-medium text-amber-900 hover:text-amber-950 underline cursor-pointer shrink-0"
                  >
                    {uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                  </button>
                )}
              </div>
              <GroupedStaffList
                systems={targetSystems}
                showAccoladeLabels
                accoladeCountsByIndex={accoladeCountsByIndex}
                className="space-y-1.5 pr-0.5"
                renderRow={(sys) => {
                  const sysFifths = getSystemKeyFifths(sys.id, session.keyBoxes, session.keyFifths);
                  const isKeySel = selectedKeyBoxSystemIds.includes(sys.id);
                  const sysLabel = formatGroupedStaffRowLabel(sys, session.systems);
                  return (
                    <div
                      onClick={() => handleSelectKeyBox(sys.id)}
                      className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 border cursor-pointer transition-colors ${
                        isKeySel
                          ? 'bg-red-50/70 border-red-300'
                          : 'bg-white border-amber-200/90 hover:border-amber-400'
                      }`}
                    >
                      <span
                        className="text-[11px] font-medium text-slate-700 truncate"
                        title={`${sysLabel}: ${formatKeySignatureLabel(sysFifths, uiLanguage)}`}
                      >
                        {sysLabel}
                      </span>
                      <KeySignatureControl
                        compact
                        ariaLabel={`${uiLanguage === 'en' ? 'Key signature for' : 'Tonart für'} ${sysLabel}`}
                        disabled={isCurrentLocked}
                        value={sysFifths}
                        onChange={(nextFifths) => updateKeyFifthsForSystem(sys.id, nextFifths)}
                      />
                    </div>
                  );
                }}
              />
            </div>
          )}
        </div>
        {!inControl && !hasKeySelection && session.systems.length > 1 && (
          <p className="text-[11px] text-slate-500">
            {uiLanguage === 'en'
              ? 'Click a key signature box on the score (or Shift + drag) to filter the list. Use + / Erase to add or remove boxes (removing sets 0 accidentals).'
              : 'Klicke einen Tonart-Bereich im Blatt an (oder Umschalt + Rahmen), um die Liste zu filtern. Mit + / Löschen lassen sich Rahmen hinzufügen oder entfernen (0 Vz.).'}
          </p>
        )}
      </div>
    );
  };

  const renderTimeSignaturesPanel = (inControl = false) => {
    if (!session) return null;
    const effMap = resolveEffectiveTimeSignaturesBySystem(
      session.systems,
      session.timeSignature,
      session.timeSignatures
    );
    const hasTsSelection = selectedTimeSignatureSystemIds.length > 0;
    const targetSystems = hasTsSelection
      ? session.systems.filter((sys) => selectedTimeSignatureSystemIds.includes(sys.id))
      : session.systems;
    const targetEntries = targetSystems.map(
      (sys) => effMap.get(sys.id) ?? { ...session.timeSignature, systemId: sys.id }
    );
    const uniqueBeats = Array.from(new Set(targetEntries.map((e) => e.beats)));
    const uniqueBeatTypes = Array.from(new Set(targetEntries.map((e) => e.beatType)));
    const beatsMatch = uniqueBeats.length <= 1;
    const beatTypesMatch = uniqueBeatTypes.length <= 1;

    const tsSourceLabel = (ts: GuidedTimeSignature) =>
      uiLanguage === 'en'
        ? ts.cleared
          ? 'Removed'
          : ts.detectedBy === 'header-cv'
            ? 'Score image'
            : ts.detectedBy === 'manual'
              ? 'Manual'
              : ts.detectedBy === 'inherited'
                ? 'Inherited'
                : 'Analysis'
        : ts.cleared
          ? 'Entfernt'
          : ts.detectedBy === 'header-cv'
            ? 'Notenbild'
            : ts.detectedBy === 'manual'
              ? 'Manuell'
              : ts.detectedBy === 'inherited'
                ? 'Übernommen'
                : 'Analyse';

    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-700 tabular-nums">
            {uiLanguage === 'en' ? 'Time signatures' : 'Taktangaben'}: {session.systems.length}
          </span>
          {session.systems.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => selectNeighborTimeSignature(-1)}
                title={wt.previousItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
              </button>
              <button
                type="button"
                onClick={() => selectNeighborTimeSignature(1)}
                title={wt.nextItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
              </button>
            </div>
          )}
        </div>
        {!isCurrentLocked && toolMode === 'add' && (
          <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2">
            <span className="block font-semibold text-violet-950">
              {uiLanguage === 'en' ? '+ Add time signature' : '+ Taktangabe hinzufügen'}
            </span>
            <p className="text-[11px] text-violet-900/90">
              {uiLanguage === 'en'
                ? 'Click on a staff without an active time signature to place one.'
                : 'Klicke auf eine Notenzeile ohne aktive Taktangabe, um eine einzufügen.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ts-add-beats" className="block text-violet-900/80 mb-1">
                  {uiLanguage === 'en' ? 'Numerator' : 'Zähler'}
                </label>
                <AllowedNumberSpinbutton
                  id="ts-add-beats"
                  ariaLabel={uiLanguage === 'en' ? 'New numerator' : 'Neuer Zähler'}
                  allowedValues={ALLOWED_TIME_BEATS}
                  value={timeSignatureInputPreset.beats}
                  onChange={(beats) => setTimeSignatureInputPreset((p) => ({ ...p, beats }))}
                />
              </div>
              <div>
                <label htmlFor="ts-add-type" className="block text-violet-900/80 mb-1">
                  {uiLanguage === 'en' ? 'Denominator' : 'Nenner'}
                </label>
                <AllowedNumberSpinbutton
                  id="ts-add-type"
                  ariaLabel={uiLanguage === 'en' ? 'New denominator' : 'Neuer Nenner'}
                  allowedValues={ALLOWED_TIME_BEAT_TYPES}
                  value={timeSignatureInputPreset.beatType}
                  onChange={(beatType) => setTimeSignatureInputPreset((p) => ({ ...p, beatType }))}
                />
              </div>
            </div>
          </div>
        )}
        <div className="bg-violet-50/70 border border-violet-200 rounded-lg p-3 space-y-2.5">
          <span className="block font-semibold text-violet-950">
            {hasTsSelection
              ? uiLanguage === 'en'
                ? `Apply to selected staves (${targetSystems.length})`
                : `Für ausgewählte Zeilen übernehmen (${targetSystems.length})`
              : session.systems.length > 1
                ? uiLanguage === 'en'
                  ? 'Apply to all staves'
                  : 'Für alle Zeilen übernehmen'
                : session.timeSignature.cleared
                  ? uiLanguage === 'en'
                    ? 'Time signature removed (select default/manual)'
                    : 'Taktangabe entfernt (Standard/Manuell wählbar)'
                  : uiLanguage === 'en'
                    ? `Detected time signature (${tsSourceLabel(session.timeSignature)})`
                    : `Erkannte Taktangabe (${tsSourceLabel(session.timeSignature)})`}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <div
              title={
                uiLanguage === 'en'
                  ? 'Numerator (Alt+↑ / Alt+↓)'
                  : 'Zähler (Alt+↑ / Alt+↓)'
              }
            >
              <label htmlFor="ts-beats" className="block text-slate-600 mb-1">
                {uiLanguage === 'en' ? 'Numerator' : 'Zähler'}
              </label>
              <AllowedNumberSpinbutton
                id="ts-beats"
                ariaLabel={uiLanguage === 'en' ? 'Numerator' : 'Zähler'}
                allowedValues={ALLOWED_TIME_BEATS}
                disabled={isCurrentLocked || targetSystems.length === 0}
                value={beatsMatch ? (uniqueBeats[0] ?? session.timeSignature.beats) : ''}
                placeholder={uiLanguage === 'en' ? 'Mixed' : '—'}
                onChange={(nextBeats) =>
                  updateTimeSignatures(
                    { beats: nextBeats },
                    hasTsSelection ? selectedTimeSignatureSystemIds : undefined
                  )
                }
              />
            </div>
            <div>
              <label htmlFor="ts-type" className="block text-slate-600 mb-1">
                {uiLanguage === 'en' ? 'Denominator' : 'Nenner'}
              </label>
              <AllowedNumberSpinbutton
                id="ts-type"
                ariaLabel={uiLanguage === 'en' ? 'Denominator' : 'Nenner'}
                allowedValues={ALLOWED_TIME_BEAT_TYPES}
                disabled={isCurrentLocked || targetSystems.length === 0}
                value={beatTypesMatch ? (uniqueBeatTypes[0] ?? session.timeSignature.beatType) : ''}
                placeholder={uiLanguage === 'en' ? 'Mixed' : '—'}
                onChange={(nextBeatType) =>
                  updateTimeSignatures(
                    { beatType: nextBeatType },
                    hasTsSelection ? selectedTimeSignatureSystemIds : undefined
                  )
                }
              />
            </div>
          </div>

          {session.systems.length > 1 && (
            <div className="space-y-1.5 pt-1 border-t border-violet-200/80">
              <div className="flex items-center justify-between gap-2">
                <span className="block font-semibold text-violet-950">
                  {hasTsSelection
                    ? uiLanguage === 'en'
                      ? `Time signature for selected staves (${targetSystems.length} of ${session.systems.length}):`
                      : `Taktangabe für ausgewählte Zeilen (${targetSystems.length} von ${session.systems.length}):`
                    : uiLanguage === 'en'
                      ? 'Time signature per staff:'
                      : 'Taktangabe je Zeile:'}
                </span>
                {hasTsSelection && (
                  <button
                    type="button"
                    onClick={() => handleSelectTimeSignature(null)}
                    title={uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                    className="text-[11px] font-medium text-violet-900 hover:text-violet-950 underline cursor-pointer shrink-0"
                  >
                    {uiLanguage === 'en' ? 'Show all staves' : 'Alle Zeilen anzeigen'}
                  </button>
                )}
              </div>
              <GroupedStaffList
                systems={targetSystems}
                showAccoladeLabels
                accoladeCountsByIndex={accoladeCountsByIndex}
                className="space-y-1.5 pr-0.5"
                renderRow={(sys) => {
                  const eff = effMap.get(sys.id);
                  const tsBeats = eff?.beats ?? session.timeSignature.beats;
                  const tsBeatType = eff?.beatType ?? session.timeSignature.beatType;
                  const isTsSel = selectedTimeSignatureSystemIds.includes(sys.id);
                  const sysLabel = formatGroupedStaffRowLabel(sys, session.systems);
                  return (
                    <div
                      onClick={() => handleSelectTimeSignature(sys.id)}
                      className={`flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5 border cursor-pointer transition-colors ${
                        isTsSel
                          ? 'bg-red-50/70 border-red-300'
                          : 'bg-white border-violet-200/90 hover:border-violet-400'
                      }`}
                    >
                      <span className="min-w-0 text-[11px] font-medium text-slate-700 truncate" title={sysLabel}>
                        {sysLabel}
                      </span>
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <AllowedNumberSpinbutton
                          compact
                          ariaLabel={`${uiLanguage === 'en' ? 'Numerator for' : 'Zähler für'} ${sysLabel}`}
                          allowedValues={ALLOWED_TIME_BEATS}
                          disabled={isCurrentLocked}
                          value={tsBeats}
                          onChange={(nextBeats) =>
                            updateTimeSignatures({ beats: nextBeats }, [sys.id])
                          }
                        />
                        <span className="text-slate-400 font-mono">/</span>
                        <AllowedNumberSpinbutton
                          compact
                          ariaLabel={`${uiLanguage === 'en' ? 'Denominator for' : 'Nenner für'} ${sysLabel}`}
                          allowedValues={ALLOWED_TIME_BEAT_TYPES}
                          disabled={isCurrentLocked}
                          value={tsBeatType}
                          onChange={(nextBeatType) =>
                            updateTimeSignatures({ beatType: nextBeatType }, [sys.id])
                          }
                        />
                      </div>
                    </div>
                  );
                }}
              />
            </div>
          )}
        </div>

        {!inControl && (
          session.noteheads.length > 0 || (session.rests ?? []).length > 0 ? (
            <div className="border border-slate-200 rounded-lg max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
              {measureAnalysis.measures.map((m, idx) => {
                const expB = m.expectedBeats ?? measureAnalysis.expectedBeats;
                return (
                  <button
                    key={`${m.systemId}-${m.measureNumber}-${idx}`}
                    type="button"
                    onClick={() => focusPoint(m.midX, m.badgeY + 40)}
                    title={
                      uiLanguage === 'en'
                        ? `Jump to ${m.isPickup ? 'pickup' : `measure ${m.measureNumber}`}`
                        : `Zu ${m.isPickup ? 'Auftakt' : `Takt ${m.measureNumber}`} springen`
                    }
                    className="w-full px-3 py-1.5 flex items-center justify-between tabular-nums hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <span className="text-slate-700 font-mono truncate pr-2">
                      {m.isPickup
                        ? uiLanguage === 'en'
                          ? 'Pickup'
                          : 'Auftakt'
                        : uiLanguage === 'en'
                          ? `Measure ${m.measureNumber}`
                          : `Takt ${m.measureNumber}`}
                      {measureAnalysis.hasMultiTrack
                        ? ` · A${m.accoladeIndex}·S${m.trackIndex}${m.partName ? ` ${m.partName}` : ''}`
                        : ''}
                    </span>
                    <span className={m.ok ? 'text-emerald-700 font-medium shrink-0' : 'text-amber-700 font-medium shrink-0'}>
                      {m.missingSegment
                        ? uiLanguage === 'en'
                          ? 'Missing barline'
                          : 'Fehlender Taktstrich'
                        : m.hasVoice2
                          ? uiLanguage === 'en'
                            ? `V1: ${m.voice1Beats}/${expB} · V2: ${m.voice2Beats}/${expB}`
                            : `St.1: ${m.voice1Beats}/${expB} · St.2: ${m.voice2Beats}/${expB}`
                          : m.isPickup
                            ? uiLanguage === 'en'
                              ? `${m.voice1Beats} / ${expB} beats (pickup)`
                              : `${m.voice1Beats} / ${expB} Schläge (Auftakt)`
                            : uiLanguage === 'en'
                              ? `${m.voice1Beats} / ${expB} beats`
                              : `${m.voice1Beats} / ${expB} Schläge`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              {uiLanguage === 'en'
                ? 'Noteheads and rests are detected in the following steps; beat count checking per measure follows in Step 13 (Review).'
                : 'Notenköpfe und Pausen werden in den nächsten Schritten erkannt; die Schlagzahl-Prüfung je Takt folgt anschließend in Schritt 13 (Kontrolle).'}
            </p>
          )
        )}
      </div>
    );
  };

  const renderArcsPanel = () => {
    if (!session) return null;
    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-700 tabular-nums">
            {uiLanguage === 'en' ? 'Detected arcs' : 'Erkannte Bögen'}:{' '}
            {(session.arcs ?? []).length}
          </span>
          {(session.arcs ?? []).length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => selectNeighborArc(-1)}
                title={wt.previousItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
              </button>
              <button
                type="button"
                onClick={() => selectNeighborArc(1)}
                title={wt.nextItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
              </button>
            </div>
          )}
        </div>

        {!isCurrentLocked && toolMode === 'add' && (
          <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2.5">
            <div className="space-y-0.5">
              <span className="block font-semibold text-violet-950">
                {uiLanguage === 'en' ? 'Arc input (+ tool)' : 'Bogen-Eingabe (+ Werkzeug)'}
              </span>
              <p className="text-[11px] text-violet-900/75">
                {uiLanguage === 'en'
                  ? 'Click a note to add an arc to the next note. Drag across multiple notes to span them.'
                  : 'Klick auf eine Note setzt einen Bogen zur nächsten. Mit gehaltener Maustaste über mehrere Noten ziehen.'}
              </p>
            </div>
            <div>
              <span className="block text-violet-900/80 mb-1">
                {uiLanguage === 'en' ? 'Arc type:' : 'Bogen-Typ:'}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['auto', 'Auto'],
                    ['tie', uiLanguage === 'en' ? 'Tie' : 'Haltebogen'],
                    ['slur', uiLanguage === 'en' ? 'Slur' : 'Bindebogen'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    title={label}
                    onClick={() => setArcInputPreset((p) => ({ ...p, kind: k }))}
                    className={`py-1 px-1.5 rounded border text-center cursor-pointer ${
                      arcInputPreset.kind === k
                        ? 'bg-violet-700 text-white border-violet-700'
                        : 'bg-white border-violet-200 text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="block text-violet-900/80 mb-1">
                {uiLanguage === 'en' ? 'Placement:' : 'Bogenlage:'}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['auto', 'Auto'],
                    ['above', uiLanguage === 'en' ? 'Above ◠' : 'Oben ◠'],
                    ['below', uiLanguage === 'en' ? 'Below ◡' : 'Unten ◡'],
                  ] as const
                ).map(([pl, label]) => (
                  <button
                    key={pl}
                    type="button"
                    title={label}
                    onClick={() => setArcInputPreset((p) => ({ ...p, placement: pl }))}
                    className={`py-1 px-1.5 rounded border text-center cursor-pointer ${
                      arcInputPreset.placement === pl
                        ? 'bg-violet-700 text-white border-violet-700'
                        : 'bg-white border-violet-200 text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {toolMode !== 'add' && selectedArcs.length > 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 tabular-nums">
                {selectedArcs.length === 1 && selectedArc
                  ? selectedArc.kind === 'tie'
                    ? uiLanguage === 'en'
                      ? 'Tie (duration)'
                      : 'Haltebogen (H)'
                    : uiLanguage === 'en'
                      ? 'Slur (legato)'
                      : 'Bindebogen (B)'
                  : uiLanguage === 'en'
                    ? `${selectedArcs.length} arcs selected`
                    : `${selectedArcs.length} Bögen ausgewählt`}
              </span>
            </div>

            {!isCurrentLocked && (
              <div className="space-y-2.5">
                <div>
                  <span className="block text-slate-600 mb-1">
                    {uiLanguage === 'en' ? 'Type:' : 'Typ:'}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ['tie', uiLanguage === 'en' ? 'Tie (duration)' : 'Haltebogen (Tondauer)'],
                        ['slur', uiLanguage === 'en' ? 'Slur (legato)' : 'Bindebogen (Legato)'],
                      ] as [ArcKind, string][]
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        title={label}
                        onClick={() => updateSelectedArcs({ kind: k })}
                        className={`py-1 px-2 rounded border text-center cursor-pointer ${
                          selectedArcs.every((a) => a.kind === k)
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-slate-600 mb-1">
                    {uiLanguage === 'en' ? 'Placement:' : 'Bogenlage:'}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ['above', uiLanguage === 'en' ? 'Above ◠' : 'Oben ◠'],
                        ['below', uiLanguage === 'en' ? 'Below ◡' : 'Unten ◡'],
                      ] as [ArcPlacement, string][]
                    ).map(([pl, label]) => (
                      <button
                        key={pl}
                        type="button"
                        title={label}
                        onClick={() => updateSelectedArcs({ placement: pl })}
                        className={`py-1 px-2 rounded border text-center cursor-pointer ${
                          selectedArcs.every((a) => a.placement === pl)
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-600">
                    {uiLanguage === 'en' ? 'Arc height:' : 'Bogenwölbung:'}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={uiLanguage === 'en' ? 'Decrease arc height' : 'Bogenwölbung verringern'}
                      onClick={() =>
                        updateSelectedArcs((a) => ({
                          archHeight: Math.max(8, a.archHeight - 3),
                        }))
                      }
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="font-mono tabular-nums text-slate-700 px-1.5">
                      {selectedArc ? `${selectedArc.archHeight} px` : '—'}
                    </span>
                    <button
                      type="button"
                      title={uiLanguage === 'en' ? 'Increase arc height' : 'Bogenwölbung erhöhen'}
                      onClick={() =>
                        updateSelectedArcs((a) => ({
                          archHeight: Math.min(72, a.archHeight + 3),
                        }))
                      }
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-slate-600 mb-1">
                    {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {Array.from(
                      {
                        length: selectedArcs.reduce(
                          (mx, a) =>
                            Math.max(
                              mx,
                              getSystemVoiceCount(session.systems.find((s) => s.id === a.systemId))
                            ),
                          1
                        ),
                      },
                      (_, i) => (i + 1) as VoiceNumber
                    ).map((v) => {
                      const allActive = selectedArcs.every((a) => getArcVoices(a).includes(v));
                      const someActive =
                        !allActive && selectedArcs.some((a) => getArcVoices(a).includes(v));
                      const arrow = v === 1 || v === 3 ? '↑' : '↓';
                      return (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={allActive}
                          title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                          onClick={() => toggleSelectedArcVoice(v)}
                          className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                            allActive
                              ? 'bg-blue-700 text-white border-blue-700'
                              : someActive
                                ? 'bg-blue-50 text-blue-800 border-blue-400'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {v} {arrow}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {uiLanguage === 'en'
                      ? 'Single-voice staves allow Voice 1 only (enable 2 voices in Step 1).'
                      : 'Bei einstimmigen Zeilen ist nur Stimme 1 verfügbar (2 Stimmen in Schritt 1 aktivierbar).'}
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : toolMode !== 'add' ? (
          <p className="text-slate-500">
            {uiLanguage === 'en'
              ? 'Click an arc to adjust it (drag arch handle, change type/placement) or choose "+" and click start and end notes.'
              : 'Klicke auf einen Bogen zur Anpassung (Wölbungs-Griff ziehen, Typ/Lage ändern) oder wähle „+“ und klicke Start- sowie Endnote nacheinander an.'}
          </p>
        ) : null}
      </div>
    );
  };

  const renderHarmoniesPanel = (inControl = false) => {
    if (!session) return null;
    const currentMode: ChordNotationMode = session.chordNotationMode ?? 'auto';
    const currentHarmonies = session.harmonies ?? [];
    const effectiveNotation = resolveEffectiveChordNotation(currentMode, currentHarmonies);
    const selectedHarmony = selectedHarmonyId
      ? currentHarmonies.find((h) => h.id === selectedHarmonyId) ?? null
      : null;
    const hasManualBands =
      Boolean(session.harmonySearchBands) &&
      Object.keys(session.harmonySearchBands ?? {}).length > 0;
    const isEn = uiLanguage === 'en';

    const handleSetNotationMode = (nextMode: ChordNotationMode) => {
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              chordNotationMode: nextMode,
              harmonies: reformatHarmoniesForMode(prev.harmonies ?? [], nextMode),
            }
          : prev
      );
      setHarmonyError(null);
    };

    const handleRunHarmonyOcr = async (useManualBands: boolean) => {
      if (!session || isHarmonyOcrLoading) return;
      const payloadBands =
        useManualBands && hasManualBands ? session.harmonySearchBands : undefined;
      setShowHarmonySearchBands(false);
      setIsHarmonyOcrLoading(true);
      setHarmonyError(null);
      setHarmonyStatusMessage(null);
      try {
        const data = await detectHarmonies(
          {
            sessionId: session.sessionId,
            fileBase64: sourceBase64 ?? undefined,
            mimeType: sourceMimeType ?? undefined,
            filename: session.filename,
            systems: session.systems,
            clefs: session.clefs,
            keyBoxes: session.keyBoxes,
            timeSignature: session.timeSignature,
            timeSignatures: session.timeSignatures,
            noteheads: session.noteheads,
            rests: session.rests ?? [],
            notationMode: currentMode,
            searchBands: payloadBands,
          },
          {
            fallbackError: isEn ? 'Chord detection failed.' : 'Akkorderkennung fehlgeschlagen.',
          }
        );
        const found = Array.isArray(data.harmonies) ? data.harmonies : [];
        commitDiscreteMutation();
        setSession((prev) =>
          prev
            ? {
                ...prev,
                harmonies: found,
                harmonySearchBands:
                  useManualBands && hasManualBands
                    ? prev.harmonySearchBands
                    : data.resolvedSearchBands ?? prev.harmonySearchBands,
              }
            : prev
        );
        setSelectedHarmonyId(found[0]?.id ?? null);
        setHarmonyEditText(found[0]?.rawText ?? '');
        setHarmonyStatusMessage(
          found.length > 0
            ? isEn
              ? `${found.length} chord${found.length === 1 ? '' : 's'} detected (${(data.detectedNotation ?? effectiveNotation).toUpperCase()})`
              : `${found.length} Akkord${found.length === 1 ? '' : 'e'} erkannt (${(data.detectedNotation ?? effectiveNotation).toUpperCase()})`
            : isEn
              ? `No chord symbols found (${data.scannedClusters ?? 0} regions checked).`
              : `Keine Akkordsymbole gefunden (${data.scannedClusters ?? 0} Bereiche geprüft).`
        );
      } catch (err) {
        setHarmonyError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Error during chord detection.'
              : 'Fehler bei der Akkorderkennung.'
        );
      } finally {
        setIsHarmonyOcrLoading(false);
      }
    };

    const applySelectedHarmonyEdit = () => {
      if (!selectedHarmony) return;
      const parsed = parseChordSymbol(harmonyEditText, currentMode);
      if (!parsed) {
        setHarmonyError(
          isEn
            ? `Invalid chord symbol: "${harmonyEditText}"`
            : `Ungültiges Akkordsymbol: „${harmonyEditText}“`
        );
        return;
      }
      const eff = resolveEffectiveChordNotation(currentMode, [
        ...currentHarmonies.filter((h) => h.id !== selectedHarmony.id),
        { rawText: parsed.rawText },
      ]);
      const nextDisplay = formatChordSymbol(parsed, eff, 'unicode');
      commitDiscreteMutation();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              harmonies: (prev.harmonies ?? []).map((h) =>
                h.id === selectedHarmony.id
                  ? {
                      ...h,
                      rawText: parsed.rawText,
                      displayText: nextDisplay,
                      parenthesized: parsed.parenthesized || undefined,
                      width: Math.max(28, nextDisplay.length * 9 + 8),
                      rootStep: parsed.rootStep,
                      rootAlter: parsed.rootAlter,
                      kind: parsed.kind,
                      kindText: parsed.kindText,
                      bassStep: parsed.bassStep,
                      bassAlter: parsed.bassAlter,
                    }
                  : h
              ),
            }
          : prev
      );
      setHarmonyEditText(parsed.rawText);
      setHarmonyError(null);
    };

    const lowerGrandIds = getGrandStaffLowerSystemIds(session.systems);
    const isSystemChordActive = (sys: GuidedStaffSystem): boolean => {
      if (sys.chordsEnabled === true) return true;
      if (sys.chordsEnabled === false) return false;
      return !lowerGrandIds.has(sys.id);
    };
    const hasAnyActiveChordSystem = session.systems.some(isSystemChordActive);
    const hasExplicitChordToggle = session.systems.some((s) => s.chordsEnabled !== undefined);
    const chordTracks = buildTrackSlotEntries(session.systems);

    const handleToggleChordTrack = (trackSystems: GuidedStaffSystem[], enable: boolean) => {
      if (isCurrentLocked || isHarmonyOcrLoading) return;
      const targetSet = new Set(trackSystems.map((s) => s.id));
      commitDiscreteMutation();
      if (!enable) {
        setSession((prev) => {
          if (!prev) return prev;
          const nextBands: Record<string, ChordSearchBand> = {};
          for (const [k, v] of Object.entries(prev.harmonySearchBands ?? {})) {
            if (!targetSet.has(k)) nextBands[k] = v;
          }
          return {
            ...prev,
            systems: prev.systems.map((s) =>
              targetSet.has(s.id) ? { ...s, chordsEnabled: false } : s
            ),
            harmonySearchBands: nextBands,
          };
        });
        return;
      }
      setSession((prev) => {
        if (!prev) return prev;
        const nextBands: Record<string, ChordSearchBand> = {
          ...(prev.harmonySearchBands ?? {}),
        };
        for (const sys of trackSystems) {
          if (!nextBands[sys.id]) {
            nextBands[sys.id] = buildFallbackHarmonyBand(sys);
          }
        }
        return {
          ...prev,
          systems: prev.systems.map((s) =>
            targetSet.has(s.id) ? { ...s, chordsEnabled: true } : s
          ),
          harmonySearchBands: nextBands,
        };
      });
    };

    const ensureDefaultSearchBands = () => {
      if (hasManualBands) return;
      const defaults: Record<string, ChordSearchBand> = {};
      for (const sys of session.systems) {
        if (!isSystemChordActive(sys)) continue;
        defaults[sys.id] = buildFallbackHarmonyBand(sys);
      }
      setSession((prev) => (prev ? { ...prev, harmonySearchBands: defaults } : prev));
    };

    return (
      <div className="space-y-3 text-xs">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-950 text-[11px]">Notation (H/B &amp; ♯/♭)</span>
            <span className="text-[10px] font-medium text-emerald-700">
              {isEn ? 'Active:' : 'Aktiv:'}{' '}
              {effectiveNotation === 'de' ? 'DE (H/B)' : 'EN (B/Bb)'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['auto', 'Auto'],
                ['de', 'DE (H/B)'],
                ['en', 'EN (B/Bb)'],
              ] as const
            ).map(([modeKey, label]) => (
              <button
                key={modeKey}
                type="button"
                disabled={isCurrentLocked}
                title={
                  modeKey === 'auto'
                    ? isEn
                      ? 'Auto-detect chord notation'
                      : 'Akkord-Notation automatisch erkennen'
                    : modeKey === 'de'
                      ? 'German chord notation (H / B)'
                      : 'English chord notation (B / Bb)'
                }
                onClick={() => handleSetNotationMode(modeKey)}
                className={`py-1 px-1.5 rounded border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                  currentMode === modeKey
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white border-emerald-200 text-emerald-900 hover:bg-emerald-100/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!inControl && (
          <>
            {/* Primary search & optional manual search band controls */}
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={isCurrentLocked || isHarmonyOcrLoading || !hasAnyActiveChordSystem}
                title={
                  isEn
                    ? 'Detect chord symbols above active staves offline'
                    : 'Akkordsymbole über aktiven Zeilen offline erkennen'
                }
                onClick={() => handleRunHarmonyOcr(showHarmonySearchBands || hasManualBands)}
                className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                {isHarmonyOcrLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>{isEn ? 'Searching chords offline…' : 'Suche Akkorde offline…'}</span>
                  </>
                ) : (
                  <>
                    <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isEn ? 'Find chords' : 'Akkorde suchen'}</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isCurrentLocked}
                  title={
                    showHarmonySearchBands
                      ? isEn
                        ? 'Confirm chord search band adjustments'
                        : 'Anpassung des Akkord-Suchbereichs bestätigen'
                      : isEn
                        ? 'Adjust chord search bands on the score'
                        : 'Akkord-Suchbereiche auf dem Blatt anpassen'
                  }
                  onClick={() => {
                    const next = !showHarmonySearchBands;
                    if (next) ensureDefaultSearchBands();
                    setToolMode('select');
                    setShowHarmonySearchBands(next);
                  }}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                    showHarmonySearchBands
                      ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {showHarmonySearchBands
                    ? isEn
                      ? 'Confirm search band'
                      : 'Suchbereich bestätigen'
                    : isEn
                      ? 'Adjust search band'
                      : 'Suchbereich anpassen'}
                </button>
                {(hasManualBands || hasExplicitChordToggle) && (
                  <button
                    type="button"
                    disabled={isCurrentLocked}
                    onClick={() => {
                      commitDiscreteMutation();
                      setSession((prev) =>
                        prev
                          ? {
                              ...prev,
                              systems: prev.systems.map((s) =>
                                s.chordsEnabled === undefined
                                  ? s
                                  : { ...s, chordsEnabled: undefined }
                              ),
                              harmonySearchBands: undefined,
                            }
                          : prev
                      );
                      setShowHarmonySearchBands(false);
                    }}
                    className="py-1.5 px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] text-slate-600 cursor-pointer"
                    title={
                      isEn
                        ? 'Reset search bands and staff selection to automatic'
                        : 'Suchbereich & Zeilenauswahl auf Automatik zurücksetzen'
                    }
                  >
                    Auto
                  </button>
                )}
              </div>

              {chordTracks.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 text-[11px]">
                      {isEn ? 'Chord staves' : 'Akkord-Zeilen'}
                    </span>
                    {!hasAnyActiveChordSystem && (
                      <span className="text-[10px] text-amber-800 font-medium">
                        {isEn ? 'No staff active' : 'Keine Spur aktiv'}
                      </span>
                    )}
                  </div>
                  <GroupedTrackList
                    tracks={chordTracks}
                    className="space-y-1 pr-0.5"
                    renderRow={(trackNum, trackSystems, rowIdx) => {
                      const enabledCount = trackSystems.filter(isSystemChordActive).length;
                      const allChecked = enabledCount === trackSystems.length;
                      const isMixed = enabledCount > 0 && !allChecked;
                      const partNames = Array.from(
                        new Set(
                          trackSystems
                            .map((s) => s.partName?.trim())
                            .filter((name): name is string => Boolean(name))
                        )
                      );
                      const badge = trackSystems[0]
                        ? formatStaffTrackBadge(trackSystems[0], session.systems)
                        : `S${trackNum}`;
                      const label = `${badge}${partNames.length > 0 ? ` · ${partNames.join(' / ')}` : ''}`;
                      const isLowerGrand = trackSystems.every((s) => lowerGrandIds.has(s.id));
                      return (
                        <label
                          key={`chord-track-${trackNum}-${rowIdx}`}
                          className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-white cursor-pointer select-none"
                          title={
                            isMixed
                              ? isEn
                                ? `${enabledCount} of ${trackSystems.length} staves active — click enables all`
                                : `${enabledCount} von ${trackSystems.length} Systemen aktiv — Klick aktiviert alle`
                              : isLowerGrand
                                ? isEn
                                  ? 'Lower staff of a piano brace (off by default)'
                                  : 'Untere Zeile einer Klavierklammer (standardmäßig aus)'
                                : isEn
                                  ? `Toggle ${trackSystems.length} ${trackSystems.length === 1 ? 'staff' : 'staves'}`
                                  : `${trackSystems.length} ${trackSystems.length === 1 ? 'System' : 'Systeme'} umschalten`
                          }
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={allChecked}
                              ref={(el) => {
                                if (el) el.indeterminate = isMixed;
                              }}
                              disabled={isCurrentLocked || isHarmonyOcrLoading}
                              onChange={() => handleToggleChordTrack(trackSystems, !allChecked)}
                              className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer shrink-0 disabled:cursor-not-allowed"
                            />
                            <span className="text-[11px] text-slate-800 truncate">{label}</span>
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                            {isMixed
                              ? `${enabledCount}/${trackSystems.length}`
                              : isLowerGrand && !allChecked
                                ? isEn
                                  ? 'Auto off'
                                  : 'Auto aus'
                                : trackSystems.length > 1
                                  ? `${trackSystems.length} Syst.`
                                  : ''}
                          </span>
                        </label>
                      );
                    }}
                  />
                </div>
              )}

              {showHarmonySearchBands && (
                <p className="text-[10px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded px-2 py-1">
                  {isEn ? (
                    <>
                      Add bands with <strong>+</strong>, remove them with the{' '}
                      <strong>Erase</strong> tool, or drag edges to resize. Then click{' '}
                      <strong>Find chords</strong> or <strong>Confirm search band</strong>.
                    </>
                  ) : (
                    <>
                      Bereiche mit <strong>+</strong> hinzufügen, mit dem{' '}
                      <strong>Lösch-Werkzeug</strong> entfernen oder Kanten ziehen. Klicke dann auf{' '}
                      <strong>Akkorde suchen</strong> oder{' '}
                      <strong>Suchbereich bestätigen</strong>.
                    </>
                  )}
                </p>
              )}
            </div>

            {harmonyStatusMessage && (
              <p className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                {harmonyStatusMessage}
              </p>
            )}
          </>
        )}

        {harmonyError && (
          <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
            {harmonyError}
          </p>
        )}

        {selectedHarmony && !isCurrentLocked && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <span className="block font-semibold text-slate-800 text-[11px]">
              {isEn ? 'Selected chord:' : 'Ausgewählter Akkord:'}{' '}
              <span className="text-emerald-800">{selectedHarmony.displayText}</span>
            </span>
            <div className="flex gap-1.5 items-center">
              <input
                type="text"
                value={harmonyEditText}
                onChange={(e) => setHarmonyEditText(e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applySelectedHarmonyEdit();
                }}
                aria-label={isEn ? 'Edit chord' : 'Akkord korrigieren'}
                className="flex-1 min-w-0 px-2 py-1 bg-white border border-emerald-300 rounded text-xs text-slate-900"
              />
              <button
                type="button"
                aria-pressed={Boolean(selectedHarmony.parenthesized)}
                title={
                  isEn
                    ? 'Toggle parentheses around chord'
                    : 'Akkord in Klammern setzen / Klammern entfernen'
                }
                onClick={() => {
                  const nextParen = !selectedHarmony.parenthesized;
                  const eff = resolveEffectiveChordNotation(currentMode, currentHarmonies);
                  const bareRaw = selectedHarmony.rawText.replace(/^[([{]+|[)\]}]+$/g, '');
                  const nextRaw = nextParen ? `(${bareRaw})` : bareRaw;
                  const nextDisplay = formatChordSymbol(
                    { ...selectedHarmony, parenthesized: nextParen },
                    eff,
                    'unicode'
                  );
                  commitDiscreteMutation();
                  setSession((prev) =>
                    prev
                      ? {
                          ...prev,
                          harmonies: (prev.harmonies ?? []).map((h) =>
                            h.id === selectedHarmony.id
                              ? {
                                  ...h,
                                  parenthesized: nextParen || undefined,
                                  rawText: nextRaw,
                                  displayText: nextDisplay,
                                  width: Math.max(28, nextDisplay.length * 9 + 8),
                                }
                              : h
                          ),
                        }
                      : prev
                  );
                  setHarmonyEditText(nextRaw);
                }}
                className={`px-1.5 py-1 rounded border text-[11px] font-mono font-bold cursor-pointer ${
                  selectedHarmony.parenthesized
                    ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                ( )
              </button>
              <button
                type="button"
                title={isEn ? 'Apply chord change' : 'Akkordänderung übernehmen'}
                onClick={applySelectedHarmonyEdit}
                className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-[11px] font-medium cursor-pointer"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => {
                  commitDiscreteMutation();
                  setSession((prev) =>
                    prev
                      ? {
                          ...prev,
                          harmonies: (prev.harmonies ?? []).filter(
                            (h) => h.id !== selectedHarmony.id
                          ),
                        }
                      : prev
                  );
                  setSelectedHarmonyId(null);
                  setHarmonyEditText('');
                }}
                aria-label={isEn ? 'Delete chord' : 'Akkord löschen'}
                title={isEn ? 'Delete chord' : 'Akkord löschen'}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-slate-600">
                {isEn ? 'Move to note:' : 'An Note verschieben:'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveSelectedHarmonyToNeighborNote(-1)}
                  title={
                    isEn
                      ? 'Move chord to previous note (Alt+↓)'
                      : 'Akkord zur vorherigen Note verschieben (Alt+↓)'
                  }
                  className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-[11px] text-slate-700 cursor-pointer"
                >
                  {isEn ? '← Prev note' : '← Vorh. Note'}
                </button>
                <button
                  type="button"
                  onClick={() => moveSelectedHarmonyToNeighborNote(1)}
                  title={
                    isEn
                      ? 'Move chord to next note (Alt+↑)'
                      : 'Akkord zur nächsten Note verschieben (Alt+↑)'
                  }
                  className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-[11px] text-slate-700 cursor-pointer"
                >
                  {isEn ? 'Next note →' : 'Nächste Note →'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Manual add preset */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5">
          <label htmlFor="harmony-draft-input" className="block font-medium text-slate-700 text-[11px]">
            {isEn
              ? 'Template for "+" click above a staff:'
              : 'Vorlage für „+“-Klick über einer Notenzeile:'}
          </label>
          <input
            id="harmony-draft-input"
            type="text"
            value={harmonyDraftText}
            onChange={(e) => setHarmonyDraftText(e.target.value)}
            placeholder={
              isEn
                ? 'e.g. C, (Gm), Am7, Bb, F#, Eb/Bb'
                : 'z.B. C, (Gm), Am7, H7, B, Fis, Es/B'
            }
            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <p className="text-[10px] text-slate-500">
            {isEn ? (
              <>
                After adding, inline editing opens immediately. Chips can be dragged freely (X/Y),
                double-clicked to edit, and wrapped in <span className="font-mono">(...)</span>.
              </>
            ) : (
              <>
                Nach dem Hinzufügen öffnet sich direkt die Inline-Eingabe (markiert zum
                Überschreiben). Chips lassen sich frei (X/Y) verschieben, per Doppelklick
                bearbeiten und mit <span className="font-mono">(...)</span> klammern.
              </>
            )}
          </p>
        </div>

        {/* List header with Prev/Next navigation */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-700 tabular-nums">
            {isEn ? 'Detected chords' : 'Erkannte Akkorde'}: {currentHarmonies.length}
          </span>
          {currentHarmonies.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => selectNeighborHarmony(-1)}
                title={wt.previousItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {isEn ? '← Prev' : '← Vorherige'}
              </button>
              <button
                type="button"
                onClick={() => selectNeighborHarmony(1)}
                title={wt.nextItemTitle}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                {isEn ? 'Next →' : 'Nächste →'}
              </button>
            </div>
          )}
        </div>

        {/* List of current harmonies (click selects, double-click edits inline) */}
        <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-0.5">
          {currentHarmonies.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-2 text-center border border-dashed border-slate-200 rounded-lg">
              {isEn ? 'No chord symbols yet.' : 'Noch keine Akkordsymbole vorhanden.'}
            </p>
          ) : (
            currentHarmonies.map((h) => {
              const isSel = h.id === selectedHarmonyId;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    handleSelectHarmony(h.id);
                    setHarmonyError(null);
                  }}
                  onDoubleClick={() => {
                    handleSelectHarmony(h.id);
                    setEditingHarmonyId(h.id);
                    setHarmonyError(null);
                  }}
                  title={
                    isEn
                      ? 'Click: Select · Double-click / F2: Edit inline on score'
                      : 'Klick: Auswählen · Doppelklick / F2: Inline im Blatt bearbeiten'
                  }
                  className={`w-full px-2.5 py-1.5 rounded border text-left flex items-center justify-between gap-2 cursor-pointer ${
                    isSel
                      ? 'bg-red-50 border-red-400 text-red-950'
                      : 'bg-white border-emerald-200 text-slate-800 hover:bg-emerald-50/50'
                  }`}
                >
                  <span className="font-semibold">{h.displayText}</span>
                  <span className="text-[10px] text-slate-500">
                    {h.source === 'ocr' && typeof h.confidence === 'number'
                      ? `OCR ${h.confidence}%`
                      : isEn
                        ? 'Manual'
                        : 'Manuell'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {!inControl && (
          <p className="text-[10px] text-slate-500 border-t border-slate-200 pt-2">
            {isEn ? (
              <>
                Exported as MusicXML 4.0 <code className="font-mono">&lt;harmony&gt;</code>. Lyrics
                follow in Step 14.
              </>
            ) : (
              <>
                Exportiert als MusicXML-4.0-<code className="font-mono">&lt;harmony&gt;</code>.
                Liedtexte folgen in Schritt 14.
              </>
            )}
          </p>
        )}
      </div>
    );
  };

  const renderCompactMeasureChecklist = () => {
    if (!session) return null;
    const isEn = uiLanguage === 'en';

    const selectMeasureNotesAndRests = (
      notes: GuidedNotehead[],
      rests: GuidedRest[]
    ) => {
      const fn = notes
        .filter((n) => voiceFilter === 'all' || getNoteheadVoices(n).includes(voiceFilter))
        .map((n) => n.id);
      const fr = rests
        .filter((r) => voiceFilter === 'all' || getRestVoices(r).includes(voiceFilter))
        .map((r) => r.id);
      clearOtherControlSelections('notehead');
      setSelectedNoteheadIds(fn);
      setAnchorNoteheadId(fn[0] ?? null);
      setSelectedRestIds(fr);
      setAnchorRestId(fr[0] ?? null);
    };

    const grouped: Array<{
      key: string;
      measureNumber: number;
      isPickup: boolean;
      accoladeIndex: number;
      cells: typeof measureAnalysis.measures;
    }> = [];
    const byKey = new Map<string, (typeof grouped)[number]>();
    measureAnalysis.measures.forEach((m) => {
      const k = `${m.accoladeIndex}:${m.colIndex}`;
      let g = byKey.get(k);
      if (!g) {
        g = {
          key: k,
          measureNumber: m.measureNumber,
          isPickup: m.isPickup,
          accoladeIndex: m.accoladeIndex,
          cells: [],
        };
        byKey.set(k, g);
        grouped.push(g);
      }
      g.cells.push(m);
    });

    return (
      <div className="space-y-1">
        <span className="block font-medium text-slate-700">
          {isEn
            ? 'Measure checklist (click centers measure):'
            : 'Takt-Checkliste (Klick zentriert Takt):'}
        </span>
        <div className="border border-slate-200 rounded-lg max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
          {grouped.length === 0 ? (
            <p className="text-[11px] text-slate-500 px-3 py-2 text-center">
              {isEn ? 'No measures detected.' : 'Keine Takte erkannt.'}
            </p>
          ) : (
            grouped.map((g) => {
              const refCell = g.cells[0];
              const measureTitle = `${
                g.isPickup
                  ? isEn
                    ? 'Pickup'
                    : 'Auftakt'
                  : isEn
                    ? `Measure ${g.measureNumber}`
                    : `Takt ${g.measureNumber}`
              } - A${g.accoladeIndex}`;

              return (
                <div
                  key={g.key}
                  className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 hover:bg-slate-50/70"
                >
                  <button
                    type="button"
                    title={
                      isEn
                        ? `Center and select ${measureTitle}`
                        : `${measureTitle} zentrieren und auswählen`
                    }
                    onClick={() => {
                      if (refCell) focusPoint(refCell.midX, refCell.badgeY + 40);
                      selectMeasureNotesAndRests(
                        g.cells.flatMap((c) => c.notes),
                        g.cells.flatMap((c) => c.rests)
                      );
                    }}
                    className="font-mono font-medium text-slate-800 hover:text-blue-700 text-left cursor-pointer shrink-0"
                  >
                    {measureTitle}
                  </button>
                  <div className="flex flex-wrap items-center gap-1 justify-end">
                    {g.cells.map((c) => {
                      const expB = c.expectedBeats ?? measureAnalysis.expectedBeats;
                      const showTrackPrefix = measureAnalysis.hasMultiTrack || g.cells.length > 1;
                      const statusText = c.missingSegment
                        ? '?'
                        : c.ok
                          ? '✓'
                          : c.hasVoice2
                            ? `${c.voice1Beats}/${expB}·${c.voice2Beats}/${expB}`
                            : `${c.voice1Beats}/${expB}`;
                      return (
                        <button
                          key={`${g.key}-${c.systemId}`}
                          type="button"
                          title={`${
                            c.partName ||
                            (isEn ? `Staff ${c.trackIndex}` : `Spur ${c.trackIndex}`)
                          }: ${
                            c.missingSegment
                              ? isEn
                                ? 'Missing barline'
                                : 'Fehlender Taktstrich'
                              : `${c.voice1Beats}/${expB} ${isEn ? 'beats' : 'Schläge'}`
                          }`}
                          onClick={() => {
                            focusPoint(c.midX, c.badgeY + 40);
                            selectMeasureNotesAndRests(c.notes, c.rests);
                          }}
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
                            c.ok
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {showTrackPrefix && (
                            <span className="text-slate-600 font-semibold">S{c.trackIndex}</span>
                          )}
                          <span>{statusText}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  shortcutHandlerRef.current = (e: KeyboardEvent) => {
    if (isEditableKeyboardTarget(e.target)) {
      return;
    }
    if (
      editingHarmonyId !== null ||
      editingLyricCell !== null ||
      autoDetectState.isOpen ||
      document.querySelector('[role="dialog"]')
    ) {
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    const lowerKey = e.key.toLowerCase();

    if (e.key === 'Escape') {
      setSelectedSystemIds([]);
      setAnchorSystemId(null);
      setSelectedBarlineIds([]);
      setAnchorBarlineId(null);
      setSelectedNoteheadIds([]);
      setAnchorNoteheadId(null);
      setSelectedBeamIds([]);
      setAnchorBeamId(null);
      setSelectedRestIds([]);
      setAnchorRestId(null);
      setSelectedArcIds([]);
      setAnchorArcId(null);
      setSelectedClefSystemIds([]);
      setAnchorClefSystemId(null);
      setSelectedKeyBoxSystemIds([]);
      setAnchorKeyBoxSystemId(null);
      setSelectedTimeSignatureSystemIds([]);
      setAnchorTimeSignatureSystemId(null);
      setSelectedHarmonyId(null);
      setEditingHarmonyId(null);
      setSelectedLyricId(null);
      setSelectedLyricRowIds([]);
      setAnchorLyricRowId(null);
      setSelectedLyricBandIds([]);
      setAnchorLyricBandId(null);
      setEditingLyricCell(null);
      setPendingArcStartNoteId(null);
      return;
    }

    // Ctrl/Cmd shortcuts
    if (mod && !e.altKey) {
      if (lowerKey === 'z' && !e.shiftKey) {
        if (activeStep >= 2 && activeStep <= 14 && omrStep !== null && session) {
          e.preventDefault();
          if (canUndo) handleUndo();
        }
        return;
      }
      if (lowerKey === 'y' || (lowerKey === 'z' && e.shiftKey)) {
        if (activeStep >= 2 && activeStep <= 14 && omrStep !== null && session) {
          e.preventDefault();
          if (canRedo) handleRedo();
        }
        return;
      }
      if (lowerKey === 'a' && !e.shiftKey) {
        if (activeStep >= 2 && activeStep <= 14 && omrStep !== null && session) {
          e.preventDefault();
          handleSelectAll();
        }
        return;
      }
      if (activeStep >= 2 && activeStep <= 14 && omrStep !== null && session) {
        if (e.key === '0' || e.code === 'Numpad0') {
          e.preventDefault();
          triggerCanvasFitMode('fit-page');
          return;
        }
        if (e.key === '1' || e.code === 'Numpad1') {
          e.preventDefault();
          triggerCanvasFitMode('fit-width');
          return;
        }
        if (e.key === '2' || e.code === 'Numpad2') {
          e.preventDefault();
          triggerCanvasFitMode('fit-height');
          return;
        }
      }
      if (!e.shiftKey && e.key === 'ArrowLeft') {
        if (activeStep > 1 && !isStepLoading) {
          e.preventDefault();
          handleGoToPreviousStep();
        }
        return;
      }
      if (!e.shiftKey && e.key === 'ArrowRight') {
        if (activeStep < 15 && !isStepLoading) {
          const canAdvance =
            activeStep === 1
              ? Boolean(sourceBase64 && !isSourceLoading)
              : Boolean(session && !(omrStep === 1 && session.systems.length === 0));
          if (canAdvance) {
            e.preventDefault();
            void handleConfirmAndAdvance();
          }
        }
        return;
      }
      return;
    }

    // ^ -> Toggle side panel (EN Shift+6 '^' and DE QWERTZ top-left dead key '^')
    if (
      !mod &&
      !e.altKey &&
      (e.key === '^' || (e.code === 'Backquote' && e.key === 'Dead' && !e.shiftKey))
    ) {
      if (activeStep >= 2) {
        e.preventDefault();
        setIsFullscreenPanelOpen((prev) => !prev);
      }
      return;
    }

    if (activeStep < 2 || activeStep > 14 || omrStep === null || !session) {
      return;
    }

    // F2 -> Inline-edit selected chord (same as double-click)
    if (
      e.key === 'F2' &&
      !mod &&
      !e.altKey &&
      !e.shiftKey &&
      !isCurrentLocked &&
      selectedHarmonyId &&
      (isHarmonyStep || (omrStep === 12 && !isLyricsStep && controlInputMode === 'harmony'))
    ) {
      const target = (session.harmonies ?? []).find((h) => h.id === selectedHarmonyId);
      if (target) {
        e.preventDefault();
        if (isHarmonyStep && showHarmonySearchBands) {
          setShowHarmonySearchBands(false);
        } else if (!isHarmonyStep && toolMode === 'add') {
          setToolMode('select');
        }
        setHarmonyError(null);
        setHarmonyEditText(target.rawText);
        setEditingHarmonyId(target.id);
        focusPoint(target.x + Math.max(24, target.width) / 2, target.y + target.height / 2);
        return;
      }
    }

    // Alt + ArrowLeft / ArrowRight -> Prev / Next element
    if (e.altKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const dir: -1 | 1 = e.key === 'ArrowLeft' ? -1 : 1;
      if (omrStep === 1) {
        selectNeighborSystem(dir);
      } else if (omrStep === 2) {
        selectNeighborBarline(dir);
      } else if (
        omrStep === 3 ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'clef')
      ) {
        selectNeighborClef(dir);
      } else if (
        omrStep === 4 ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'key')
      ) {
        selectNeighborKeyBox(dir);
      } else if (
        omrStep === 5 ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'time')
      ) {
        selectNeighborTimeSignature(dir);
      } else if (
        omrStep === 6 ||
        omrStep === 7 ||
        omrStep === 8 ||
        (omrStep === 11 && !isHarmonyStep) ||
        (omrStep === 12 &&
          !isLyricsStep &&
          (controlInputMode === 'note' || controlInputMode === 'accidental'))
      ) {
        selectNeighborNotehead(dir);
      } else if (
        omrStep === 9 ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'rest')
      ) {
        selectNeighborRest(dir);
      } else if (
        omrStep === 10 ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'arc')
      ) {
        selectNeighborArc(dir);
      } else if (
        isHarmonyStep ||
        (omrStep === 12 && !isLyricsStep && controlInputMode === 'harmony')
      ) {
        selectNeighborHarmony(dir);
      }
      return;
    }

    // Alt + ArrowUp / ArrowDown -> step-specific increase / decrease
    if (e.altKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const delta: -1 | 1 = e.key === 'ArrowUp' ? 1 : -1;
      if (!isCurrentLocked && toolMode !== 'add') {
        if (omrStep === 2 && selectedBarlines.length > 0) {
          const order: BarlineKind[] = ['single', 'double', 'final', 'repeat-start', 'repeat-end'];
          const curIdx = Math.max(0, order.indexOf(selectedBarlines[0].kind));
          const nextKind = order[(curIdx + delta + order.length) % order.length];
          e.preventDefault();
          updateSelectedBarlinesKind(nextKind);
          return;
        }
        if (
          (omrStep === 3 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'clef')) &&
          session.systems.length > 0
        ) {
          const order: ClefType[] = ['treble', 'bass', 'alto'];
          const targetIds = selectedClefSystemIds.length > 0 ? selectedClefSystemIds : undefined;
          const firstSysId = targetIds ? targetIds[0] : session.systems[0]?.id;
          const curClef = session.clefs.find((c) => c.systemId === firstSysId)?.clef ?? 'treble';
          const curIdx = Math.max(0, order.indexOf(curClef));
          const nextClef = order[(curIdx + delta + order.length) % order.length];
          e.preventDefault();
          updateClefs(nextClef, targetIds);
          return;
        }
        if (
          (omrStep === 4 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'key')) &&
          session.systems.length > 0
        ) {
          const targetIds =
            selectedKeyBoxSystemIds.length > 0 ? selectedKeyBoxSystemIds : undefined;
          const firstSysId = targetIds ? targetIds[0] : session.systems[0]?.id;
          const curFifths = firstSysId
            ? getSystemKeyFifths(firstSysId, session.keyBoxes, session.keyFifths)
            : session.keyFifths;
          const nextFifths = Math.max(-7, Math.min(7, curFifths + delta));
          e.preventDefault();
          updateKeyFifths(nextFifths, targetIds);
          return;
        }
        if (
          (omrStep === 5 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'time')) &&
          session.systems.length > 0
        ) {
          const targetIds =
            selectedTimeSignatureSystemIds.length > 0 ? selectedTimeSignatureSystemIds : undefined;
          const effMap = resolveEffectiveTimeSignaturesBySystem(
            session.systems,
            session.timeSignature,
            session.timeSignatures
          );
          const firstSysId = targetIds ? targetIds[0] : session.systems[0]?.id;
          const curBeats =
            (firstSysId ? effMap.get(firstSysId)?.beats : undefined) ?? session.timeSignature.beats;
          const curIdx = ALLOWED_TIME_BEATS.indexOf(
            curBeats as (typeof ALLOWED_TIME_BEATS)[number]
          );
          const nextIdx = Math.max(
            0,
            Math.min(ALLOWED_TIME_BEATS.length - 1, (curIdx >= 0 ? curIdx : 2) + delta)
          );
          e.preventDefault();
          updateTimeSignatures({ beats: ALLOWED_TIME_BEATS[nextIdx] }, targetIds);
          return;
        }
        if (omrStep === 6 && selectedNoteheadIds.length > 0) {
          e.preventDefault();
          updateSelectedNoteheads((nh) => ({
            staffPos: Math.max(-8, Math.min(16, nh.staffPos + delta)),
          }));
          return;
        }
        if (
          (omrStep === 7 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'note')) &&
          selectedNoteheads.length > 0 &&
          selectedRestIds.length === 0
        ) {
          const order: NoteType[] = [
            '64th',
            '32nd',
            '16th',
            'eighth',
            'quarter',
            'half',
            'whole',
          ];
          const curIdx = order.indexOf(selectedNoteheads[0].noteType);
          const nextIdx = Math.max(0, Math.min(order.length - 1, (curIdx >= 0 ? curIdx : 4) + delta));
          e.preventDefault();
          applySelectedNoteDuration(order[nextIdx], true);
          return;
        }
        if (
          (omrStep === 9 || (omrStep === 12 && !isLyricsStep && controlInputMode === 'rest')) &&
          selectedRests.length > 0
        ) {
          const order: NoteType[] = [
            '64th',
            '32nd',
            '16th',
            'eighth',
            'quarter',
            'half',
            'whole',
          ];
          const curIdx = order.indexOf(selectedRests[0].restType);
          const nextIdx = Math.max(0, Math.min(order.length - 1, (curIdx >= 0 ? curIdx : 4) + delta));
          e.preventDefault();
          updateSelectedRests({ restType: order[nextIdx] });
          return;
        }
        if (
          (isHarmonyStep || (omrStep === 12 && !isLyricsStep && controlInputMode === 'harmony')) &&
          !(isHarmonyStep && showHarmonySearchBands) &&
          selectedHarmonyId
        ) {
          e.preventDefault();
          moveSelectedHarmonyToNeighborNote(delta);
          return;
        }
      }
      return;
    }

    if (e.altKey) return;

    // Delete / Backspace -> remove selected
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!isCurrentLocked && selectedDeleteCount > 0 && omrStep !== 3) {
        e.preventDefault();
        handleDeleteSelected();
      }
      return;
    }

    // + -> Add tool (dedicated single binding)
    if (e.key === '+' || e.code === 'NumpadAdd') {
      const canAdd =
        !isCurrentLocked &&
        (!isLyricsStep || showLyricsSearchBands) &&
        omrStep !== 3 &&
        !(omrStep === 12 && !isLyricsStep && controlInputMode === 'clef');
      if (canAdd) {
        e.preventDefault();
        setEraseTargetOverlay('none');
        setToolMode('add');
      }
      return;
    }

    // # -> Sharp accidental (Steps Accidental & Verify if note selected)
    if (e.key === '#') {
      if (
        !isCurrentLocked &&
        ((omrStep === 11 && !isHarmonyStep) || (omrStep === 12 && !isLyricsStep)) &&
        selectedNoteheadIds.length > 0
      ) {
        e.preventDefault();
        updateSelectedNoteheads({ localAccidental: 'sharp' });
      }
      return;
    }

    // . / , -> Increase / Decrease augmentation dots (Steps Duration, Dots, Rests & Verify)
    if (e.key === '.' || e.key === ',') {
      if (!isCurrentLocked && !e.shiftKey) {
        const dotDelta = e.key === '.' ? 1 : -1;
        if ((omrStep === 7 || omrStep === 8) && selectedNoteheadIds.length > 0) {
          e.preventDefault();
          updateSelectedNoteheads((nh) => ({
            dots: Math.min(2, Math.max(0, nh.dots + dotDelta)) as 0 | 1 | 2,
          }));
        } else if (omrStep === 9 && selectedRestIds.length > 0) {
          e.preventDefault();
          updateSelectedRests((r) => ({
            dots: Math.min(2, Math.max(0, r.dots + dotDelta)) as 0 | 1 | 2,
          }));
        } else if (
          omrStep === 12 &&
          !isLyricsStep &&
          (selectedNoteheadIds.length > 0 || selectedRestIds.length > 0)
        ) {
          e.preventDefault();
          if (selectedNoteheadIds.length > 0) {
            updateSelectedNoteheads((nh) => ({
              dots: Math.min(2, Math.max(0, nh.dots + dotDelta)) as 0 | 1 | 2,
            }));
          }
          if (selectedRestIds.length > 0) {
            updateSelectedRests((r) => ({
              dots: Math.min(2, Math.max(0, r.dots + dotDelta)) as 0 | 1 | 2,
            }));
          }
        }
      }
      return;
    }

    if (e.shiftKey) return;

    // b -> Flat accidental (Steps Accidental & Verify if note selected)
    if (lowerKey === 'b') {
      if (
        !isCurrentLocked &&
        ((omrStep === 11 && !isHarmonyStep) || (omrStep === 12 && !isLyricsStep)) &&
        selectedNoteheadIds.length > 0
      ) {
        e.preventDefault();
        updateSelectedNoteheads({ localAccidental: 'flat' });
      }
      return;
    }

    // Single-key tool shortcuts: z (zoom), v (select), d (erase), m (pan)
    if (lowerKey === 'z') {
      e.preventDefault();
      const nextMode: OverlayToolMode =
        toolMode === 'zoom' ? prevNonZoomToolRef.current : 'zoom';
      setEraseTargetOverlay('none');
      setToolMode(nextMode);
    } else if (lowerKey === 'v') {
      e.preventDefault();
      setEraseTargetOverlay('none');
      setToolMode('select');
    } else if (lowerKey === 'm') {
      e.preventDefault();
      setEraseTargetOverlay('none');
      setToolMode('pan');
    } else if (lowerKey === 'd') {
      const canErase =
        !isCurrentLocked &&
        (!isLyricsStep || showLyricsSearchBands) &&
        omrStep !== 3 &&
        !(omrStep === 12 && !isLyricsStep && controlInputMode === 'clef');
      if (canErase) {
        e.preventDefault();
        setEraseTargetOverlay('none');
        setToolMode('erase');
      }
    }
  };

  const renderBreadcrumbBar = () => (
    <header className="w-full shrink-0 bg-white border-b border-slate-200 px-3 pt-1.5 pb-1 flex items-start gap-2 relative z-30">
      {showPageJumpControl && (
        <div
          className="h-8 flex items-center gap-1.5 pr-2.5 border-r border-slate-200 shrink-0 text-xs"
          title={wt.processedPdfPagesTitle(processedPageNumbers.join(', '), activePdfPageKey)}
        >
          <span className="text-slate-600 font-medium whitespace-nowrap">{wt.pageWord}</span>
          <input
            type="number"
            aria-label={wt.jumpToPageAria}
            min={1}
            max={processedPageNumbers.length}
            value={pageJumpInput}
            onChange={(e) => setPageJumpInput(e.target.value)}
            onBlur={commitPageJumpInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="w-11 h-7 px-1.5 text-center font-mono tabular-nums text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
            /{processedPageNumbers.length}
          </span>
        </div>
      )}

      <nav
        ref={breadcrumbNavRef}
        aria-label={wt.workflowAria}
        className="flex-1 min-w-0 overflow-x-auto pb-0.5"
      >
        <ol className="flex items-center gap-1 min-w-max h-8">
          {STEPS_META.map((step, idx) => {
            const isCompleted = lockedSteps.has(step.id);
            const isActive = activeStep === step.id;
            const isReachable =
              step.id <= maxReachedStep &&
              (step.id === 1 || (step.id === 15 ? combinedScore !== null : session !== null));

            return (
              <React.Fragment key={step.id}>
                <li className="flex items-center">
                  <button
                    ref={(el) => {
                      breadcrumbBtnRefs.current[step.id] = el;
                    }}
                    type="button"
                    disabled={!isReachable || isStepLoading || isSourceLoading || isNextPageLoading}
                    title={step.title}
                    onClick={() => handleBreadcrumbJump(step.id)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-blue-700 text-white'
                        : isCompleted
                          ? 'bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer'
                          : isReachable
                            ? 'bg-blue-50 text-blue-800 hover:bg-blue-100 cursor-pointer'
                            : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono tabular-nums">{step.id}.</span>
                    <span>{step.short}</span>
                    {isCompleted && (
                      <Check
                        className={`w-3.5 h-3.5 ${isActive ? 'text-blue-100' : 'text-emerald-600'}`}
                        aria-label={wt.completedAria}
                      />
                    )}
                  </button>
                </li>
                {idx < STEPS_META.length - 1 && (
                  <li aria-hidden="true" className="text-slate-300 flex items-center">
                    <ChevronRight className="w-3.5 h-3.5" />
                  </li>
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </nav>
      <div className="shrink-0 h-8 flex items-center gap-2">
        {headerEndSlot}
      </div>
    </header>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full overflow-hidden">
      {/* Full-width top Step Breadcrumb Bar + Fullscreen + Settings */}
      {renderBreadcrumbBar()}
      {topBanner && <div className="shrink-0 w-full">{topBanner}</div>}

      {/* STEP 1: UPLOAD DIALOG */}
      {activeStep === 1 && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 flex flex-col">
          <section className="w-full grow shrink-0 basis-auto bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5">
          <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.svg"
                alt="ScoreBridge OMR"
                className="w-10 h-10 rounded-lg shadow-xs shrink-0"
              />
              <div>
                <h2 className="text-lg font-semibold text-slate-900">{stepMeta.title}</h2>
                <p className="text-sm text-slate-600 mt-0.5">{stepMeta.subtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {SAMPLE_SHEETS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isCurrentLocked || isSourceLoading || isStepLoading}
                  title={`${wt.trySamplePrefix} ${sample.title}`}
                  onClick={() => onSelectSample(sample.id)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                >
                  {wt.trySamplePrefix} {sample.title.split('(')[0].trim()}
                </button>
              ))}
            </div>
          </div>

          {isAppendingPage && (
            <div className="shrink-0 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
              <span className="font-medium">
                {wt.appendModeBanner(pendingAppendPageKey ?? activePdfPageKey)}
              </span>
              <button
                type="button"
                title={wt.appendModeCancel}
                onClick={handleCancelAppendPage}
                className="px-3 py-1 rounded-md border border-blue-300 bg-white hover:bg-blue-100 text-blue-800 font-medium whitespace-nowrap cursor-pointer"
              >
                {wt.appendModeCancel}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch lg:grow lg:shrink-0 lg:basis-auto">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => {
                if (!isCurrentLocked && !isSourceLoading && !isStepLoading) {
                  fileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-lg p-6 flex flex-col items-center justify-center text-center transition-colors min-h-[200px] lg:h-full ${
                isCurrentLocked || isSourceLoading || isStepLoading
                  ? 'border-slate-200 bg-slate-50/60 opacity-70 cursor-not-allowed'
                  : 'border-slate-300 hover:border-blue-600 bg-slate-50/70 hover:bg-blue-50/30 cursor-pointer'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                disabled={isCurrentLocked || isSourceLoading || isStepLoading}
                accept="image/png,image/jpeg,image/webp,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onSelectFile(file);
                  e.target.value = '';
                  e.currentTarget.blur();
                  restoreDesktopWindowFocus();
                  window.setTimeout(restoreDesktopWindowFocus, 60);
                }}
              />
              {isSourceLoading ? (
                <>
                  <Loader2 className="w-6 h-6 text-blue-700 animate-spin mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-900">{wt.preparingFile}</p>
                </>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-blue-700 mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-900">
                    {wt.dropzoneTitle}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {wt.dropzoneSubtitle}
                  </p>
                </>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3 flex-1">
                <div className="shrink-0 flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-700">{wt.activeSource}</p>
                    <p className="text-xs font-mono text-slate-800 truncate">
                      {sourceFilename || wt.noFileLoaded}
                    </p>
                  </div>
                  {!isCurrentLocked && (
                    <button
                      type="button"
                      disabled={!canClearCurrentStep}
                      onClick={handleClearCurrentStep}
                      title={wt.clearAllTitle}
                      className="text-[11px] font-medium text-red-700 hover:text-red-800 disabled:text-slate-300 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>{wt.clearAll}</span>
                    </button>
                  )}
                </div>

                {pdfFile && pdfPageCount > 1 && (
                  <div className="shrink-0 flex items-center gap-2 text-xs tabular-nums">
                    <span className="text-slate-600">{wt.pdfPageLabel}</span>
                    <button
                      type="button"
                      disabled={isCurrentLocked || pdfPage <= 1 || isSourceLoading || isStepLoading}
                      title={wt.prevPdfPageAria}
                      aria-label={wt.prevPdfPageAria}
                      onClick={() => onChangePdfPage(pdfPage - 1)}
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      ‹
                    </button>
                    <span className="text-slate-800 font-mono">
                      {pdfPage} / {pdfPageCount}
                    </span>
                    <button
                      type="button"
                      disabled={isCurrentLocked || pdfPage >= pdfPageCount || isSourceLoading || isStepLoading}
                      title={wt.nextPdfPageAria}
                      aria-label={wt.nextPdfPageAria}
                      onClick={() => onChangePdfPage(pdfPage + 1)}
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      ›
                    </button>
                  </div>
                )}

                {sourceBase64 ? (
                  <div className="relative flex-1 min-h-[256px] overflow-hidden">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <img
                        src={sourceBase64}
                        alt={wt.previewAlt}
                        className="max-w-full max-h-full w-auto h-auto object-contain border border-slate-200 rounded-md bg-white"
                      />
                    </div>
                    {isMultiPagePdf && completedPdfPages.includes(pdfPage) && (
                      <div
                        className="absolute inset-0 flex items-center justify-center pointer-events-none"
                        aria-label={wt.pageCompletedAria(pdfPage)}
                      >
                        <Check
                          className="w-24 h-24 text-emerald-500/60 drop-shadow-[0_1px_4px_rgba(255,255,255,0.9)]"
                          strokeWidth={3}
                          aria-hidden="true"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="border border-slate-200 bg-white/70 rounded-md flex-1 min-h-[256px] flex items-center justify-center text-xs text-slate-400">
                    {wt.previewPlaceholder}
                  </div>
                )}
              </div>

              {!isCurrentLocked && (
                <div className="space-y-2 shrink-0">
                  {renderAutoDetectGroup(false)}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled
                      title={wt.back}
                      className="py-2.5 px-3 bg-slate-100 border border-slate-200 text-slate-400 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap cursor-not-allowed"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      <span>{wt.back}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!sourceBase64 || isSourceLoading || isStepLoading}
                      title={wt.advanceToStep(2)}
                      onClick={handleConfirmAndAdvance}
                      className="py-2.5 px-3 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isStepLoading && !autoDetectState.isOpen ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>{wt.detecting}</span>
                        </>
                      ) : (
                        <>
                          <span>{wt.next}</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {(sourceError || stepError) && (
            <div
              role="alert"
              className="shrink-0 bg-red-50 border border-red-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {uiLanguage === 'de' ? 'Verarbeitung fehlgeschlagen' : 'Processing failed'}
                </p>
                <p className="text-red-700 mt-0.5">{sourceError || stepError}</p>
              </div>
            </div>
          )}
          </section>
        </div>
      )}

      {/* STEPS 2..14: FULL-SPACE OVERLAY CANVAS + DOCKED RIGHT INSPECTOR / STEP 15: SCORE PREVIEW + MENU */}
      {activeStep >= 2 && session && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">

          <div className="flex-1 min-h-0 flex flex-row w-full overflow-hidden">
            {activeStep === 15 && combinedScore ? (
              <ConfirmedScoreWorkspace
                score={combinedScore}
                onChangeScore={handleScoreEditedInStep13}
                isFullscreenPanelOpen={isFullscreenPanelOpen}
                onToggleFullscreenPanel={() => setIsFullscreenPanelOpen((prev) => !prev)}
                sidePanelWidth={sidePanelWidth}
                isResizingSidePanel={isResizingSidePanel}
                onSidePanelResizePointerDown={startSidePanelResize}
                onSidePanelResizeDoubleClick={resetSidePanelWidth}
                onSidePanelResizeKeyDown={handleSidePanelKeyDown}
                pdfFile={pdfFile}
                pdfPageCount={pdfPageCount}
                currentPdfPage={activePdfPageKey}
                processedPdfPages={processedPageNumbers}
                completedPdfPages={completedPdfPages}
                isNextPageLoading={isNextPageLoading}
                nextPageError={nextPageError}
                onConfirmNextPdfPage={handleConfirmNextPdfPage}
                onUploadNextPage={handleUploadNextPage}
              />
            ) : omrStep ? (
              <>
          <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col">
            <GuidedOverlayCanvas
              fitCommand={canvasFitCommand}
              isFullscreenPanelOpen={isFullscreenPanelOpen}
              onToggleFullscreenPanel={() => setIsFullscreenPanelOpen((prev) => !prev)}
              imageWidth={session.imageWidth}
              imageHeight={session.imageHeight}
              normalizedPngDataUrl={session.normalizedPngDataUrl}
              activeStep={omrStep}
              savedOmrSteps={savedOmrSteps}
              isLocked={isCurrentLocked}
              toolMode={toolMode}
              onChangeToolMode={(mode) => {
                setToolMode(mode);
                setEraseTargetOverlay('none');
              }}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canDeleteSelected={!isCurrentLocked && selectedDeleteCount > 0}
              selectedDeleteCount={selectedDeleteCount}
              deleteSelectedLabel={deleteSelectedLabel}
              onDeleteSelected={handleDeleteSelected}
              onEraseElement={handleEraseElement}
              onInteractionStart={handleInteractionStart}
              onInteractionEnd={handleInteractionEnd}
              focusTarget={focusTarget}
              voiceFilter={omrStep === 12 && !isLyricsStep ? voiceFilter : 'all'}
              voiceDisplayMode={omrStep === 12 && !isLyricsStep ? voiceDisplayMode : 'filter'}
              barlineInputPreset={barlineInputPreset}
              coupleAccoladeBarlines={coupleAccoladeBarlines}
              stemAddToolKind={stemAddToolKind}
              stemInputPreset={stemInputPreset}
              beamInputPreset={beamInputPreset}
              dotInputPreset={dotInputPreset}
              restInputPreset={restInputPreset}
              controlInputMode={controlInputMode}
              arcInputPreset={arcInputPreset}
              accidentalInputPreset={accidentalInputPreset}
              pendingBeamStartNoteId={pendingBeamStartNoteId}
              onApplyNoteheadInput={handleApplyNoteheadInput}
              onPickBeamNote={handlePickBeamNote}
              onAddArcBetween={handleAddArcBetween}
              systems={session.systems}
              barlines={session.barlines}
              noteheads={session.noteheads}
              ledgerLines={session.ledgerLines ?? []}
              showLedgerLines={showLedgerLines}
              beamSpans={session.beamSpans ?? []}
              showBeamSpans={showBeamSpans}
              eraseTargetOverlay={
                omrStep >= 6 && !isCurrentLocked ? eraseTargetOverlay : 'none'
              }
              onEraseLedgerLine={(id) => {
                handleInteractionStart();
                setSession((prev) =>
                  prev
                    ? { ...prev, ledgerLines: (prev.ledgerLines ?? []).filter((ll) => ll.id !== id) }
                    : prev
                );
                handleInteractionEnd();
              }}
              onEraseBeamSpan={(id) => {
                handleInteractionStart();
                setSession((prev) =>
                  prev
                    ? { ...prev, beamSpans: (prev.beamSpans ?? []).filter((bs) => bs.id !== id) }
                    : prev
                );
                handleInteractionEnd();
              }}
              beams={session.beams ?? []}
              rests={session.rests ?? []}
              arcs={session.arcs ?? []}
              clefs={session.clefs}
              keyFifths={session.keyFifths}
              keyBoxes={session.keyBoxes}
              timeSignature={session.timeSignature}
              timeSignatures={session.timeSignatures}
              selectedSystemIds={selectedSystemIds}
              selectedBarlineIds={selectedBarlineIds}
              selectedNoteheadIds={selectedNoteheadIds}
              selectedBeamIds={selectedBeamIds}
              selectedRestIds={selectedRestIds}
              selectedArcIds={selectedArcIds}
              selectedClefSystemIds={selectedClefSystemIds}
              selectedKeyBoxSystemIds={selectedKeyBoxSystemIds}
              selectedTimeSignatureSystemIds={selectedTimeSignatureSystemIds}
              onSelectSystem={handleSelectSystem}
              onSelectBarline={handleSelectBarline}
              onSelectNotehead={handleSelectNotehead}
              onSelectBeam={handleSelectBeam}
              onSelectRest={handleSelectRest}
              onSelectArc={handleSelectArc}
              onSelectClef={handleSelectClef}
              onSelectKeyBox={handleSelectKeyBox}
              onSelectTimeSignature={handleSelectTimeSignature}
              onSelectMarquee={handleSelectMarquee}
              onChangeSystems={(systems) =>
                setSession((prev) => (prev ? { ...prev, systems } : prev))
              }
              onChangeBarlines={(barlines) =>
                setSession((prev) => (prev ? { ...prev, barlines } : prev))
              }
              onChangeNoteheads={(noteheads) =>
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        ...reconcileBeamsAndNoteheads(
                          noteheads,
                          prev.beams ?? [],
                          prev.systems,
                          prev.clefs,
                          prev.keyFifths,
                          prev.keyBoxes
                        ),
                      }
                    : prev
                )
              }
              onChangeBeams={(beams) =>
                setSession((prev) => (prev ? { ...prev, beams } : prev))
              }
              onChangeRests={(rests) =>
                setSession((prev) => (prev ? { ...prev, rests } : prev))
              }
              onChangeArcs={(arcs) =>
                setSession((prev) => (prev ? { ...prev, arcs } : prev))
              }
              onChangeClefs={(clefs) =>
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        clefs,
                        noteheads: recomputeGuidedNoteheads(
                          prev.noteheads,
                          prev.systems,
                          clefs,
                          prev.keyFifths,
                          prev.keyBoxes
                        ),
                      }
                    : prev
                )
              }
              onChangeKeyBoxes={(keyBoxes) =>
                setSession((prev) => (prev ? { ...prev, keyBoxes } : prev))
              }
              onChangeTimeSignatures={(timeSignatures, nextPrimary) =>
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        timeSignatures,
                        timeSignature: nextPrimary ?? prev.timeSignature,
                      }
                    : prev
                )
              }
              onAddSystemAtRect={(leftX, rightX, topY, bottomY) => {
                commitDiscreteMutation();
                const nextAcc = getNextAccoladeIndex(session.systems);
                const nextSys: GuidedStaffSystem = {
                  id: `sys-${Date.now()}`,
                  leftX,
                  rightX,
                  leftTopY: topY,
                  leftBottomY: bottomY,
                  rightTopY: topY,
                  rightBottomY: bottomY,
                  lineThickness: 2,
                  accoladeIndex: nextAcc,
                  trackIndex: 1,
                  staffGroupType: 'single',
                };
                setSession((prev) =>
                  prev
                    ? { ...prev, systems: normalizeAccoladeSystems([...prev.systems, nextSys]) }
                    : prev
                );
                setSelectedSystemIds([nextSys.id]);
                setAnchorSystemId(nextSys.id);
              }}
              onAddBarlineAt={(systemId, x) => {
                commitDiscreteMutation();
                const nextBar = {
                  id: `bar-${Date.now()}`,
                  systemId,
                  x,
                  kind: barlineInputPreset,
                };
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        barlines: [...prev.barlines, nextBar].sort((a, b) => a.x - b.x),
                      }
                    : prev
                );
                setSelectedBarlineIds([nextBar.id]);
                setAnchorBarlineId(nextBar.id);
              }}
              onAddNoteheadAt={(systemId, x, staffPos) => {
                const sys = session.systems.find((s) => s.id === systemId);
                if (!sys) return;
                commitDiscreteMutation();
                const y = staffPosToY(sys, x, staffPos);
                const g = getSystemGeometryAtX(sys, x).lineGap;
                const isControlStep = omrStep === 12;
                const pNoteType: NoteType = isControlStep ? stemInputPreset.noteType : 'quarter';
                const pVoices: VoiceNumber[] = clampVoicesForSystem(
                  isControlStep && stemInputPreset.voices.length > 0
                    ? stemInputPreset.voices
                    : ([1] as VoiceNumber[]),
                  sys
                );
                const pStemDir: StemDirection =
                  getSystemVoiceCount(sys) === 1
                    ? getStandardSingleVoiceStemDirection(staffPos, pNoteType)
                    : isControlStep
                      ? deriveStemDirectionFromVoices(pVoices, pNoteType)
                      : getStandardSingleVoiceStemDirection(staffPos, pNoteType);
                const pDots: 0 | 1 | 2 =
                  isControlStep && typeof stemInputPreset.dots === 'number'
                    ? stemInputPreset.dots
                    : 0;
                const pStemSide = isControlStep ? stemInputPreset.stemSide ?? 'auto' : 'auto';
                const newNh: GuidedNotehead = {
                  id: `nh-${Date.now()}`,
                  systemId,
                  x,
                  y,
                  fill: pNoteType === 'whole' || pNoteType === 'half' ? 'hollow' : 'filled',
                  staffPos,
                  preliminaryPitch: { step: 'E', alter: 0, octave: 4 },
                  stemDirection: pStemDir,
                  stemLength: pNoteType === 'whole' ? 0 : Math.round(g * 3),
                  beamLevel: 0,
                  dots: pDots,
                  noteType: pNoteType,
                  durationBeats: noteTypeToBeats(pNoteType, pDots),
                  voices: pVoices,
                  voice: voicesToLegacyVoice(pVoices),
                  upStemSide:
                    pStemSide !== 'auto' && (pStemDir === 'up' || pStemDir === 'both')
                      ? pStemSide
                      : undefined,
                  downStemSide:
                    pStemSide !== 'auto' && (pStemDir === 'down' || pStemDir === 'both')
                      ? pStemSide
                      : undefined,
                  localAccidental: 'none',
                };
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        noteheads: recomputeGuidedNoteheads(
                          [...prev.noteheads, newNh],
                          prev.systems,
                          prev.clefs,
                          prev.keyFifths,
                          prev.keyBoxes
                        ),
                      }
                    : prev
                );
                setSelectedNoteheadIds([newNh.id]);
                setAnchorNoteheadId(newNh.id);
              }}
              onAddRestAt={(systemId, x) => {
                const sys = session.systems.find((s) => s.id === systemId);
                if (!sys) return;
                commitDiscreteMutation();
                const g = getSystemGeometryAtX(sys, x);
                const pVoices = clampVoicesForSystem(
                  restInputPreset.voices.length > 0
                    ? restInputPreset.voices
                    : ([1] as VoiceNumber[]),
                  sys
                );
                const y =
                  restInputPreset.restType === 'whole'
                    ? Math.round(g.lines[1] + g.lineGap * 0.25)
                    : restInputPreset.restType === 'half'
                      ? Math.round(g.lines[2] - g.lineGap * 0.25)
                      : Math.round(g.lines[2]);
                const newRest: GuidedRest = {
                  id: `rest-${Date.now()}`,
                  systemId,
                  x,
                  y,
                  restType: restInputPreset.restType,
                  dots: restInputPreset.dots,
                  durationBeats: noteTypeToBeats(restInputPreset.restType, restInputPreset.dots),
                  voices: pVoices,
                  voice: voicesToLegacyVoice(pVoices),
                };
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        rests: [...(prev.rests ?? []), newRest].sort((a, b) => a.x - b.x),
                      }
                    : prev
                );
                setSelectedRestIds([newRest.id]);
                setAnchorRestId(newRest.id);
              }}
              isHarmonyMode={isHarmonyStep}
              harmonies={session.harmonies ?? []}
              showHarmonySearchBands={isHarmonyStep && showHarmonySearchBands}
              harmonySearchBands={session.harmonySearchBands ?? {}}
              onChangeHarmonySearchBands={(nextBands) =>
                setSession((prev) =>
                  prev ? { ...prev, harmonySearchBands: nextBands } : prev
                )
              }
              selectedHarmonyId={selectedHarmonyId}
              harmonyDraftText={harmonyDraftText}
              editingHarmonyId={editingHarmonyId}
              harmonyEditError={harmonyError}
              onStartEditHarmony={(id) => {
                handleSelectHarmony(id);
                setEditingHarmonyId(id);
                setHarmonyError(null);
              }}
              onCancelEditHarmony={() => {
                setEditingHarmonyId(null);
                setHarmonyError(null);
              }}
              onCommitEditHarmony={(id, nextRawText) => {
                const mode = session.chordNotationMode ?? 'auto';
                const parsed = parseChordSymbol(nextRawText, mode);
                if (!parsed) {
                  setHarmonyError(
                    uiLanguage === 'en'
                      ? `Invalid chord symbol: "${nextRawText}"`
                      : `Ungültiges Akkordsymbol: „${nextRawText}“`
                  );
                  return false;
                }
                const currentList = session.harmonies ?? [];
                const nextEff = resolveEffectiveChordNotation(mode, [
                  ...currentList.filter((h) => h.id !== id),
                  { rawText: parsed.rawText },
                ]);
                const nextDisplay = formatChordSymbol(parsed, nextEff, 'unicode');
                commitDiscreteMutation();
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        harmonies: (prev.harmonies ?? []).map((h) =>
                          h.id === id
                            ? {
                                ...h,
                                rawText: parsed.rawText,
                                displayText: nextDisplay,
                                parenthesized: parsed.parenthesized || undefined,
                                width: Math.max(28, nextDisplay.length * 9 + 8),
                                rootStep: parsed.rootStep,
                                rootAlter: parsed.rootAlter,
                                kind: parsed.kind,
                                kindText: parsed.kindText,
                                bassStep: parsed.bassStep,
                                bassAlter: parsed.bassAlter,
                              }
                            : h
                        ),
                      }
                    : prev
                );
                setHarmonyEditText(parsed.rawText);
                setEditingHarmonyId(null);
                setHarmonyError(null);
                return true;
              }}
              onSelectHarmony={(id) => {
                if (id !== editingHarmonyId) setEditingHarmonyId(null);
                handleSelectHarmony(id);
                setHarmonyError(null);
              }}
              onChangeHarmonies={(next) =>
                setSession((prev) => (prev ? { ...prev, harmonies: next } : prev))
              }
              onAddHarmonyAt={(systemId, x, y, preferredAnchorNoteId) => {
                const sys = session.systems.find((s) => s.id === systemId);
                if (!sys) return;
                const mode = session.chordNotationMode ?? 'auto';
                const parsed = parseChordSymbol(harmonyDraftText || 'C', mode);
                if (!parsed) {
                  setHarmonyError(
                    uiLanguage === 'en'
                      ? `Could not parse chord symbol "${harmonyDraftText}".`
                      : `Akkord „${harmonyDraftText}“ konnte nicht erkannt werden.`
                  );
                  return;
                }
                const effective = resolveEffectiveChordNotation(mode, [
                  ...(session.harmonies ?? []),
                  { rawText: parsed.rawText },
                ]);
                const g = getSystemGeometryAtX(sys, x);
                let anchorNoteId: string | undefined = preferredAnchorNoteId;
                if (!anchorNoteId) {
                  let bestDist = g.lineGap * 5.5;
                  for (const nh of session.noteheads) {
                    if (nh.systemId !== systemId) continue;
                    const d = Math.abs(nh.x - x);
                    if (d < bestDist) {
                      bestDist = d;
                      anchorNoteId = nh.id;
                    }
                  }
                }
                commitDiscreteMutation();
                const displayText = formatChordSymbol(parsed, effective, 'unicode');
                const width = Math.max(28, displayText.length * 9 + 8);
                const newItem: GuidedHarmonyItem = {
                  id: `harm-m-${Date.now()}`,
                  systemId,
                  x: Math.round(Math.max(sys.leftX + 4, x - width / 2)),
                  y: Math.round(y),
                  width,
                  height: Math.max(18, Math.round(g.lineGap * 1.5)),
                  rawText: parsed.rawText,
                  displayText,
                  parenthesized: parsed.parenthesized || undefined,
                  rootStep: parsed.rootStep,
                  rootAlter: parsed.rootAlter,
                  kind: parsed.kind,
                  kindText: parsed.kindText,
                  bassStep: parsed.bassStep,
                  bassAlter: parsed.bassAlter,
                  anchorNoteId,
                  source: 'manual',
                };
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        harmonies: [...(prev.harmonies ?? []), newItem].sort((a, b) => a.x - b.x),
                      }
                    : prev
                );
                setSelectedHarmonyId(newItem.id);
                setHarmonyEditText(newItem.rawText);
                setEditingHarmonyId(newItem.id);
                setHarmonyError(null);
              }}
              isLyricsMode={isLyricsStep}
              lyrics={session.lyrics ?? []}
              showLyricSearchBands={isLyricsStep && showLyricsSearchBands}
              lyricSearchBands={session.lyricSearchBands ?? {}}
              onChangeLyricSearchBands={(nextBands) =>
                setSession((prev) =>
                  prev ? { ...prev, lyricSearchBands: nextBands } : prev
                )
              }
              selectedLyricId={selectedLyricId}
              selectedLyricRowIds={selectedLyricRowIds}
              onSelectLyricRow={(rowId, opts) => {
                handleSelectLyricRow(rowId, opts);
                setLyricError(null);
              }}
              selectedLyricBandIds={selectedLyricBandIds}
              onSelectLyricBand={(systemId, opts) => {
                const { ids, anchor } = computeMultiSelection(
                  orderedSystemIds,
                  selectedLyricBandIds,
                  anchorLyricBandId,
                  systemId,
                  opts
                );
                setSelectedLyricBandIds(ids);
                setAnchorLyricBandId(anchor);
              }}
              onAddHarmonyBandForSystem={handleAddHarmonyBandForSystem}
              onDeleteHarmonyBand={handleDeleteHarmonyBand}
              onAddKeyBoxForSystem={handleAddKeyBoxForSystem}
              onAddTimeSignatureForSystem={handleAddTimeSignatureForSystem}
              timeSignatureInputPreset={timeSignatureInputPreset}
              onAddLyricBandForSystem={handleAddLyricBandForSystem}
              onDeleteLyricBand={handleDeleteLyricBand}
              onResizeLyricBandEnd={async (affectedSystemIds) => {
                const cur = sessionRef.current;
                if (!cur || affectedSystemIds.length === 0) return;
                const reqBands: Record<string, LyricSearchBand> = {};
                for (const sys of cur.systems) {
                  const b = cur.lyricSearchBands?.[sys.id];
                  if (!b) continue;
                  // Omit existing rows for resized bands so backend re-clusters all rows in new [topY, bottomY]
                  reqBands[sys.id] = affectedSystemIds.includes(sys.id)
                    ? { topY: b.topY, bottomY: b.bottomY }
                    : b;
                }
                try {
                  const data = await detectLyricBands({
                    sessionId: cur.sessionId,
                    fileBase64: sourceBase64 ?? undefined,
                    mimeType: sourceMimeType ?? undefined,
                    filename: cur.filename,
                    systems: cur.systems,
                    clefs: cur.clefs,
                    keyBoxes: cur.keyBoxes,
                    timeSignature: cur.timeSignature,
                    timeSignatures: cur.timeSignatures,
                    barlines: cur.barlines,
                    beams: cur.beams ?? [],
                    arcs: cur.arcs ?? [],
                    noteheads: cur.noteheads,
                    harmonies: cur.harmonies ?? [],
                    chordSearchBands: cur.harmonySearchBands,
                    searchBands: reqBands,
                  });
                  if (!data.resolvedSearchBands) return;
                  setSession((prev) => {
                    if (!prev) return prev;
                    const merged: Record<string, LyricSearchBand> = {
                      ...(prev.lyricSearchBands ?? {}),
                    };
                    for (const sysId of affectedSystemIds) {
                      const prevBand = merged[sysId];
                      const nextBand = data.resolvedSearchBands?.[sysId];
                      if (!nextBand) continue;
                      const prevRows = prevBand?.rows ?? [];
                      const claimedPrevIds = new Set<string>();
                      const usedRowIds = new Set<string>();
                      const nextRows = (nextBand.rows ?? []).map((nr) => {
                        const nrMid = (nr.yTop + nr.yBottom) / 2;
                        let bestMatch: LyricRowBand | undefined;
                        let bestDist = Infinity;
                        for (const pr of prevRows) {
                          if (claimedPrevIds.has(pr.id)) continue;
                          if (nrMid < pr.yTop - 6 || nrMid > pr.yBottom + 6) continue;
                          const dist = Math.abs(nrMid - (pr.yTop + pr.yBottom) / 2);
                          if (dist < bestDist) {
                            bestDist = dist;
                            bestMatch = pr;
                          }
                        }
                        if (bestMatch) {
                          claimedPrevIds.add(bestMatch.id);
                          let uniqueId = bestMatch.id;
                          let suffix = 2;
                          while (usedRowIds.has(uniqueId)) {
                            uniqueId = `${bestMatch.id}-${suffix++}`;
                          }
                          usedRowIds.add(uniqueId);
                          return {
                            ...nr,
                            id: uniqueId,
                            verses: bestMatch.verses,
                            repeats: bestMatch.repeats,
                            label: bestMatch.label,
                          };
                        }
                        let uniqueId = nr.id;
                        let suffix = 2;
                        while (usedRowIds.has(uniqueId)) {
                          uniqueId = `${nr.id}-${suffix++}`;
                        }
                        usedRowIds.add(uniqueId);
                        return uniqueId === nr.id ? nr : { ...nr, id: uniqueId };
                      });
                      merged[sysId] = { ...nextBand, rows: nextRows };
                    }
                    return { ...prev, lyricSearchBands: merged };
                  });
                } catch {
                  // keep manually resized band on transient network failure
                }
              }}
              editingLyricCell={editingLyricCell}
              onStartEditLyricCell={(cell) => {
                setSelectedLyricRowIds([cell.rowId]);
                setAnchorLyricRowId(cell.rowId);
                setSelectedLyricId(cell.lyricId ?? null);
                setEditingLyricCell(cell);
                setLyricError(null);
              }}
              onCancelEditLyricCell={() => {
                setEditingLyricCell(null);
                setLyricError(null);
              }}
              onCommitEditLyricCell={(cell, rawText, nav = 'stay') => {
                const cur = sessionRef.current;
                if (!cur) return false;
                const sys = cur.systems.find((s) => s.id === cell.systemId);
                if (!sys) return false;
                const midGeom = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2);
                const avgGap = midGeom.lineGap;
                const slots = getLyricNoteSlotsForSystem(sys.id, cur.noteheads, avgGap);
                const slot = slots[cell.slotIndex];
                if (!slot) return false;

                const bandRows = [...(cur.lyricSearchBands?.[sys.id]?.rows ?? [])].sort(
                  (a, b) => a.yTop - b.yTop
                );
                let targetRow = bandRows.find((r) => r.id === cell.rowId);
                if (!targetRow) {
                  const fallbackY = Math.round(
                    Math.max(sys.leftBottomY, sys.rightBottomY) + avgGap * 0.65
                  );
                  targetRow = {
                    id: cell.rowId,
                    systemId: sys.id,
                    yTop: fallbackY,
                    yBottom: fallbackY + Math.max(17, Math.round(avgGap * 1.48)),
                    verses: [1],
                  };
                }

                const trimmed = rawText.trim();
                const allLyrics = [...(cur.lyrics ?? [])];
                const matchesCell = (item: GuidedLyricItem) => {
                  if (cell.lyricId && item.id === cell.lyricId) return true;
                  if (item.systemId !== sys.id) return false;
                  const sameRow = item.rowId
                    ? item.rowId === targetRow!.id
                    : targetRow!.verses.includes(item.verse);
                  if (!sameRow) return false;
                  if (item.anchorNoteId && slot.noteIds.includes(item.anchorNoteId)) return true;
                  const cx = item.x + item.width / 2;
                  let bestIdx = 0;
                  let bestDist = Infinity;
                  slots.forEach((s, idx) => {
                    const d = Math.abs(s.x - cx);
                    if (d < bestDist) {
                      bestDist = d;
                      bestIdx = idx;
                    }
                  });
                  return bestIdx === cell.slotIndex;
                };

                let nextLyrics: GuidedLyricItem[];
                let createdOrUpdatedId: string | null = null;
                if (!trimmed) {
                  nextLyrics = allLyrics.filter((item) => !matchesCell(item));
                } else {
                  const parsed = parseLyricSyllableInput(trimmed);
                  if (!parsed) {
                    setLyricError(
                      uiLanguage === 'en'
                        ? 'Please enter a valid syllable.'
                        : 'Bitte eine gültige Silbe eingeben.'
                    );
                    return false;
                  }
                  const existing = allLyrics.find(matchesCell);
                  const w = Math.max(20, parsed.displayText.length * 7.6 + 8);
                  const h = Math.max(16, Math.round(targetRow.yBottom - targetRow.yTop));
                  const primaryVerse = parsed.verseHint ?? targetRow.verses[0] ?? 1;
                  const updatedEntry: GuidedLyricItem = existing
                    ? {
                        ...existing,
                        rowId: targetRow.id,
                        verse: primaryVerse,
                        verses: targetRow.verses,
                        repeats: targetRow.repeats,
                        rowLabel: targetRow.label,
                        x: Math.round(slot.x - w / 2),
                        y: Math.round(targetRow.yTop),
                        width: w,
                        height: h,
                        rawText: formatLyricRawText(
                          parsed.text,
                          parsed.syllabic,
                          parsed.extend,
                          parsed.isExtendContinuation
                        ),
                        displayText: parsed.displayText,
                        text: parsed.text,
                        syllabic: parsed.syllabic,
                        extend: parsed.extend || undefined,
                        isExtendContinuation: parsed.isExtendContinuation || undefined,
                        anchorNoteId: slot.anchorNoteId,
                      }
                    : {
                        id: `lyr-m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                        systemId: sys.id,
                        rowId: targetRow.id,
                        verse: primaryVerse,
                        verses: targetRow.verses,
                        repeats: targetRow.repeats,
                        rowLabel: targetRow.label,
                        x: Math.round(slot.x - w / 2),
                        y: Math.round(targetRow.yTop),
                        width: w,
                        height: h,
                        rawText: formatLyricRawText(
                          parsed.text,
                          parsed.syllabic,
                          parsed.extend,
                          parsed.isExtendContinuation
                        ),
                        displayText: parsed.displayText,
                        text: parsed.text,
                        syllabic: parsed.syllabic,
                        extend: parsed.extend || undefined,
                        isExtendContinuation: parsed.isExtendContinuation || undefined,
                        anchorNoteId: slot.anchorNoteId,
                        source: 'manual',
                      };
                  createdOrUpdatedId = updatedEntry.id;
                  nextLyrics = existing
                    ? allLyrics.map((item) => (item.id === existing.id ? updatedEntry : item))
                    : [...allLyrics, updatedEntry];
                }

                // Re-resolve contextual hyphenation across this row (left-to-right)
                const sameRowItems = resolveRowSyllabics(
                  nextLyrics.filter(
                    (item) =>
                      item.systemId === sys.id &&
                      (item.rowId ? item.rowId === targetRow!.id : targetRow!.verses.includes(item.verse))
                  )
                ).map((item) => {
                  const raw = formatLyricRawText(
                    item.text,
                    item.syllabic,
                    item.extend,
                    item.isExtendContinuation
                  );
                  const disp = formatLyricDisplayText(
                    item.text,
                    item.syllabic,
                    item.extend,
                    item.isExtendContinuation
                  );
                  return {
                    ...item,
                    rawText: raw,
                    displayText: disp,
                    width: Math.max(20, disp.length * 7.6 + 8),
                  };
                });
                const resolvedById = new Map(sameRowItems.map((i) => [i.id, i]));
                nextLyrics = sortGuidedLyrics(
                  nextLyrics.map((item) => resolvedById.get(item.id) ?? item)
                );

                commitDiscreteMutation();
                setSession((prev) => (prev ? { ...prev, lyrics: nextLyrics } : prev));
                setLyricError(null);

                // Navigate to next/prev/up/down cell if requested
                if (nav === 'stay') {
                  setSelectedLyricId(createdOrUpdatedId);
                  setEditingLyricCell(null);
                  return true;
                }

                const findItemFor = (targetSysId: string, r: LyricRowBand, sIdx: number) => {
                  const targetSlots = getLyricNoteSlotsForSystem(
                    targetSysId,
                    cur.noteheads,
                    avgGap
                  );
                  const ts = targetSlots[sIdx];
                  if (!ts) return null;
                  return (
                    nextLyrics.find(
                      (item) =>
                        item.systemId === targetSysId &&
                        (item.rowId ? item.rowId === r.id : r.verses.includes(item.verse)) &&
                        item.anchorNoteId &&
                        ts.noteIds.includes(item.anchorNoteId)
                    ) ?? null
                  );
                };

                let nextCell: LyricCellTarget | null = null;
                const sortedSys = [...cur.systems].sort((a, b) => a.leftTopY - b.leftTopY);
                const sysIdx = sortedSys.findIndex((s) => s.id === sys.id);
                const rowIdx = bandRows.findIndex((r) => r.id === targetRow!.id);

                if (nav === 'next') {
                  if (cell.slotIndex + 1 < slots.length) {
                    const hit = findItemFor(sys.id, targetRow, cell.slotIndex + 1);
                    nextCell = {
                      rowId: targetRow.id,
                      systemId: sys.id,
                      slotIndex: cell.slotIndex + 1,
                      lyricId: hit?.id ?? null,
                    };
                  } else if (sysIdx >= 0 && sysIdx + 1 < sortedSys.length) {
                    const nextSys = sortedSys[sysIdx + 1];
                    const nextSysSlots = getLyricNoteSlotsForSystem(nextSys.id, cur.noteheads, avgGap);
                    const nextSysRows = [...(cur.lyricSearchBands?.[nextSys.id]?.rows ?? [])].sort(
                      (a, b) => a.yTop - b.yTop
                    );
                    const nextSysRow =
                      nextSysRows[Math.max(0, Math.min(rowIdx, nextSysRows.length - 1))] ??
                      nextSysRows[0];
                    if (nextSysSlots.length > 0 && nextSysRow) {
                      const hit = findItemFor(nextSys.id, nextSysRow, 0);
                      nextCell = {
                        rowId: nextSysRow.id,
                        systemId: nextSys.id,
                        slotIndex: 0,
                        lyricId: hit?.id ?? null,
                      };
                    }
                  }
                } else if (nav === 'prev') {
                  if (cell.slotIndex - 1 >= 0) {
                    const hit = findItemFor(sys.id, targetRow, cell.slotIndex - 1);
                    nextCell = {
                      rowId: targetRow.id,
                      systemId: sys.id,
                      slotIndex: cell.slotIndex - 1,
                      lyricId: hit?.id ?? null,
                    };
                  }
                } else if (nav === 'down' && rowIdx >= 0 && rowIdx + 1 < bandRows.length) {
                  const downRow = bandRows[rowIdx + 1];
                  const hit = findItemFor(sys.id, downRow, cell.slotIndex);
                  nextCell = {
                    rowId: downRow.id,
                    systemId: sys.id,
                    slotIndex: cell.slotIndex,
                    lyricId: hit?.id ?? null,
                  };
                } else if (nav === 'up' && rowIdx > 0) {
                  const upRow = bandRows[rowIdx - 1];
                  const hit = findItemFor(sys.id, upRow, cell.slotIndex);
                  nextCell = {
                    rowId: upRow.id,
                    systemId: sys.id,
                    slotIndex: cell.slotIndex,
                    lyricId: hit?.id ?? null,
                  };
                }

                setEditingLyricCell(nextCell);
                setSelectedLyricId(nextCell?.lyricId ?? null);
                if (nextCell) {
                  setSelectedLyricRowIds([nextCell.rowId]);
                  setAnchorLyricRowId(nextCell.rowId);
                }
                return true;
              }}
              onSelectLyric={(id) => {
                setSelectedLyricId(id);
                setLyricError(null);
              }}
              onChangeLyrics={(next) =>
                setSession((prev) => (prev ? { ...prev, lyrics: next } : prev))
              }
            />
          </div>

          {/* Right Contextual Step Inspector (flush right, full height below breadcrumb, drag-resizable) */}
          {isFullscreenPanelOpen && (
            <aside
              style={{ width: `${sidePanelWidth}px` }}
              className="relative shrink-0 h-full min-h-0 max-w-[65vw] bg-white border-l border-slate-200 flex flex-col overflow-hidden"
            >
              <SidePanelResizeHandle
                width={sidePanelWidth}
                isResizing={isResizingSidePanel}
                onPointerDown={startSidePanelResize}
                onDoubleClick={resetSidePanelWidth}
                onKeyDown={handleSidePanelKeyDown}
              />
              <div className="min-h-12 px-4 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-semibold text-slate-800 truncate">
                  {wt.stepWord} {activeStep}: {stepMeta.short}
                </span>
                <button
                  type="button"
                  onClick={() => setIsFullscreenPanelOpen(false)}
                  title={`${wt.collapsePanel} (^)`}
                  aria-label={wt.collapsePanel}
                  className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer transition-colors"
                >
                  <PanelRightClose className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div className="pb-3 border-b border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-mono text-slate-500">{session.preprocessingInfo}</p>
                {!isCurrentLocked && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!canClearCurrentStep}
                      onClick={handleClearCurrentStep}
                      title={wt.clearAllCurrentTitle}
                      className="text-[11px] font-medium text-red-700 hover:text-red-800 disabled:text-slate-300 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>{wt.clearAll}</span>
                    </button>
                    {omrStep >= 2 && !isHarmonyStep && !isLyricsStep && (
                      <button
                        type="button"
                        disabled={isStepLoading}
                        onClick={handleRedetectCurrentStep}
                        title={wt.redetectTitle}
                        className="text-[11px] font-medium text-slate-600 hover:text-blue-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>{wt.redetect}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              <h3 className="text-base font-semibold text-slate-900 mt-1">{stepMeta.title}</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{stepMeta.subtitle}</p>
            </div>

            {/* OMR STEP 1 (UI STEP 2) CONTROLS: Staff Systems */}
            {omrStep === 1 && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {wt.detectedStaves} {session.systems.length}
                  </span>
                  <div className="flex items-center gap-1">
                    {session.systems.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => selectNeighborSystem(-1)}
                          title={wt.previousItemTitle}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                        >
                          {wt.previousItem}
                        </button>
                        <button
                          type="button"
                          onClick={() => selectNeighborSystem(1)}
                          title={wt.nextItemTitle}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                        >
                          {uiLanguage === 'de' ? 'Nächste →' : 'Next →'}
                        </button>
                      </>
                    )}
                    {!isCurrentLocked && (
                      <button
                        type="button"
                        onClick={addNewSystemBelow}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium inline-flex items-center gap-1 cursor-pointer"
                        title={
                          uiLanguage === 'de'
                            ? 'Neue Notenzeile unterhalb anfügen'
                            : 'Append new staff below'
                        }
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{uiLanguage === 'de' ? 'Zeile anfügen' : 'Add staff'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {selectedSystems.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {selectedSystems.length === 1 && selectedSystem
                          ? uiLanguage === 'en'
                            ? `Selected staff (${session.systems.findIndex((s) => s.id === selectedSystem.id) + 1})`
                            : `Ausgewählte Zeile (${session.systems.findIndex((s) => s.id === selectedSystem.id) + 1})`
                          : uiLanguage === 'en'
                            ? `${selectedSystems.length} staves selected`
                            : `${selectedSystems.length} Notenzeilen ausgewählt`}
                      </span>
                    </div>
                    {selectedSystems.length === 1 && selectedSystem && (
                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-slate-600">
                        <div>{uiLanguage === 'en' ? 'Start X' : 'Start X'}: {selectedSystem.leftX}</div>
                        <div>{uiLanguage === 'en' ? 'End X' : 'Ende X'}: {selectedSystem.rightX}</div>
                        <div>
                          {uiLanguage === 'en' ? 'Left Y' : 'Links Y'}: {selectedSystem.leftTopY}..{selectedSystem.leftBottomY}
                        </div>
                        <div>
                          {uiLanguage === 'en' ? 'Right Y' : 'Rechts Y'}: {selectedSystem.rightTopY}..{selectedSystem.rightBottomY}
                        </div>
                      </div>
                    )}
                    {!isCurrentLocked && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-600">
                          {selectedSystems.length > 1
                            ? uiLanguage === 'en'
                              ? 'Adjust height for all:'
                              : 'Zeilenhöhe für alle anpassen:'
                            : uiLanguage === 'en'
                              ? 'Adjust staff height:'
                              : 'Zeilenhöhe anpassen:'}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title={uiLanguage === 'en' ? 'Decrease staff height' : 'Zeilenhöhe verringern'}
                            onClick={() => nudgeSelectedSystemsHeight(-2)}
                            className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            title={uiLanguage === 'en' ? 'Increase staff height' : 'Zeilenhöhe erhöhen'}
                            onClick={() => nudgeSelectedSystemsHeight(2)}
                            className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                    {!isCurrentLocked &&
                      (() => {
                        const accoladeValues = selectedSystems.map(
                          (s) =>
                            s.accoladeIndex ??
                            session.systems.findIndex((x) => x.id === s.id) + 1
                        );
                        const distinctAccolades = new Set(accoladeValues);
                        const isMixedAccolade = distinctAccolades.size > 1;
                        const currentAccolade = isMixedAccolade
                          ? Math.max(...accoladeValues)
                          : (accoladeValues[0] ?? 1);

                        const trackValues = selectedSystems.map((s) => s.trackIndex ?? 1);
                        const distinctTracks = new Set(trackValues);
                        const isMixedTrack = distinctTracks.size > 1;
                        const currentTrack = isMixedTrack
                          ? Math.max(...trackValues)
                          : (trackValues[0] ?? 1);

                        const voiceCounts = selectedSystems.map((s) => getSystemVoiceCount(s));
                        const distinctVoiceCounts = new Set(voiceCounts);
                        const isMixedVoices = distinctVoiceCounts.size > 1;
                        const currentVc: VoiceNumber = isMixedVoices
                          ? (Math.max(...voiceCounts) as VoiceNumber)
                          : (voiceCounts[0] ?? 1);

                        const distinctPartNames = new Set(
                          selectedSystems.map((s) => (s.partName ?? '').trim())
                        );
                        const isMixedPartName = distinctPartNames.size > 1;
                        const sharedPartName = isMixedPartName
                          ? ''
                          : (selectedSystems[0]?.partName ?? '');

                        const distinctPartAbbrs = new Set(
                          selectedSystems.map((s) => (s.partAbbreviation ?? '').trim())
                        );
                        const isMixedPartAbbr = distinctPartAbbrs.size > 1;
                        const sharedPartAbbr = isMixedPartAbbr
                          ? ''
                          : (selectedSystems[0]?.partAbbreviation ?? '');

                        const distinctTransposeKeys = new Set(
                          selectedSystems.map((s) => getTransposePresetKey(s.transpose))
                        );
                        const isMixedTranspose = distinctTransposeKeys.size > 1;
                        const sharedTransposeKey = isMixedTranspose
                          ? '__mixed__'
                          : ([...distinctTransposeKeys][0] ?? 'concert');

                        const distinctGroupTypes = new Set(
                          selectedSystems.map((s) => s.staffGroupType ?? 'single')
                        );
                        const isMixedGroupType = distinctGroupTypes.size > 1;
                        const sharedGroupType = isMixedGroupType
                          ? null
                          : ([...distinctGroupTypes][0] ?? 'single');

                        const accBounds = getAccoladeEditBounds(
                          session.systems,
                          selectedSystemIds
                        );
                        const trackBounds = getTrackEditBounds(
                          session.systems,
                          selectedSystemIds
                        );
                        const selectedTrackSet = new Set(trackValues);
                        const sharedTrackStaffCount = session.systems.filter((s) =>
                          selectedTrackSet.has(s.trackIndex ?? 1)
                        ).length;

                        return (
                          <>
                            <div className="pt-2 border-t border-slate-200 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="block font-semibold text-slate-800">
                                  Instrument
                                </span>
                                {sharedTrackStaffCount > 1 && (
                                  <span
                                    className="text-[10px] text-slate-500"
                                    title={
                                      uiLanguage === 'en'
                                        ? 'Instrument changes automatically sync across all staves with the same track number'
                                        : 'Instrumenten-Änderungen gelten automatisch für alle Zeilen derselben Spur'
                                    }
                                  >
                                    {uiLanguage === 'en'
                                      ? `Syncs ${sharedTrackStaffCount} staves`
                                      : `Synchron: ${sharedTrackStaffCount} Zeilen`}
                                  </span>
                                )}
                              </div>

                              {/* 1. Instrument */}
                              <div>
                                <div className="flex items-center justify-between gap-2 mb-0.5">
                                  <label
                                    htmlFor="sys-partname-input"
                                    className="block text-[11px] text-slate-600"
                                  >
                                    {uiLanguage === 'en'
                                      ? 'Instrument (optional):'
                                      : 'Instrument (optional):'}
                                  </label>
                                  {!isCurrentLocked && (
                                    <button
                                      type="button"
                                      disabled={isDetectingInstruments}
                                      onClick={detectInstrumentsFromScore}
                                      title={
                                        uiLanguage === 'en'
                                          ? 'Detect instrument names to the left of staves offline'
                                          : 'Instrumentennamen links neben den Zeilen offline erkennen'
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed shrink-0"
                                    >
                                      {isDetectingInstruments ? (
                                        <Loader2
                                          className="w-3 h-3 animate-spin"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <ScanText className="w-3 h-3" aria-hidden="true" />
                                      )}
                                      <span>
                                        {isDetectingInstruments
                                          ? uiLanguage === 'en'
                                            ? 'Detecting…'
                                            : 'Erkenne…'
                                          : uiLanguage === 'en'
                                            ? 'Detect OCR'
                                            : 'OCR erkennen'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                                <InstrumentCombobox
                                  id="sys-partname-input"
                                  disabled={isCurrentLocked}
                                  placeholder={
                                    isMixedPartName
                                      ? uiLanguage === 'en'
                                        ? 'Mixed values… (overwrites all)'
                                        : 'Mehrere Werte… (überschreibt alle)'
                                      : uiLanguage === 'en'
                                        ? 'e.g., Violin, Piano'
                                        : 'z. B. Violine, Klavier'
                                  }
                                  value={sharedPartName}
                                  onChange={(val) => {
                                    setInstrumentOcrHint(null);
                                    updateSelectedSystemsInstrumentName(val);
                                  }}
                                />
                              </div>

                              {/* 2. Abbreviation */}
                              <div>
                                <label
                                  htmlFor="sys-partabbr-input"
                                  className="block text-[11px] text-slate-600 mb-1"
                                  title={
                                    uiLanguage === 'en'
                                      ? 'Used for subsequent staff matching and <part-abbreviation> in MusicXML export'
                                      : 'Wird für Folgezeilen-Zuordnung und <part-abbreviation> im MusicXML-Export genutzt'
                                  }
                                >
                                  {uiLanguage === 'en'
                                    ? 'Abbreviation (MusicXML)'
                                    : 'Abkürzung (MusicXML)'}
                                </label>
                                <InstrumentCombobox
                                  id="sys-partabbr-input"
                                  mode="abbreviation"
                                  maxLength={24}
                                  disabled={isCurrentLocked}
                                  placeholder={
                                    isMixedPartAbbr
                                      ? uiLanguage === 'en'
                                        ? 'Mixed values… (overwrites all)'
                                        : 'Mehrere Werte… (überschreibt alle)'
                                      : uiLanguage === 'en'
                                        ? 'e.g., Fl., Pno., Vl.'
                                        : 'z. B. Fl., Pno., Vl.'
                                  }
                                  value={sharedPartAbbr}
                                  onChange={(val) => {
                                    setInstrumentOcrHint(null);
                                    updateSelectedSystemsGrouping({
                                      partAbbreviation: val,
                                    });
                                  }}
                                />
                              </div>

                              {/* 3. Transposition */}
                              <div>
                                <label
                                  htmlFor="sys-transpose-select"
                                  className="block text-[11px] text-slate-600 mb-1"
                                  title={
                                    uiLanguage === 'en'
                                      ? 'Exports <transpose> in MusicXML and transposes audio preview to concert pitch'
                                      : 'Exportiert <transpose> im MusicXML und transponiert die Audio-Vorschau in Konzertstimmung'
                                  }
                                >
                                  {uiLanguage === 'en'
                                    ? 'Transposition (sounding)'
                                    : 'Transposition (Klang)'}
                                </label>
                                <select
                                  id="sys-transpose-select"
                                  disabled={isCurrentLocked}
                                  value={sharedTransposeKey}
                                  onChange={(e) => {
                                    if (e.target.value === '__mixed__') return;
                                    const nextT = parseTransposePresetKey(e.target.value);
                                    updateSelectedSystemsGrouping({
                                      transpose: nextT ?? null,
                                    });
                                  }}
                                  className="w-full px-2 py-1 text-xs rounded border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                                >
                                  {isMixedTranspose && (
                                    <option value="__mixed__" disabled>
                                      {uiLanguage === 'en' ? 'Mixed values…' : 'Mehrere Werte…'}
                                    </option>
                                  )}
                                  {TRANSPOSE_PRESETS.map((preset) => (
                                    <option key={preset.key} value={preset.key}>
                                      {uiLanguage === 'en' ? preset.labelEn : preset.label}
                                    </option>
                                  ))}
                                </select>
                                {instrumentOcrHint && (
                                  <p className="text-[11px] text-slate-500 mt-1">
                                    {instrumentOcrHint}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-200 space-y-2.5">
                              <span className="block font-semibold text-slate-800">
                                {uiLanguage === 'en' ? 'Accolade & Track' : 'Akkolade & Spur'}
                              </span>

                              {/* 1. Accolade / Track / Voices (single row) */}
                              <div className="grid grid-cols-3 gap-1.5 items-end">
                                <div className="min-w-0 flex flex-col justify-end">
                                  <label
                                    htmlFor="sys-accolade-input"
                                    className="block text-[11px] leading-tight text-slate-600 mb-1"
                                  >
                                    {uiLanguage === 'en' ? 'Accolade:' : 'Akkolade:'}
                                  </label>
                                  <CompactSpinInput
                                    id="sys-accolade-input"
                                    ariaLabel={uiLanguage === 'en' ? 'Accolade' : 'Akkolade'}
                                    decreaseTitle={
                                      uiLanguage === 'en' ? 'Decrease accolade' : 'Akkolade verringern'
                                    }
                                    increaseTitle={
                                      uiLanguage === 'en' ? 'Increase accolade' : 'Akkolade erhöhen'
                                    }
                                    min={accBounds.min}
                                    max={accBounds.max}
                                    value={currentAccolade}
                                    isMixed={isMixedAccolade}
                                    disabled={isCurrentLocked || accBounds.min === accBounds.max}
                                    onChange={(val) =>
                                      updateSelectedSystemsGrouping({ accoladeIndex: val })
                                    }
                                  />
                                </div>

                                <div className="min-w-0 flex flex-col justify-end">
                                  <label
                                    htmlFor="sys-track-input"
                                    title={uiLanguage === 'en' ? 'Track / Part' : 'Spur / Stimme'}
                                    className="block text-[11px] leading-tight text-slate-600 mb-1"
                                  >
                                    {uiLanguage === 'en' ? 'Track:' : 'Spur:'}
                                  </label>
                                  <CompactSpinInput
                                    id="sys-track-input"
                                    ariaLabel={uiLanguage === 'en' ? 'Track / Part' : 'Spur / Stimme'}
                                    decreaseTitle={
                                      uiLanguage === 'en' ? 'Decrease track' : 'Spur verringern'
                                    }
                                    increaseTitle={
                                      uiLanguage === 'en' ? 'Increase track' : 'Spur erhöhen'
                                    }
                                    min={trackBounds.min}
                                    max={trackBounds.max}
                                    value={currentTrack}
                                    isMixed={isMixedTrack}
                                    disabled={isCurrentLocked}
                                    onChange={(val) =>
                                      updateSelectedSystemsGrouping({ trackIndex: val })
                                    }
                                  />
                                </div>

                                <div className="min-w-0 flex flex-col justify-end">
                                  <label
                                    htmlFor="sys-voices-input"
                                    title={uiLanguage === 'en' ? 'Voices per staff' : 'Stimmen pro Notenzeile'}
                                    className="block text-[11px] leading-tight text-slate-600 mb-1"
                                  >
                                    {uiLanguage === 'en' ? 'Voices:' : 'Stimmen:'}
                                  </label>
                                  <CompactSpinInput
                                    id="sys-voices-input"
                                    ariaLabel={
                                      uiLanguage === 'en' ? 'Voices per staff' : 'Stimmen pro Notenzeile'
                                    }
                                    decreaseTitle={
                                      uiLanguage === 'en' ? 'Decrease voices' : 'Stimmen verringern'
                                    }
                                    increaseTitle={
                                      uiLanguage === 'en' ? 'Increase voices' : 'Stimmen erhöhen'
                                    }
                                    min={1}
                                    max={4}
                                    value={currentVc}
                                    isMixed={isMixedVoices}
                                    disabled={isCurrentLocked}
                                    onChange={(val) =>
                                      updateSelectedSystemsGrouping({
                                        voiceCount: val as VoiceNumber,
                                      })
                                    }
                                  />
                                </div>
                              </div>

                              {/* 2. Systems */}
                              <div>
                                <span className="block text-[11px] text-slate-600 mb-1">
                                  {uiLanguage === 'en' ? 'Systems:' : 'Akkoladen:'}
                                </span>
                                <div className="grid grid-cols-2 gap-1">
                                  {(
                                  [
                                    { id: 'single', label: uiLanguage === 'en' ? 'Single' : 'Einzeln' },
                                    { id: 'system', label: uiLanguage === 'en' ? '| System' : '| Akkolade' },
                                    { id: 'bracket', label: uiLanguage === 'en' ? '[ Bracket' : '[ Eckig' },
                                    { id: 'grand-staff', label: uiLanguage === 'en' ? '{ Brace' : '{ Geschweift' },
                                  ] as const
                                ).map((opt) => {
                                  const active = sharedGroupType === opt.id;
                                  const guard = canApplySystemGroupAction(
                                    session.systems,
                                    selectedSystemIds,
                                    opt.id
                                  );
                                  const disabledReason =
                                    guard.reason === 'min-two'
                                      ? uiLanguage === 'en'
                                        ? 'Requires at least 2 staves in the score'
                                        : 'Benötigt mindestens 2 Notenzeilen'
                                      : guard.reason === 'select-two'
                                        ? uiLanguage === 'en'
                                          ? 'Select at least 2 adjacent staves to group'
                                          : 'Mindestens 2 benachbarte Zeilen zum Gruppieren auswählen'
                                        : undefined;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      disabled={!guard.enabled}
                                      title={disabledReason ?? opt.label}
                                      onClick={() =>
                                        updateSelectedSystemsGrouping({
                                          staffGroupType: opt.id,
                                        })
                                      }
                                      className={`px-1.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                        !guard.enabled
                                          ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                                          : active
                                            ? 'bg-emerald-700 text-white border-emerald-700 cursor-pointer'
                                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 cursor-pointer'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {selectedSystems.length >= 2 && (
                              <div className="flex flex-col gap-1.5 pt-1">
                                <button
                                  type="button"
                                  title={
                                    uiLanguage === 'en'
                                      ? 'Group selected staves with a square bracket'
                                      : 'Ausgewählte Zeilen mit eckiger Akkoladenklammer gruppieren'
                                  }
                                  onClick={() => groupSelectedSystemsAsAccolade(false)}
                                  className="w-full px-2.5 py-1.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-medium cursor-pointer"
                                >
                                  {uiLanguage === 'en'
                                    ? `[ Group selection (${selectedSystems.length}) with bracket`
                                    : `[ Auswahl (${selectedSystems.length}) als Akkolade gruppieren`}
                                </button>
                                <button
                                  type="button"
                                  title={
                                    uiLanguage === 'en'
                                      ? 'Group selected staves as piano grand staff brace'
                                      : 'Ausgewählte Zeilen als Klavier-Doppelsystem (Grand Staff) koppeln'
                                  }
                                  onClick={() => groupSelectedSystemsAsAccolade(true)}
                                  className="w-full px-2.5 py-1.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-medium cursor-pointer"
                                >
                                  {uiLanguage === 'en'
                                    ? '{ Group as piano grand staff'
                                    : '{ Als Klavier-Doppelsystem (Grand Staff) koppeln'}
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                        );
                      })()}
                  </div>
                ) : (
                  <p className="text-slate-500">
                    {uiLanguage === 'en'
                      ? 'Drag the round white handles on staves, brackets, or braces, or Shift-drag to draw a selection box (Ctrl to toggle single items).'
                      : 'Ziehe die runden weißen Griffe an Zeilen-, Akkoladen- oder Klavierklammern oder ziehe mit Umschalt einen Auswahlrahmen auf (Strg für Einzel-Umschaltung).'}
                  </p>
                )}

                {/* Accolade Overview */}
                {session.systems.length > 0 && (() => {
                  const accMap = new Map<number, GuidedStaffSystem[]>();
                  session.systems.forEach((s, idx) => {
                    const aIdx = s.accoladeIndex ?? idx + 1;
                    const arr = accMap.get(aIdx) ?? [];
                    arr.push(s);
                    accMap.set(aIdx, arr);
                  });
                  const accEntries = Array.from(accMap.entries()).sort((a, b) => a[0] - b[0]);
                  const multiCount = accEntries.filter(([, list]) => list.length >= 2).length;
                  const maxTracks = Math.max(
                    ...accEntries.map(([, list]) => list.length),
                    1
                  );

                  return (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {multiCount > 0
                            ? uiLanguage === 'en'
                              ? `${accEntries.length} accolades · max. ${maxTracks} staves`
                              : `${accEntries.length} Akkoladen · max. ${maxTracks} Spuren`
                            : uiLanguage === 'en'
                              ? `${session.systems.length} single staves`
                              : `${session.systems.length} Einzelzeilen`}
                        </span>
                        {!isCurrentLocked && multiCount > 0 && (
                          <button
                            type="button"
                            title={
                              uiLanguage === 'en'
                                ? 'Reset all accolade groupings'
                                : 'Alle Akkoladen-Gruppierungen auflösen'
                            }
                            onClick={resetAllSystemGrouping}
                            className="text-[11px] font-medium text-slate-600 hover:text-red-700 cursor-pointer"
                          >
                            {uiLanguage === 'en' ? 'Ungroup all' : 'Alle lösen'}
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        {accEntries.map(([accIdx, list]) => {
                          const sortedList = [...list].sort(
                            (a, b) => a.leftTopY - b.leftTopY
                          );
                          return (
                            <button
                              key={`acc-row-${accIdx}`}
                              type="button"
                              title={
                                uiLanguage === 'en'
                                  ? `Select staves in ${list.length >= 2 ? `Accolade ${accIdx}` : `Staff ${accIdx}`}`
                                  : `Zeilen in ${list.length >= 2 ? `Akkolade ${accIdx}` : `Zeile ${accIdx}`} auswählen`
                              }
                              onClick={() => selectAccoladeSystems(accIdx)}
                              className="w-full text-left px-2 py-1 rounded hover:bg-slate-50 border border-slate-100 flex items-stretch gap-1.5 cursor-pointer"
                            >
                              <span className="font-mono font-medium text-slate-800 shrink-0 tabular-nums self-center">
                                {list.length >= 2 ? `A${accIdx}` : `Z${accIdx}`}
                              </span>
                              <div className="flex-1 min-w-0">
                                <GroupedStaffList
                                  systems={sortedList}
                                  className="space-y-0.5"
                                  renderRow={(s) => (
                                    <div className="text-[11px] text-slate-600 truncate leading-tight py-0.5">
                                      {list.length >= 2
                                        ? formatStaffTrackBadge(s, session.systems)
                                        : ''}
                                      {s.partName
                                        ? `${list.length >= 2 ? ' · ' : ''}${s.partName}${
                                            s.partAbbreviation ? ` (${s.partAbbreviation})` : ''
                                          }`
                                        : s.partAbbreviation
                                          ? `${list.length >= 2 ? ' · ' : ''}${s.partAbbreviation}`
                                          : list.length >= 2
                                            ? ''
                                            : uiLanguage === 'en'
                                              ? 'Single staff'
                                              : 'Einzelzeile'}
                                    </div>
                                  )}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* OMR STEP 2 (UI STEP 3) CONTROLS: Barlines */}
            {omrStep === 2 && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 font-medium tabular-nums">
                    {uiLanguage === 'en' ? 'Barlines' : 'Taktstriche'}: {session.barlines.length}
                  </span>
                  {session.barlines.length > 0 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => selectNeighborBarline(-1)}
                        title={wt.previousItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectNeighborBarline(1)}
                        title={wt.nextItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                      </button>
                    </div>
                  )}
                </div>

                <label
                  htmlFor="couple-accolade-barlines"
                  className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer hover:bg-slate-50"
                  title={
                    uiLanguage === 'en'
                      ? 'Moves vertically aligned barlines within the same accolade together. Hold Alt while dragging to move a single barline.'
                      : 'Bewegt vertikal ausgerichtete Taktstriche innerhalb derselben Akkolade synchron. Mit Alt-Ziehen lässt sich vorübergehend ein einzelner Taktstrich verschieben.'
                  }
                >
                  <input
                    id="couple-accolade-barlines"
                    type="checkbox"
                    checked={coupleAccoladeBarlines}
                    onChange={(e) => setCoupleAccoladeBarlines(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="leading-snug">
                    <span className="block font-medium text-slate-800">
                      {uiLanguage === 'en'
                        ? 'Link barlines across accolade'
                        : 'Taktstriche der Akkolade koppeln'}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {uiLanguage === 'en'
                        ? 'Drag aligned barlines together (Alt detaches one).'
                        : 'Ausgerichtete Taktstriche gemeinsam ziehen (Alt löst einzeln).'}
                    </span>
                  </span>
                </label>

                {!isCurrentLocked && toolMode === 'add' && (
                  <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2">
                    <span className="block font-semibold text-violet-950">
                      {uiLanguage === 'en' ? '+ Input tool' : '+ Eingabe-Werkzeug'}
                    </span>
                    <div className="space-y-1.5">
                      <span className="block text-violet-900/80">
                        {uiLanguage === 'en'
                          ? 'Barline type (stays active):'
                          : 'Taktstrich-Typ (bleibt aktiv):'}
                      </span>
                      <div
                        role="group"
                        aria-label={uiLanguage === 'en' ? 'Barline type' : 'Taktstrich-Typ'}
                        className="w-full grid grid-cols-5 gap-0.5 rounded-md border border-violet-300 bg-white p-0.5"
                      >
                        {(['single', 'double', 'final', 'repeat-start', 'repeat-end'] as BarlineKind[]).map((k) => {
                          const active = barlineInputPreset === k;
                          return (
                            <button
                              key={k}
                              type="button"
                              aria-pressed={active}
                              aria-label={BARLINE_LABELS[k]}
                              title={BARLINE_LABELS[k]}
                              onClick={() => setBarlineInputPreset(k)}
                              className={`inline-flex items-center justify-center rounded px-1 py-1.5 transition-colors cursor-pointer ${
                                active
                                  ? 'bg-violet-700 text-white shadow-xs'
                                  : 'text-slate-700 hover:bg-violet-50 hover:text-slate-900'
                              }`}
                            >
                              <BarlineSymbolIcon kind={k} className="w-7 h-5" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {toolMode !== 'add' && selectedBarlines.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {selectedBarlines.length === 1 && selectedBarline
                          ? `${uiLanguage === 'en' ? 'Position X' : 'Position X'}: ${selectedBarline.x} px`
                          : uiLanguage === 'en'
                            ? `${selectedBarlines.length} barlines selected`
                            : `${selectedBarlines.length} Taktstriche ausgewählt`}
                      </span>
                    </div>
                    {(() => {
                      const aligned = findAlignedAccoladeBarlines(
                        session.systems,
                        session.barlines,
                        selectedBarlineIds
                      );
                      if (aligned.length <= selectedBarlines.length) return null;
                      return (
                        <button
                          type="button"
                          title={
                            uiLanguage === 'en'
                              ? `Select all ${aligned.length} vertically aligned barlines`
                              : `Alle ${aligned.length} vertikal ausgerichteten Taktstriche auswählen`
                          }
                          onClick={() => {
                            const ids = aligned.map((b) => b.id);
                            setSelectedBarlineIds(ids);
                            if (ids[0]) setAnchorBarlineId(ids[0]);
                          }}
                          className="w-full px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-medium cursor-pointer text-[11px]"
                        >
                          {uiLanguage === 'en'
                            ? `Select all ${aligned.length} aligned barlines`
                            : `Alle ${aligned.length} ausgerichteten Taktstriche wählen`}
                        </button>
                      );
                    })()}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-slate-600">
                          {selectedBarlines.length > 1
                            ? uiLanguage === 'en'
                              ? 'Barline type (for all)'
                              : 'Taktstrich-Typ (für alle)'
                            : uiLanguage === 'en'
                              ? 'Barline type'
                              : 'Taktstrich-Typ'}
                        </span>
                        {!selectedBarlines.every((b) => b.kind === selectedBarlines[0].kind) && (
                          <span className="text-[11px] text-amber-700 font-medium">
                            {uiLanguage === 'en' ? 'Mixed' : 'Gemischt'}
                          </span>
                        )}
                      </div>
                      <div
                        role="group"
                        aria-label={uiLanguage === 'en' ? 'Barline type' : 'Taktstrich-Typ'}
                        className="w-full grid grid-cols-5 gap-0.5 rounded-md border border-slate-300 bg-white p-0.5"
                      >
                        {(['single', 'double', 'final', 'repeat-start', 'repeat-end'] as BarlineKind[]).map((k) => {
                          const allSame = selectedBarlines.every((b) => b.kind === k);
                          return (
                            <button
                              key={k}
                              type="button"
                              disabled={isCurrentLocked}
                              aria-pressed={allSame}
                              aria-label={BARLINE_LABELS[k]}
                              title={BARLINE_LABELS[k]}
                              onClick={() => updateSelectedBarlinesKind(k)}
                              className={`inline-flex items-center justify-center rounded px-1 py-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                                allSame
                                  ? 'bg-blue-700 text-white shadow-xs'
                                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                              }`}
                            >
                              <BarlineSymbolIcon kind={k} className="w-7 h-5" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : toolMode !== 'add' ? (
                  <p className="text-slate-500">
                    {uiLanguage === 'en'
                      ? 'Drag a barline along the staff or click to select (Ctrl/Shift for multi-select, Alt detaches link).'
                      : 'Ziehe einen Taktstrich entlang der Notenzeile oder klicke ihn an (Strg/Umschalt für Mehrfachauswahl, Alt löst die Kopplung).'}
                  </p>
                ) : null}
              </div>
            )}

            {/* OMR STEP 3 (UI STEP 4) CONTROLS: Clefs */}
            {omrStep === 3 && renderClefsPanel(false)}

            {/* OMR STEP 4 (UI STEP 5) CONTROLS: Key Signatures (Tonart / Generalvorzeichen) */}
            {omrStep === 4 && renderKeySignaturesPanel(false)}

            {/* OMR STEP 5 (UI STEP 6) CONTROLS: Time Signature */}
            {omrStep === 5 && renderTimeSignaturesPanel(false)}

            {/* OMR STEPS 6, 7, 11 (UI STEPS 7, 8, 12) NOTEHEAD, BEAM & LOCAL ACCIDENTAL INSPECTOR */}
            {(omrStep === 6 || omrStep === 7 || omrStep === 11) && !isHarmonyStep && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {omrStep === 7
                      ? uiLanguage === 'en'
                        ? `Noteheads: ${session.noteheads.length} · Dotted: ${session.noteheads.filter((n) => n.dots > 0).length}`
                        : `Notenköpfe: ${session.noteheads.length} · Punktiert: ${session.noteheads.filter((n) => n.dots > 0).length}`
                      : uiLanguage === 'en'
                        ? `Noteheads: ${session.noteheads.length}`
                        : `Notenköpfe: ${session.noteheads.length}`}
                  </span>
                  {session.noteheads.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => selectNeighborNotehead(-1)}
                        title={wt.previousItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectNeighborNotehead(1)}
                        title={wt.nextItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                      </button>
                    </div>
                  )}
                </div>

                {omrStep === 7 && !isCurrentLocked && toolMode === 'add' && (
                  <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-violet-950">
                        {uiLanguage === 'en' ? '+ Add note value' : '+ Eingabe-Werkzeug'}
                      </span>
                    </div>

                    <>
                      <>
                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Note value:' : 'Notenwert:'}
                          </span>
                          <div className="grid grid-cols-7 gap-1">
                            {(
                              [
                                ['whole', '1/1'],
                                ['half', '1/2'],
                                ['quarter', '1/4'],
                                ['eighth', '1/8'],
                                ['16th', '1/16'],
                                ['32nd', '1/32'],
                                ['64th', '1/64'],
                              ] as [NoteType, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                title={NOTE_TYPE_DE[val]}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, noteType: val }))
                                }
                                className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer ${
                                  stemInputPreset.noteType === val
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from(
                              {
                                length: session.systems.reduce(
                                  (mx, s) => Math.max(mx, getSystemVoiceCount(s)),
                                  1
                                ),
                              },
                              (_, i) => (i + 1) as VoiceNumber
                            ).map((v) => {
                              const active = stemInputPreset.voices.includes(v);
                              const arrow = v === 1 || v === 3 ? '↑' : '↓';
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={active}
                                  title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                  onClick={() =>
                                    setStemInputPreset((p) => {
                                      if (p.voices.includes(v)) {
                                        const next = p.voices.filter((cv) => cv !== v);
                                        return { ...p, voices: next.length > 0 ? next : p.voices };
                                      }
                                      return {
                                        ...p,
                                        voices: [...p.voices, v].sort((a, b) => a - b) as VoiceNumber[],
                                      };
                                    })
                                  }
                                  className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                    active
                                      ? 'bg-violet-700 text-white border-violet-700'
                                      : 'bg-white border-violet-200 text-slate-700'
                                  }`}
                                >
                                  {v} {arrow}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                [undefined, uiLanguage === 'en' ? 'Keep' : 'Behalten'],
                                [0, uiLanguage === 'en' ? 'None' : 'Ohne'],
                                [1, '·'],
                                [2, '··'],
                              ] as Array<[0 | 1 | 2 | undefined, string]>
                            ).map(([dotVal, label]) => (
                              <button
                                key={String(dotVal)}
                                type="button"
                                title={label}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, dots: dotVal }))
                                }
                                className={`py-1 px-1 rounded border text-center font-medium cursor-pointer ${
                                  stemInputPreset.dots === dotVal
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en'
                              ? 'Stem side on notehead (chords / seconds):'
                              : 'Halsseite am Notenkopf (Sekunden im Akkord):'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ['auto', uiLanguage === 'en' ? 'Default' : 'Standard'],
                                ['left', uiLanguage === 'en' ? 'Left' : 'Links'],
                                ['right', uiLanguage === 'en' ? 'Right' : 'Rechts'],
                              ] as const
                            ).map(([side, label]) => (
                              <button
                                key={side}
                                type="button"
                                title={label}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, stemSide: side }))
                                }
                                className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                  (stemInputPreset.stemSide ?? 'auto') === side
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <p className="text-[11px] text-violet-900/75">
                          {uiLanguage === 'en'
                            ? 'Single-voice staves orient stems automatically by engraving convention. Flagged notes (1/8–1/64) export without beams for automatic beaming in MuseScore.'
                            : 'Bei einstimmigen Zeilen richten sich Notenhälse nach üblicher Konvention. Fähnchen (1/8–1/64) werden ohne Balken exportiert (MuseScore setzt Balken automatisch).'}
                        </p>
                      </>
                    </>
                  </div>
                )}

                {omrStep === 11 && !isCurrentLocked && toolMode === 'add' && (
                  <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2">
                    <span className="block font-semibold text-violet-950">
                      {uiLanguage === 'en'
                        ? 'Input preset (+ click on notehead)'
                        : 'Eingabe-Voreinstellung (+ Klick auf Notenkopf)'}
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['none', uiLanguage === 'en' ? 'Key sig' : 'Tonart'],
                          ['sharp', '♯'],
                          ['flat', '♭'],
                          ['natural', '♮'],
                        ] as const
                      ).map(([acc, label]) => (
                        <button
                          key={acc}
                          type="button"
                          title={
                            acc === 'sharp'
                              ? `${label} (#)`
                              : acc === 'flat'
                                ? `${label} (b)`
                                : label
                          }
                          onClick={() => setAccidentalInputPreset(acc)}
                          className={`py-1 px-2 rounded border text-center cursor-pointer ${
                            accidentalInputPreset === acc
                              ? 'bg-violet-700 text-white border-violet-700'
                              : 'bg-white border-violet-200 text-slate-700'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {toolMode !== 'add' && selectedNoteheads.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {selectedNoteheads.length === 1 && selectedNotehead ? (
                          <>
                            {omrStep >= 11
                              ? uiLanguage === 'en'
                                ? `Final: ${formatPitchLabel(selectedNotehead.finalPitch)}`
                                : `Endgültig: ${formatPitchLabel(selectedNotehead.finalPitch)}`
                              : uiLanguage === 'en'
                                ? `Pitch: ${formatPitchLabel(selectedNotehead.finalPitch ?? selectedNotehead.preliminaryPitch)}`
                                : `Tonhöhe: ${formatPitchLabel(selectedNotehead.finalPitch ?? selectedNotehead.preliminaryPitch)}`}
                            {omrStep !== 6 && (
                              <>
                                {' · '}
                                {NOTE_TYPE_DE[selectedNotehead.noteType]}
                                {selectedNotehead.dots > 0 ? '.'.repeat(selectedNotehead.dots) : ''}
                              </>
                            )}
                          </>
                        ) : uiLanguage === 'en' ? (
                          `${selectedNoteheads.length} noteheads selected`
                        ) : (
                          `${selectedNoteheads.length} Notenköpfe ausgewählt`
                        )}
                      </span>
                    </div>

                    {omrStep === 6 && !isCurrentLocked && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">
                            {uiLanguage === 'en' ? 'Staff position:' : 'Linienstufe (Position):'}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title={
                                uiLanguage === 'en'
                                  ? 'Move notehead down (Alt+↓)'
                                  : 'Notenkopf tiefer (Alt+↓)'
                              }
                              onClick={() =>
                                updateSelectedNoteheads((nh) => ({
                                  staffPos: Math.max(-8, nh.staffPos - 1),
                                }))
                              }
                              className="px-2 py-0.5 bg-white border border-slate-300 rounded cursor-pointer"
                            >
                              {uiLanguage === 'en' ? 'Down ↓' : 'Tiefer ↓'}
                            </button>
                            <button
                              type="button"
                              title={
                                uiLanguage === 'en'
                                  ? 'Move notehead up (Alt+↑)'
                                  : 'Notenkopf höher (Alt+↑)'
                              }
                              onClick={() =>
                                updateSelectedNoteheads((nh) => ({
                                  staffPos: Math.min(16, nh.staffPos + 1),
                                }))
                              }
                              className="px-2 py-0.5 bg-white border border-slate-300 rounded cursor-pointer"
                            >
                              {uiLanguage === 'en' ? 'Up ↑' : 'Höher ↑'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {omrStep === 7 && !isCurrentLocked && (
                      <div className="space-y-2.5">
                        {false && selectedNoteBeams.length > 0 && (
                          <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-2.5 space-y-2">
                            <div className="text-[11px] font-medium text-emerald-950">
                              {selectedNoteBeams.length === 1
                                ? `Teil eines Notenbalkens (${
                                    selectedNoteBeams[0].stemSide === 'up' ? 'Oben ↑' : 'Unten ↓'
                                  } · 1/${4 * 2 ** selectedNoteBeams[0].beamLevel})`
                                : `Auswahl enthält ${selectedNoteBeams.length} Notenbalken`}
                            </div>
                            <p className="text-[11px] text-emerald-900/80">
                              Halslänge und Notenwert auf der Balkenseite werden vom Balken gesteuert.
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                title={uiLanguage === 'en' ? 'Select beams' : 'Balken auswählen'}
                                onClick={() => {
                                  const ids = selectedNoteBeams.map((b) => b.id);
                                  setSelectedNoteheadIds([]);
                                  setAnchorNoteheadId(null);
                                  setSelectedBeamIds(ids);
                                  setAnchorBeamId(ids[0] ?? null);
                                }}
                                className="px-2 py-1 bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 rounded font-medium cursor-pointer"
                              >
                                Balken auswählen
                              </button>
                              <button
                                type="button"
                                title={uiLanguage === 'en' ? 'Detach from beams' : 'Aus Balken lösen'}
                                onClick={detachSelectedNoteheadsFromBeams}
                                className="px-2 py-1 bg-white border border-red-200 hover:bg-red-50 text-red-700 rounded font-medium cursor-pointer"
                              >
                                Aus Balken lösen
                              </button>
                            </div>
                          </div>
                        )}

                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Note value:' : 'Notenwert:'}
                          </span>
                          <div className="grid grid-cols-7 gap-1">
                            {(
                              [
                                ['whole', '1/1'],
                                ['half', '1/2'],
                                ['quarter', '1/4'],
                                ['eighth', '1/8'],
                                ['16th', '1/16'],
                                ['32nd', '1/32'],
                                ['64th', '1/64'],
                              ] as [NoteType, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                title={`${NOTE_TYPE_DE[val]} (Alt+↑ / Alt+↓)`}
                                onClick={() => applySelectedNoteDuration(val, true)}
                                className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer transition-colors ${
                                  selectedNoteheads.every((n) => n.noteType === val)
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung der Note:'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {([0, 1, 2] as const).map((d) => {
                              const allMatch = selectedNoteheads.every((n) => n.dots === d);
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  title={
                                    d === 0
                                      ? uiLanguage === 'en'
                                        ? 'No dots (,)'
                                        : 'Ohne Punktierung (,)'
                                      : d === 1
                                        ? uiLanguage === 'en'
                                          ? '1 dot (. / ,)'
                                          : '1 Punkt (. / ,)'
                                        : uiLanguage === 'en'
                                          ? '2 dots (.)'
                                          : '2 Punkte (.)'
                                  }
                                  onClick={() => updateSelectedNoteheads({ dots: d })}
                                  className={`py-1 px-2 rounded border text-center cursor-pointer transition-colors ${
                                    allMatch
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {d === 0
                                    ? uiLanguage === 'en'
                                      ? 'None'
                                      : 'Ohne'
                                    : d === 1
                                      ? uiLanguage === 'en'
                                        ? '1 dot (·)'
                                        : '1 Punkt (·)'
                                      : uiLanguage === 'en'
                                        ? '2 dots (··)'
                                        : '2 Punkte (··)'}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from(
                              {
                                length: selectedNoteheads.reduce(
                                  (mx, nh) =>
                                    Math.max(
                                      mx,
                                      getSystemVoiceCount(
                                        session.systems.find((s) => s.id === nh.systemId)
                                      )
                                    ),
                                  1
                                ),
                              },
                              (_, i) => (i + 1) as VoiceNumber
                            ).map((v) => {
                              const allActive = selectedNoteheads.every((n) =>
                                getNoteheadVoices(n).includes(v)
                              );
                              const someActive =
                                !allActive &&
                                selectedNoteheads.some((n) => getNoteheadVoices(n).includes(v));
                              const arrow = v === 1 || v === 3 ? '↑' : '↓';
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={allActive}
                                  title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                  onClick={() => toggleSelectedNoteheadVoice(v)}
                                  className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                                    allActive
                                      ? 'bg-blue-700 text-white border-blue-700'
                                      : someActive
                                        ? 'bg-blue-50 text-blue-800 border-blue-400'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {v} {arrow}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {uiLanguage === 'en'
                              ? 'Single-voice staves allow Voice 1 only (automatic stem direction). Enable 2 voices in Step 1 if needed.'
                              : 'Bei einstimmigen Zeilen ist nur Stimme 1 verfügbar (automatische Halsrichtung). 2 Stimmen in Schritt 1 aktivierbar.'}
                          </p>
                        </div>

                        {selectedNoteheads.some((n) => n.stemDirection !== 'none') && (
                          <div>
                            <span className="block text-slate-600 mb-1">
                              {uiLanguage === 'en'
                                ? 'Stem side on notehead (chords / overlapping stems):'
                                : 'Halsseite am Notenkopf (für Akkord-Sekunden / überlappende Hälse):'}
                            </span>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  ['auto', uiLanguage === 'en' ? 'Default' : 'Standard'],
                                  ['left', uiLanguage === 'en' ? 'Left' : 'Links'],
                                  ['right', uiLanguage === 'en' ? 'Right' : 'Rechts'],
                                ] as const
                              ).map(([side, label]) => {
                                const isActiveSide = selectedNoteheads.every((n) => {
                                  if (n.stemDirection === 'none') return true;
                                  if (side === 'auto') return !n.upStemSide && !n.downStemSide;
                                  if (n.stemDirection === 'up') return n.upStemSide === side;
                                  if (n.stemDirection === 'down') return n.downStemSide === side;
                                  return n.upStemSide === side && n.downStemSide === side;
                                });
                                return (
                                  <button
                                    key={side}
                                    type="button"
                                    title={label}
                                    onClick={() => applySelectedNoteStemSide(side)}
                                    className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                      isActiveSide
                                        ? 'bg-emerald-700 text-white border-emerald-700'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {omrStep === 11 && !isCurrentLocked && (
                      <div className="space-y-2">
                        <span className="block text-slate-600">
                          {uiLanguage === 'en'
                            ? 'Local accidental on this note:'
                            : 'Lokales Vorzeichen an dieser Note:'}
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              ['none', uiLanguage === 'en' ? 'Key sig' : 'Tonart'],
                              ['sharp', '♯'],
                              ['flat', '♭'],
                              ['natural', '♮'],
                            ] as const
                          ).map(([acc, label]) => (
                            <button
                              key={acc}
                              type="button"
                              title={
                                acc === 'sharp'
                                  ? `${label} (#)`
                                  : acc === 'flat'
                                    ? `${label} (b)`
                                    : label
                              }
                              onClick={() => updateSelectedNoteheads({ localAccidental: acc })}
                              className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                selectedNoteheads.every((n) => n.localAccidental === acc)
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-white border-slate-300 text-slate-700'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : toolMode === 'add' ? null : (
                  <p className="text-slate-500">
                    {uiLanguage === 'en'
                      ? `Click a notehead in the score (Ctrl/Shift for multi-select)${
                          omrStep === 7 ? ' or use "+" to assign note values.' : ''
                        }${
                          omrStep === 11
                            ? ' or use "+" for direct accidental input (♯ / ♭ / ♮).'
                            : ''
                        }`
                      : `Klicke auf einen Notenkopf in der Vorlage (Strg/Umschalt für Mehrfachauswahl)${
                          omrStep === 7 ? ' oder nutze „+“ für Notenwert.' : ''
                        }${
                          omrStep === 11
                            ? ' oder nutze „+“ für direkte Vorzeichen-Eingabe (♯ / ♭ / ♮).'
                            : ''
                        }`}
                  </p>
                )}
              </div>
            )}

            {/* OMR STEP 8 (UI STEP 9) CONTROLS: Dots (Noten) */}
            {omrStep === 8 && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {uiLanguage === 'en' ? 'Dotted notes' : 'Punktierte Noten'}:{' '}
                    {session.noteheads.filter((n) => n.dots > 0).length}
                  </span>
                  {session.noteheads.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => selectNeighborNotehead(-1)}
                        title={wt.previousItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectNeighborNotehead(1)}
                        title={wt.nextItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                      </button>
                    </div>
                  )}
                </div>

                {!isCurrentLocked && toolMode === 'add' && (
                  <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2">
                    <span className="block font-semibold text-violet-950">
                      {uiLanguage === 'en'
                        ? 'Input preset (+ click on note)'
                        : 'Eingabe-Voreinstellung (+ Klick auf Note)'}
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {([0, 1, 2] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          title={
                            d === 0
                              ? uiLanguage === 'en'
                                ? 'None'
                                : 'Ohne'
                              : d === 1
                                ? uiLanguage === 'en'
                                  ? '1 dot (·)'
                                  : '1 Punkt (·)'
                                : uiLanguage === 'en'
                                  ? '2 dots (··)'
                                  : '2 Punkte (··)'
                          }
                          onClick={() => setDotInputPreset(d)}
                          className={`py-1 px-2 rounded border text-center cursor-pointer ${
                            dotInputPreset === d
                              ? 'bg-violet-700 text-white border-violet-700'
                              : 'bg-white border-violet-200 text-slate-700'
                          }`}
                        >
                          {d === 0
                            ? uiLanguage === 'en'
                              ? 'None'
                              : 'Ohne'
                            : d === 1
                              ? uiLanguage === 'en'
                                ? '1 dot (·)'
                                : '1 Punkt (·)'
                              : uiLanguage === 'en'
                                ? '2 dots (··)'
                                : '2 Punkte (··)'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {toolMode !== 'add' && selectedNoteheads.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <span className="block font-semibold text-slate-800 tabular-nums">
                      {selectedNoteheads.length === 1 && selectedNotehead
                        ? `${uiLanguage === 'en' ? 'Note' : 'Note'}: ${formatPitchLabel(selectedNotehead.finalPitch)} · ${NOTE_TYPE_DE[selectedNotehead.noteType]}${selectedNotehead.dots > 0 ? '.'.repeat(selectedNotehead.dots) : ''}`
                        : uiLanguage === 'en'
                          ? `${selectedNoteheads.length} noteheads selected`
                          : `${selectedNoteheads.length} Notenköpfe ausgewählt`}
                    </span>

                    {!isCurrentLocked && (
                      <div className="space-y-2.5">
                        <span className="block text-slate-600">
                          {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung der Note:'}
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {([0, 1, 2] as const).map((d) => {
                            const allMatch = selectedNoteheads.every((n) => n.dots === d);
                            return (
                              <button
                                key={d}
                                type="button"
                                title={
                                  d === 0
                                    ? uiLanguage === 'en'
                                      ? 'None'
                                      : 'Ohne'
                                    : d === 1
                                      ? uiLanguage === 'en'
                                        ? '1 dot (·)'
                                        : '1 Punkt (·)'
                                      : uiLanguage === 'en'
                                        ? '2 dots (··)'
                                        : '2 Punkte (··)'
                                }
                                onClick={() => updateSelectedNoteheads({ dots: d })}
                                className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                  allMatch
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white border-slate-300 text-slate-700'
                                }`}
                              >
                                {d === 0
                                  ? uiLanguage === 'en'
                                    ? 'None'
                                    : 'Ohne'
                                  : d === 1
                                    ? uiLanguage === 'en'
                                      ? '1 dot (·)'
                                      : '1 Punkt (·)'
                                    : uiLanguage === 'en'
                                      ? '2 dots (··)'
                                      : '2 Punkte (··)'}
                              </button>
                            );
                          })}
                        </div>
                        {selectedNoteheads.length === 1 && selectedNotehead && (
                          <p className="text-slate-600 tabular-nums">
                            {uiLanguage === 'en'
                              ? `Duration: ${selectedNotehead.durationBeats} quarter beats`
                              : `Dauer: ${selectedNotehead.durationBeats} Viertelschläge`}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : toolMode !== 'add' ? (
                  <p className="text-slate-500">
                    {uiLanguage === 'en'
                      ? 'Click a notehead on the score (Ctrl/Shift for multi-select) or use "+" for direct click input. Rests and their dots follow in Step 9.'
                      : 'Klicke auf einen Notenkopf in der Vorlage (Strg/Umschalt für Mehrfachauswahl) oder nutze „+“ für direkte Klick-Eingabe. Pausen und deren Punktierungen folgen in Schritt 9.'}
                  </p>
                ) : null}
              </div>
            )}

            {/* OMR STEP 9 (UI STEP 10) CONTROLS: Rests (inkl. Pausen-Punktierungen) */}
            {omrStep === 9 && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {uiLanguage === 'en'
                      ? `Rests: ${(session.rests ?? []).length} · Dotted: ${(session.rests ?? []).filter((r) => r.dots > 0).length}`
                      : `Pausen: ${(session.rests ?? []).length} · Punktiert: ${(session.rests ?? []).filter((r) => r.dots > 0).length}`}
                  </span>
                  {(session.rests ?? []).length > 0 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => selectNeighborRest(-1)}
                        title={wt.previousItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectNeighborRest(1)}
                        title={wt.nextItemTitle}
                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                      </button>
                    </div>
                  )}
                </div>

                {!isCurrentLocked && toolMode === 'add' && (
                  <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2.5">
                    <span className="block font-semibold text-violet-950">
                      {uiLanguage === 'en' ? '+ Input tool' : '+ Eingabe-Werkzeug'}
                    </span>

                    <div>
                      <span className="block text-violet-900/80 mb-1">
                        {uiLanguage === 'en' ? 'Rest value:' : 'Notenwert:'}
                      </span>
                      <div className="grid grid-cols-7 gap-1">
                        {(
                          [
                            ['whole', '1/1'],
                            ['half', '1/2'],
                            ['quarter', '1/4'],
                            ['eighth', '1/8'],
                            ['16th', '1/16'],
                            ['32nd', '1/32'],
                            ['64th', '1/64'],
                          ] as [NoteType, string][]
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            title={NOTE_TYPE_DE[val]}
                            onClick={() => setRestInputPreset((p) => ({ ...p, restType: val }))}
                            className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer ${
                              restInputPreset.restType === val
                                ? 'bg-violet-700 text-white border-violet-700'
                                : 'bg-white border-violet-200 text-slate-700'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-violet-900/80 mb-1">
                        {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {([0, 1, 2] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            title={
                              d === 0
                                ? uiLanguage === 'en'
                                  ? 'None'
                                  : 'Ohne'
                                : d === 1
                                  ? uiLanguage === 'en'
                                    ? '1 dot (·)'
                                    : '1 Punkt (·)'
                                  : uiLanguage === 'en'
                                    ? '2 dots (··)'
                                    : '2 Punkte (··)'
                            }
                            onClick={() => setRestInputPreset((p) => ({ ...p, dots: d }))}
                            className={`py-1 px-2 rounded border text-center cursor-pointer ${
                              restInputPreset.dots === d
                                ? 'bg-violet-700 text-white border-violet-700'
                                : 'bg-white border-violet-200 text-slate-700'
                            }`}
                          >
                            {d === 0
                              ? uiLanguage === 'en'
                                ? 'None'
                                : 'Ohne'
                              : d === 1
                                ? uiLanguage === 'en'
                                  ? '1 dot (·)'
                                  : '1 Punkt (·)'
                                : uiLanguage === 'en'
                                  ? '2 dots (··)'
                                  : '2 Punkte (··)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-violet-900/80 mb-1">
                        {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {Array.from(
                          {
                            length: session.systems.reduce(
                              (mx, s) => Math.max(mx, getSystemVoiceCount(s)),
                              1
                            ),
                          },
                          (_, i) => (i + 1) as VoiceNumber
                        ).map((v) => {
                          const active = restInputPreset.voices.includes(v);
                          const arrow = v === 1 || v === 3 ? '↑' : '↓';
                          return (
                            <button
                              key={v}
                              type="button"
                              aria-pressed={active}
                              title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                              onClick={() =>
                                setRestInputPreset((p) => {
                                  if (p.voices.includes(v)) {
                                    const next = p.voices.filter((cv) => cv !== v);
                                    return { ...p, voices: next.length > 0 ? next : p.voices };
                                  }
                                  return {
                                    ...p,
                                    voices: [...p.voices, v].sort((a, b) => a - b) as VoiceNumber[],
                                  };
                                })
                              }
                              className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                active
                                  ? 'bg-violet-700 text-white border-violet-700'
                                  : 'bg-white border-violet-200 text-slate-700'
                              }`}
                            >
                              {v} {arrow}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-[11px] text-violet-900/75">
                      {uiLanguage === 'en'
                        ? 'Settings stay active after each click for rapid placement.'
                        : 'Einstellungen bleiben nach jedem Klick aktiv für schnelles Mehrfachsetzen.'}
                    </p>
                  </div>
                )}

                {toolMode !== 'add' && selectedRests.length > 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {selectedRests.length === 1 && selectedRest
                          ? uiLanguage === 'en'
                            ? `${NOTE_TYPE_DE[selectedRest.restType]}${selectedRest.dots > 0 ? '.'.repeat(selectedRest.dots) : ''} rest (X: ${selectedRest.x} px)`
                            : `${NOTE_TYPE_DE[selectedRest.restType]}${selectedRest.dots > 0 ? '.'.repeat(selectedRest.dots) : ''}-Pause (X: ${selectedRest.x} px)`
                          : uiLanguage === 'en'
                            ? `${selectedRests.length} rests selected`
                            : `${selectedRests.length} Pausen ausgewählt`}
                      </span>
                    </div>

                    {!isCurrentLocked && (
                      <div className="space-y-2.5">
                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Rest value:' : 'Notenwert:'}
                          </span>
                          <div className="grid grid-cols-7 gap-1">
                            {(
                              [
                                ['whole', '1/1'],
                                ['half', '1/2'],
                                ['quarter', '1/4'],
                                ['eighth', '1/8'],
                                ['16th', '1/16'],
                                ['32nd', '1/32'],
                                ['64th', '1/64'],
                              ] as [NoteType, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                title={`${NOTE_TYPE_DE[val]} (Alt+↑ / Alt+↓)`}
                                onClick={() => updateSelectedRests({ restType: val })}
                                className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer transition-colors ${
                                  selectedRests.every((r) => r.restType === val)
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {([0, 1, 2] as const).map((d) => (
                              <button
                                key={d}
                                type="button"
                                title={
                                  d === 0
                                    ? uiLanguage === 'en'
                                      ? 'No dots (,)'
                                      : 'Ohne Punktierung (,)'
                                    : d === 1
                                      ? uiLanguage === 'en'
                                        ? '1 dot (. / ,)'
                                        : '1 Punkt (. / ,)'
                                      : uiLanguage === 'en'
                                        ? '2 dots (.)'
                                        : '2 Punkte (.)'
                                }
                                onClick={() => updateSelectedRests({ dots: d })}
                                className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                  selectedRests.every((r) => r.dots === d)
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-white border-slate-300 text-slate-700'
                                }`}
                              >
                                {d === 0
                                  ? uiLanguage === 'en'
                                    ? 'None'
                                    : 'Ohne'
                                  : d === 1
                                    ? uiLanguage === 'en'
                                      ? '1 dot (·)'
                                      : '1 Punkt (·)'
                                    : uiLanguage === 'en'
                                      ? '2 dots (··)'
                                      : '2 Punkte (··)'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-slate-600 mb-1">
                            {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from(
                              {
                                length: selectedRests.reduce(
                                  (mx, r) =>
                                    Math.max(
                                      mx,
                                      getSystemVoiceCount(
                                        session.systems.find((s) => s.id === r.systemId)
                                      )
                                    ),
                                  1
                                ),
                              },
                              (_, i) => (i + 1) as VoiceNumber
                            ).map((v) => {
                              const allActive = selectedRests.every((r) =>
                                getRestVoices(r).includes(v)
                              );
                              const someActive =
                                !allActive &&
                                selectedRests.some((r) => getRestVoices(r).includes(v));
                              const arrow = v === 1 || v === 3 ? '↑' : '↓';
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={allActive}
                                  title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                  onClick={() => toggleSelectedRestVoice(v)}
                                  className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                                    allActive
                                      ? 'bg-blue-700 text-white border-blue-700'
                                      : someActive
                                        ? 'bg-blue-50 text-blue-800 border-blue-400'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {v} {arrow}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {uiLanguage === 'en'
                              ? 'Single-voice staves allow Voice 1 only (enable 2 voices in Step 1).'
                              : 'Bei einstimmigen Zeilen ist nur Stimme 1 verfügbar (2 Stimmen in Schritt 1 aktivierbar).'}
                          </p>
                        </div>

                        {selectedRest && (
                          <p className="text-slate-600 tabular-nums">
                            {uiLanguage === 'en'
                              ? `Duration: ${selectedRest.durationBeats} quarter beats`
                              : `Dauer: ${selectedRest.durationBeats} Viertelschläge`}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : toolMode !== 'add' ? (
                  <p className="text-slate-500">
                    {uiLanguage === 'en'
                      ? 'Drag a rest along the staff, click to adjust its value or dots (Ctrl/Shift for multi-select), or use the "+" tool.'
                      : 'Ziehe eine Pause entlang der Notenzeile, klicke sie zur Korrektur von Notenwert oder Punktierung an (Strg/Umschalt für Mehrfachauswahl) oder nutze das „+“-Werkzeug.'}
                  </p>
                ) : null}
              </div>
            )}

            {/* OMR STEP 10 (UI STEP 11) CONTROLS: Ties & Slurs (Bögen) */}
            {omrStep === 10 && renderArcsPanel()}

            {/* STEP 13: Dedicated optional Akkorde (Chord Symbols) Step */}
            {isHarmonyStep && renderHarmoniesPanel(false)}

            {/* STEP 15: Dedicated optional Liedtext (Lyrics) Step */}
            {isLyricsStep && (() => {
              const currentLyrics = session.lyrics ?? [];
              const currentBands = session.lyricSearchBands ?? {};
              const hasManualBands = Object.keys(currentBands).length > 0;
              const sortedSystems = [...session.systems].sort((a, b) => a.leftTopY - b.leftTopY);

              // Collect all existing LyricRowBand entries across systems
              const allRowsBySys: Array<{
                sys: GuidedStaffSystem;
                sysIdx: number;
                rows: LyricRowBand[];
              }> = sortedSystems.map((sys, sysIdx) => {
                const avgGap = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2).lineGap;
                const explicit = [...(currentBands[sys.id]?.rows ?? [])];
                const byId = new Map(explicit.map((r) => [r.id, r]));
                const sysLyrics = currentLyrics.filter((ly) => ly.systemId === sys.id);
                for (const ly of sysLyrics) {
                  const matched =
                    (ly.rowId && byId.get(ly.rowId)) ??
                    Array.from(byId.values()).find((r) => r.verses.includes(ly.verse));
                  if (!matched) {
                    const synId = ly.rowId || `row-${sys.id}-v${ly.verse}`;
                    const yTop = Math.max(
                      Math.round(Math.max(sys.leftBottomY, sys.rightBottomY) + 2),
                      ly.y
                    );
                    byId.set(synId, {
                      id: synId,
                      systemId: sys.id,
                      yTop,
                      yBottom: yTop + Math.max(17, Math.round(avgGap * 1.48)),
                      verses: ly.verses && ly.verses.length > 0 ? ly.verses : [ly.verse],
                      repeats: ly.repeats,
                      label: ly.rowLabel,
                    });
                  }
                }
                const rows = Array.from(byId.values()).sort(
                  (a, b) => a.yTop - b.yTop || (a.verses[0] ?? 1) - (b.verses[0] ?? 1)
                );
                return { sys, sysIdx, rows };
              });

              const flatRows = allRowsBySys.flatMap((entry) =>
                entry.rows.map((r) => ({ row: r, sys: entry.sys, sysIdx: entry.sysIdx }))
              );
              const selectedRowCtxs = flatRows.filter((f) =>
                selectedLyricRowIds.includes(f.row.id)
              );
              const effectiveSelectedCtxs =
                selectedRowCtxs.length > 0
                  ? selectedRowCtxs
                  : flatRows[0]
                    ? [flatRows[0]]
                    : [];
              const selectedRowCtx = effectiveSelectedCtxs[0] ?? null;
              const selectedRows = effectiveSelectedCtxs.map((c) => c.row);
              const selectedRow = selectedRows[0] ?? null;
              const allFlatRowsSelected =
                flatRows.length > 0 && selectedRowCtxs.length === flatRows.length;

              const fetchLyricBands = async (
                overrideBands?: Record<string, LyricSearchBand>,
                overrideSystems?: GuidedStaffSystem[]
              ) => {
                setIsLyricsOcrLoading(true);
                setLyricError(null);
                try {
                  const data = await detectLyricBands(
                    {
                      sessionId: session.sessionId,
                      fileBase64: sourceBase64 ?? undefined,
                      mimeType: sourceMimeType ?? undefined,
                      filename: session.filename,
                      systems: overrideSystems ?? session.systems,
                      clefs: session.clefs,
                      keyBoxes: session.keyBoxes,
                      timeSignature: session.timeSignature,
                      timeSignatures: session.timeSignatures,
                      barlines: session.barlines,
                      beams: session.beams ?? [],
                      arcs: session.arcs ?? [],
                      noteheads: session.noteheads,
                      harmonies: session.harmonies ?? [],
                      chordSearchBands: session.harmonySearchBands,
                      searchBands: overrideBands,
                    },
                    {
                      fallbackError:
                        uiLanguage === 'en'
                          ? 'Search band detection failed.'
                          : 'Suchbereich-Erkennung fehlgeschlagen.',
                    }
                  );
                  if (data.resolvedSearchBands) {
                    const resolved = data.resolvedSearchBands;
                    setSession((prev) => {
                      if (!prev) return prev;
                      const baseSystems = overrideSystems ?? prev.systems;
                      return {
                        ...prev,
                        systems: syncAutoGrandStaffLyricsEnabled(baseSystems, resolved),
                        lyricSearchBands: resolved,
                      };
                    });
                  }
                } catch (err) {
                  setLyricError(
                    err instanceof Error
                      ? err.message
                      : uiLanguage === 'en'
                        ? 'Search band analysis failed.'
                        : 'Fehler bei der Suchbereich-Analyse.'
                  );
                } finally {
                  setIsLyricsOcrLoading(false);
                }
              };

              const handleRunLyricsOcr = async (useManualBands: boolean) => {
                if (!session || isLyricsOcrLoading) return;
                const payloadBands =
                  useManualBands && hasManualBands ? session.lyricSearchBands : undefined;
                setShowLyricsSearchBands(false);
                setSelectedLyricBandIds([]);
                setAnchorLyricBandId(null);
                setIsLyricsOcrLoading(true);
                setLyricError(null);
                setLyricsStatusMessage(null);
                setEditingLyricCell(null);
                try {
                  const data = await detectLyrics(
                    {
                      sessionId: session.sessionId,
                      fileBase64: sourceBase64 ?? undefined,
                      mimeType: sourceMimeType ?? undefined,
                      filename: session.filename,
                      systems: session.systems,
                      clefs: session.clefs,
                      keyBoxes: session.keyBoxes,
                      timeSignature: session.timeSignature,
                      timeSignatures: session.timeSignatures,
                      barlines: session.barlines,
                      beams: session.beams ?? [],
                      arcs: session.arcs ?? [],
                      noteheads: session.noteheads,
                      rests: session.rests ?? [],
                      harmonies: session.harmonies ?? [],
                      chordSearchBands: session.harmonySearchBands,
                      searchBands: payloadBands,
                      language: session.lyricOcrLanguage ?? 'deu+eng',
                    },
                    {
                      fallbackError:
                        uiLanguage === 'en'
                          ? 'Lyric recognition failed.'
                          : 'Liedtexterkennung fehlgeschlagen.',
                    }
                  );
                  const found = Array.isArray(data.lyrics) ? data.lyrics : [];
                  commitDiscreteMutation();
                  setSession((prev) => {
                    if (!prev) return prev;
                    const resolved = data.resolvedSearchBands;
                    return {
                      ...prev,
                      systems: resolved
                        ? syncAutoGrandStaffLyricsEnabled(prev.systems, resolved)
                        : prev.systems,
                      lyrics: found,
                      lyricSearchBands: resolved ?? prev.lyricSearchBands,
                    };
                  });
                  const firstRowId =
                    found[0]?.rowId ??
                    (data.resolvedSearchBands
                      ? Object.values(data.resolvedSearchBands).find((b) => (b.rows?.length ?? 0) > 0)
                          ?.rows?.[0]?.id ?? null
                      : null);
                  setSelectedLyricRowIds(firstRowId ? [firstRowId] : []);
                  setAnchorLyricRowId(firstRowId);
                  setSelectedLyricId(found[0]?.id ?? null);
                  const verses = data.verseCount ?? 0;
                  setLyricsStatusMessage(
                    found.length > 0
                      ? uiLanguage === 'en'
                        ? `${found.length} syllable${found.length === 1 ? '' : 's'} detected (${verses} ${verses === 1 ? 'line' : 'lines'})`
                        : `${found.length} Silbe${found.length === 1 ? '' : 'n'} erkannt (${verses} ${verses === 1 ? 'Zeile' : 'Zeilen'})`
                      : uiLanguage === 'en'
                        ? `No lyric syllables found (${data.scannedClusters ?? 0} text lines scanned).`
                        : `Keine Textsilben gefunden (${data.scannedClusters ?? 0} Textzeilen geprüft).`
                  );
                } catch (err) {
                  setLyricError(
                    err instanceof Error
                      ? err.message
                      : uiLanguage === 'en'
                        ? 'Lyric recognition error.'
                        : 'Fehler bei der Liedtexterkennung.'
                  );
                } finally {
                  setIsLyricsOcrLoading(false);
                }
              };

              const updateRowsMeta = (
                targetRows: LyricRowBand[],
                updater: (row: LyricRowBand) => Partial<Pick<LyricRowBand, 'verses' | 'repeats' | 'label'>>
              ) => {
                if (targetRows.length === 0) return;
                const targetsById = new Map(targetRows.map((r) => [r.id, r]));
                const computedById = new Map<
                  string,
                  { verses: number[]; repeats?: number[]; label: string }
                >();
                for (const row of targetRows) {
                  const patch = updater(row);
                  const nextVerses =
                    patch.verses && patch.verses.length > 0
                      ? Array.from(new Set(patch.verses)).sort((a, b) => a - b)
                      : row.verses;
                  const nextRepeats = patch.repeats !== undefined ? patch.repeats : row.repeats;
                  const nextLabel =
                    patch.label !== undefined
                      ? patch.label
                      : formatLyricRowLabel(nextVerses, nextRepeats);
                  computedById.set(row.id, {
                    verses: nextVerses,
                    repeats: nextRepeats,
                    label: nextLabel,
                  });
                }

                commitDiscreteMutation();
                setSession((prev) => {
                  if (!prev) return prev;
                  const bands = { ...(prev.lyricSearchBands ?? {}) };
                  const touchedSysIds = new Set(targetRows.map((r) => r.systemId));

                  for (const sysId of touchedSysIds) {
                    const sysBand = bands[sysId];
                    const existingRows =
                      sysBand?.rows && sysBand.rows.length > 0
                        ? sysBand.rows
                        : allRowsBySys.find((e) => e.sys.id === sysId)?.rows ?? [];
                    const updatedRows = existingRows.map((r) => {
                      const next = computedById.get(r.id);
                      if (!next) return r;
                      return {
                        ...r,
                        verses: next.verses,
                        repeats: next.repeats,
                        label: undefined,
                      };
                    });
                    if (updatedRows.length > 0) {
                      bands[sysId] = {
                        topY:
                          sysBand?.topY ??
                          Math.min(...updatedRows.map((r) => r.yTop)) - 3,
                        bottomY:
                          sysBand?.bottomY ??
                          Math.max(...updatedRows.map((r) => r.yBottom)) + 3,
                        rows: updatedRows,
                      };
                    }
                  }

                  const nextLyrics = sortGuidedLyrics(
                    (prev.lyrics ?? []).map((ly) => {
                      const directRow = ly.rowId ? targetsById.get(ly.rowId) : undefined;
                      const fallbackRow =
                        !directRow && !ly.rowId
                          ? targetRows.find(
                              (r) => r.systemId === ly.systemId && r.verses.includes(ly.verse)
                            )
                          : undefined;
                      const matchedRow = directRow ?? fallbackRow;
                      if (!matchedRow) return ly;
                      const next = computedById.get(matchedRow.id);
                      if (!next) return ly;
                      return {
                        ...ly,
                        rowId: matchedRow.id,
                        verse: next.verses[0] ?? 1,
                        verses: next.verses,
                        repeats: next.repeats,
                        rowLabel: next.label,
                      };
                    })
                  );

                  return {
                    ...prev,
                    lyricSearchBands: bands,
                    lyrics: nextLyrics,
                  };
                });
              };

              const addRowRelative = (mode: 'above' | 'below' | 'first') => {
                const targetSys =
                  selectedRowCtx?.sys ??
                  sortedSystems.find((s) => session.noteheads.some((n) => n.systemId === s.id)) ??
                  sortedSystems[0];
                if (!targetSys) return;
                const avgGap = getSystemGeometryAtX(
                  targetSys,
                  (targetSys.leftX + targetSys.rightX) / 2
                ).lineGap;
                const rowH = Math.max(17, Math.round(avgGap * 1.48));
                const rowPitch = rowH + Math.max(3, Math.round(avgGap * 0.25));
                const staffBot = Math.round(Math.max(targetSys.leftBottomY, targetSys.rightBottomY));
                const curEntry = allRowsBySys.find((e) => e.sys.id === targetSys.id);
                const curRows = curEntry ? [...curEntry.rows] : [];

                const maxVerseUsed = curRows.reduce(
                  (mx, r) => Math.max(mx, ...r.verses),
                  0
                );
                const nextVerseNum = Math.min(8, maxVerseUsed + 1);
                const newRowId = `row-${targetSys.id}-m-${Date.now()}`;

                let updatedRows: LyricRowBand[];
                if (mode === 'first' || !selectedRow || curRows.length === 0) {
                  const yTop = Math.round(staffBot + avgGap * 0.65);
                  const newRow: LyricRowBand = {
                    id: newRowId,
                    systemId: targetSys.id,
                    yTop,
                    yBottom: yTop + rowH,
                    verses: [1],
                  };
                  updatedRows = [newRow];
                } else if (mode === 'above') {
                  const refIdx = Math.max(
                    0,
                    curRows.findIndex((r) => r.id === selectedRow.id)
                  );
                  const refRow = curRows[refIdx];
                  const minTop = staffBot + 2;
                  const proposedTop = refRow.yTop - rowPitch;
                  if (proposedTop >= minTop) {
                    const newRow: LyricRowBand = {
                      id: newRowId,
                      systemId: targetSys.id,
                      yTop: Math.round(proposedTop),
                      yBottom: Math.round(proposedTop + rowH),
                      verses: [nextVerseNum],
                    };
                    updatedRows = [...curRows, newRow].sort((a, b) => a.yTop - b.yTop);
                  } else {
                    const newRow: LyricRowBand = {
                      id: newRowId,
                      systemId: targetSys.id,
                      yTop: Math.round(refRow.yTop),
                      yBottom: Math.round(refRow.yTop + rowH),
                      verses: [nextVerseNum],
                    };
                    const shifted = curRows.map((r, i) =>
                      i >= refIdx
                        ? { ...r, yTop: r.yTop + rowPitch, yBottom: r.yBottom + rowPitch }
                        : r
                    );
                    updatedRows = [...shifted, newRow].sort((a, b) => a.yTop - b.yTop);
                  }
                } else {
                  const refRowTarget =
                    effectiveSelectedCtxs.filter((c) => c.sys.id === targetSys.id).slice(-1)[0]?.row ??
                    selectedRow;
                  const refIdx = Math.max(
                    0,
                    curRows.findIndex((r) => r.id === refRowTarget.id)
                  );
                  const refRow = curRows[refIdx];
                  const proposedTop = refRow.yTop + rowPitch;
                  const newRow: LyricRowBand = {
                    id: newRowId,
                    systemId: targetSys.id,
                    yTop: Math.round(proposedTop),
                    yBottom: Math.round(proposedTop + rowH),
                    verses: [nextVerseNum],
                  };
                  const shifted = curRows.map((r, i) =>
                    i > refIdx
                      ? { ...r, yTop: r.yTop + rowPitch, yBottom: r.yBottom + rowPitch }
                      : r
                  );
                  updatedRows = [...shifted, newRow].sort((a, b) => a.yTop - b.yTop);
                }

                commitDiscreteMutation();
                setSession((prev) => {
                  if (!prev) return prev;
                  const bands = { ...(prev.lyricSearchBands ?? {}) };
                  const oldBand = bands[targetSys.id];
                  const minY = Math.min(...updatedRows.map((r) => r.yTop));
                  const maxY = Math.max(...updatedRows.map((r) => r.yBottom));
                  bands[targetSys.id] = {
                    topY: Math.min(oldBand?.topY ?? minY - 3, minY - 2),
                    bottomY: Math.max(oldBand?.bottomY ?? maxY + 3, maxY + 2),
                    rows: updatedRows,
                  };
                  // Keep existing lyric items aligned with any shifted rows
                  const rowById = new Map(updatedRows.map((r) => [r.id, r]));
                  const syncedLyrics = (prev.lyrics ?? []).map((ly) => {
                    const matched = ly.rowId ? rowById.get(ly.rowId) : undefined;
                    return matched ? { ...ly, y: matched.yTop } : ly;
                  });
                  return {
                    ...prev,
                    systems: prev.systems.map((s) =>
                      s.id === targetSys.id && s.lyricsEnabled === false
                        ? { ...s, lyricsEnabled: true }
                        : s
                    ),
                    lyricSearchBands: bands,
                    lyrics: syncedLyrics,
                  };
                });
                setSelectedLyricRowIds([newRowId]);
                setAnchorLyricRowId(newRowId);
                setEditingLyricCell(null);
              };

              const removeSelectedRows = () => {
                if (selectedRows.length === 0) return;
                const removeIds = new Set(selectedRows.map((r) => r.id));
                const touchedSysIds = new Set(selectedRows.map((r) => r.systemId));
                commitDiscreteMutation();
                setSession((prev) => {
                  if (!prev) return prev;
                  const bands = { ...(prev.lyricSearchBands ?? {}) };
                  for (const sysId of touchedSysIds) {
                    const curBand = bands[sysId];
                    if (curBand?.rows) {
                      const remainingRows = curBand.rows.filter((r) => !removeIds.has(r.id));
                      bands[sysId] = { ...curBand, rows: remainingRows };
                    }
                  }
                  const remainingLyrics = (prev.lyrics ?? []).filter((ly) => {
                    if (ly.rowId && removeIds.has(ly.rowId)) return false;
                    if (!ly.rowId) {
                      return !selectedRows.some(
                        (r) => r.systemId === ly.systemId && r.verses.includes(ly.verse)
                      );
                    }
                    return true;
                  });
                  return {
                    ...prev,
                    lyricSearchBands: bands,
                    lyrics: remainingLyrics,
                  };
                });
                setSelectedLyricRowIds([]);
                setAnchorLyricRowId(null);
                setEditingLyricCell(null);
              };

              const lyricOcrLanguage: LyricOcrLanguage = session.lyricOcrLanguage ?? 'deu+eng';

              const lowerGrandIds = getGrandStaffLowerSystemIds(sortedSystems);
              const lyricTracks = buildTrackSlotEntries(sortedSystems);
              const isSystemLyricActive = (sys: GuidedStaffSystem): boolean => {
                if (sys.lyricsEnabled === false) return false;
                if (sys.lyricsEnabled === true) return true;
                if (Object.prototype.hasOwnProperty.call(currentBands, sys.id)) return true;
                return !lowerGrandIds.has(sys.id);
              };
              const hasAnyActiveLyricSystem = sortedSystems.some(isSystemLyricActive);
              const hasExplicitLyricToggle = sortedSystems.some(
                (s) => s.lyricsEnabled !== undefined
              );

              const handleToggleLyricTrack = (
                trackSystems: GuidedStaffSystem[],
                enable: boolean
              ) => {
                if (isCurrentLocked || isLyricsOcrLoading || trackSystems.length === 0) return;
                const targetIds = trackSystems.map((s) => s.id);
                const targetSet = new Set(targetIds);
                commitDiscreteMutation();
                if (!enable) {
                  setSession((prev) => {
                    if (!prev) return prev;
                    const nextBands: Record<string, LyricSearchBand> = {};
                    for (const [k, v] of Object.entries(prev.lyricSearchBands ?? {})) {
                      if (!targetSet.has(k)) nextBands[k] = v;
                    }
                    return {
                      ...prev,
                      systems: prev.systems.map((s) =>
                        targetSet.has(s.id) ? { ...s, lyricsEnabled: false } : s
                      ),
                      lyricSearchBands: nextBands,
                    };
                  });
                  setSelectedLyricBandIds((prev) => prev.filter((id) => !targetSet.has(id)));
                  setAnchorLyricBandId((prev) => (prev && targetSet.has(prev) ? null : prev));
                  return;
                }

                const cur = sessionRef.current;
                if (!cur) return;
                const nextSystems = cur.systems.map((s) =>
                  targetSet.has(s.id) ? { ...s, lyricsEnabled: true } : s
                );
                const nextBands: Record<string, LyricSearchBand> = {
                  ...(cur.lyricSearchBands ?? {}),
                };
                for (const sys of trackSystems) {
                  if (!nextBands[sys.id]) {
                    nextBands[sys.id] = buildFallbackLyricBand(sys, cur.imageHeight);
                  }
                }
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        systems: prev.systems.map((s) =>
                          targetSet.has(s.id) ? { ...s, lyricsEnabled: true } : s
                        ),
                        lyricSearchBands: {
                          ...(prev.lyricSearchBands ?? {}),
                          ...Object.fromEntries(targetIds.map((id) => [id, nextBands[id]])),
                        },
                      }
                    : prev
                );
                void fetchAndMergeLyricBandsForTargets(targetIds, nextSystems, nextBands);
              };

              return (
                <div className="space-y-3 text-xs">
                  {/* Primary OCR & Search-band controls */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="lyric-ocr-language"
                        className="text-[11px] font-medium text-slate-700 shrink-0"
                      >
                        {uiLanguage === 'en' ? 'Language' : 'Sprache'}
                      </label>
                      <select
                        id="lyric-ocr-language"
                        value={lyricOcrLanguage}
                        disabled={isCurrentLocked || isLyricsOcrLoading}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          const safeLang: LyricOcrLanguage =
                            nextVal === 'deu' || nextVal === 'eng' || nextVal === 'deu+eng'
                              ? nextVal
                              : 'deu+eng';
                          setSession((prev) =>
                            prev ? { ...prev, lyricOcrLanguage: safeLang } : prev
                          );
                        }}
                        className="flex-1 min-w-0 py-1.5 px-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <option value="deu+eng">
                          {uiLanguage === 'en'
                            ? 'Auto (German + English)'
                            : 'Auto (Deutsch + Englisch)'}
                        </option>
                        <option value="deu">
                          {uiLanguage === 'en' ? 'German' : 'Deutsch'}
                        </option>
                        <option value="eng">
                          {uiLanguage === 'en' ? 'English' : 'Englisch'}
                        </option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={isCurrentLocked || isLyricsOcrLoading || !hasAnyActiveLyricSystem}
                      title={
                        uiLanguage === 'en'
                          ? 'Detect lyrics below active staves offline'
                          : 'Liedtext unter aktiven Zeilen offline erkennen'
                      }
                      onClick={() => handleRunLyricsOcr(showLyricsSearchBands || hasManualBands)}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isLyricsOcrLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>
                            {uiLanguage === 'en'
                              ? 'Searching lyrics offline…'
                              : 'Suche Liedtext offline…'}
                          </span>
                        </>
                      ) : (
                        <>
                          <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{uiLanguage === 'en' ? 'Find lyrics' : 'Liedtext suchen'}</span>
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isCurrentLocked || isLyricsOcrLoading}
                        title={
                          showLyricsSearchBands
                            ? uiLanguage === 'en'
                              ? 'Confirm lyric search band adjustments'
                              : 'Anpassung des Liedtext-Suchbereichs bestätigen'
                            : uiLanguage === 'en'
                              ? 'Adjust lyric search bands on the score'
                              : 'Liedtext-Suchbereiche auf dem Blatt anpassen'
                        }
                        onClick={() => {
                          const next = !showLyricsSearchBands;
                          setEditingLyricCell(null);
                          setToolMode('select');
                          setShowLyricsSearchBands(next);
                          if (next) {
                            const hasAllRows = session.systems.every(
                              (s) =>
                                s.lyricsEnabled === false ||
                                currentBands[s.id]?.rows !== undefined
                            );
                            if (!hasManualBands || !hasAllRows) {
                              void fetchLyricBands(hasManualBands ? currentBands : undefined);
                            }
                          } else {
                            setSelectedLyricBandIds([]);
                            setAnchorLyricBandId(null);
                          }
                        }}
                        className={`flex-1 py-1.5 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                          showLyricsSearchBands
                            ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {showLyricsSearchBands
                          ? uiLanguage === 'en'
                            ? 'Confirm search band'
                            : 'Suchbereich bestätigen'
                          : uiLanguage === 'en'
                            ? 'Adjust search band'
                            : 'Suchbereich anpassen'}
                      </button>
                      {(hasManualBands || hasExplicitLyricToggle) && (
                        <button
                          type="button"
                          disabled={isCurrentLocked || isLyricsOcrLoading}
                          onClick={() => {
                            const resetSystems = session.systems.map((s) =>
                              s.lyricsEnabled === undefined ? s : { ...s, lyricsEnabled: undefined }
                            );
                            commitDiscreteMutation();
                            setSelectedLyricBandIds([]);
                            setAnchorLyricBandId(null);
                            if (showLyricsSearchBands) {
                              setSession((prev) =>
                                prev
                                  ? { ...prev, systems: resetSystems, lyricSearchBands: undefined }
                                  : prev
                              );
                              void fetchLyricBands(undefined, resetSystems);
                            } else {
                              setSession((prev) =>
                                prev
                                  ? { ...prev, systems: resetSystems, lyricSearchBands: undefined }
                                  : prev
                              );
                            }
                          }}
                          className="py-1.5 px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] text-slate-600 cursor-pointer"
                          title={
                            uiLanguage === 'en'
                              ? 'Reset search band, staff selection & line detection to automatic'
                              : 'Suchbereich, Zeilenauswahl & Zeilenerkennung auf Automatik zurücksetzen'
                          }
                        >
                          Auto
                        </button>
                      )}
                    </div>

                    {/* Track-based lyric search toggle list */}
                    {lyricTracks.length > 0 && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 text-[11px]">
                            {uiLanguage === 'en' ? 'Lyric staves' : 'Liedtext-Zeilen'}
                          </span>
                          {!hasAnyActiveLyricSystem && (
                            <span className="text-[10px] text-amber-800 font-medium">
                              {uiLanguage === 'en' ? 'No staff active' : 'Keine Spur aktiv'}
                            </span>
                          )}
                        </div>
                        <GroupedTrackList
                          tracks={lyricTracks}
                          className="space-y-1 pr-0.5"
                          renderRow={(trackNum, trackSystems, rowIdx) => {
                            const enabledCount = trackSystems.filter(isSystemLyricActive).length;
                            const allChecked = enabledCount === trackSystems.length;
                            const isMixed = enabledCount > 0 && !allChecked;
                            const partNames = Array.from(
                              new Set(
                                trackSystems
                                  .map((s) => s.partName?.trim())
                                  .filter((name): name is string => Boolean(name))
                              )
                            );
                            const badge = trackSystems[0]
                              ? formatStaffTrackBadge(trackSystems[0], sortedSystems)
                              : `S${trackNum}`;
                            const label = `${badge}${partNames.length > 0 ? ` · ${partNames.join(' / ')}` : ''}`;
                            const isLowerGrand = trackSystems.every((s) => lowerGrandIds.has(s.id));
                            return (
                              <label
                                key={`lyric-track-${trackNum}-${rowIdx}`}
                                className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-white cursor-pointer select-none"
                                title={
                                  isMixed
                                    ? uiLanguage === 'en'
                                      ? `${enabledCount} of ${trackSystems.length} staves active — click enables all`
                                      : `${enabledCount} von ${trackSystems.length} Systemen aktiv — Klick aktiviert alle`
                                    : isLowerGrand
                                      ? uiLanguage === 'en'
                                        ? 'Lower staff of a piano brace (auto-enabled only if text is found)'
                                        : 'Untere Zeile einer Klavierklammer (nur bei erkanntem Text automatisch aktiv)'
                                      : uiLanguage === 'en'
                                        ? `Toggle ${trackSystems.length} ${trackSystems.length === 1 ? 'staff' : 'staves'}`
                                        : `${trackSystems.length} ${trackSystems.length === 1 ? 'System' : 'Systeme'} umschalten`
                                }
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={allChecked}
                                    ref={(el) => {
                                      if (el) el.indeterminate = isMixed;
                                    }}
                                    disabled={isCurrentLocked || isLyricsOcrLoading}
                                    onChange={() => handleToggleLyricTrack(trackSystems, !allChecked)}
                                    className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer shrink-0 disabled:cursor-not-allowed"
                                  />
                                  <span className="text-[11px] text-slate-800 truncate">
                                    {label}
                                  </span>
                                </span>
                                <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                                  {isMixed
                                    ? `${enabledCount}/${trackSystems.length}`
                                    : isLowerGrand && !allChecked
                                      ? uiLanguage === 'en'
                                        ? 'Auto off'
                                        : 'Auto aus'
                                      : trackSystems.length > 1
                                        ? `${trackSystems.length} Syst.`
                                        : ''}
                                </span>
                              </label>
                            );
                          }}
                        />
                      </div>
                    )}

                    {showLyricsSearchBands && (
                      <div className="text-[10px] text-emerald-900 bg-emerald-50/80 border border-emerald-200 rounded px-2.5 py-1.5 space-y-1">
                        <p>
                          {uiLanguage === 'en' ? (
                            <>
                              Add bands with <strong>+</strong>, remove them with the{' '}
                              <strong>Erase</strong> tool, or drag vertically.
                            </>
                          ) : (
                            <>
                              Bereiche mit <strong>+</strong> hinzufügen, mit dem{' '}
                              <strong>Lösch-Werkzeug</strong> entfernen oder in Y-Richtung
                              verschieben.
                            </>
                          )}
                        </p>
                        <p className="text-emerald-800">
                          <strong>
                            {uiLanguage === 'en' ? 'Multi-select:' : 'Mehrfachauswahl:'}
                          </strong>{' '}
                          {uiLanguage === 'en'
                            ? 'Click / Ctrl+Click / Shift+Drag / Ctrl+A'
                            : 'Klick / Strg+Klick / Umschalt+Ziehen / Strg+A'}
                          {selectedLyricBandIds.length > 0 && (
                            <span className="ml-1 font-semibold text-red-700">
                              ({selectedLyricBandIds.length}{' '}
                              {uiLanguage === 'en' ? 'bands' : 'Bereiche'})
                            </span>
                          )}
                          {selectedRowCtxs.length > 1 && (
                            <span className="ml-1 font-semibold text-red-700">
                              ({selectedRowCtxs.length}{' '}
                              {uiLanguage === 'en' ? 'lines' : 'Zeilen'})
                            </span>
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  {lyricsStatusMessage && (
                    <p className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                      {lyricsStatusMessage}
                    </p>
                  )}
                  {lyricError && (
                    <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                      {lyricError}
                    </p>
                  )}

                  {/* Row, Verse & Repeat Menu Controls (always enabled, including during search band editing) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 text-[11px]">
                        {uiLanguage === 'en'
                          ? 'Lyric lines, verses & repeats'
                          : 'Textzeilen, Strophen & Wiederholungen'}
                      </span>
                      {selectedRows.length > 1 ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-100 text-red-900">
                          {uiLanguage === 'en'
                            ? `${selectedRows.length} lines selected`
                            : `${selectedRows.length} Zeilen gewählt`}
                        </span>
                      ) : selectedRowCtx ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900">
                          {uiLanguage === 'en' ? 'S' : 'Z'}
                          {selectedRowCtx.sysIdx + 1} ·{' '}
                          {formatLyricRowLabel(
                            selectedRow!.verses,
                            selectedRow!.repeats,
                            selectedRow!.label,
                            uiLanguage
                          )}
                        </span>
                      ) : null}
                    </div>

                    {!selectedRow ? (
                      <button
                        type="button"
                        disabled={isCurrentLocked}
                        title={
                          uiLanguage === 'en'
                            ? 'Add first lyric line below staff'
                            : 'Erste Liedtext-Zeile unterhalb hinzufügen'
                        }
                        onClick={() => addRowRelative('first')}
                        className="w-full py-1.5 px-2.5 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {uiLanguage === 'en'
                            ? 'Add first lyric line'
                            : 'Erste Textzeile hinzufügen'}
                        </span>
                      </button>
                    ) : (
                      <>
                        {/* Add/remove rows above or below current row */}
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            disabled={isCurrentLocked}
                            onClick={() => addRowRelative('above')}
                            title={
                              uiLanguage === 'en'
                                ? 'Add new lyric line directly above selected line'
                                : 'Neue Textzeile direkt über der ausgewählten Zeile hinzufügen'
                            }
                            className="py-1 px-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[10px] font-medium cursor-pointer disabled:opacity-45"
                          >
                            {uiLanguage === 'en' ? '+ Line above' : '+ Zeile darüber'}
                          </button>
                          <button
                            type="button"
                            disabled={isCurrentLocked}
                            onClick={() => addRowRelative('below')}
                            title={
                              uiLanguage === 'en'
                                ? 'Add new lyric line directly below selected line'
                                : 'Neue Textzeile direkt unter der ausgewählten Zeile hinzufügen'
                            }
                            className="py-1 px-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[10px] font-medium cursor-pointer disabled:opacity-45"
                          >
                            {uiLanguage === 'en' ? '+ Line below' : '+ Zeile darunter'}
                          </button>
                          <button
                            type="button"
                            disabled={isCurrentLocked}
                            onClick={removeSelectedRows}
                            title={
                              selectedRows.length > 1
                                ? uiLanguage === 'en'
                                  ? `Remove ${selectedRows.length} selected lyric lines`
                                  : `${selectedRows.length} ausgewählte Textzeilen entfernen`
                                : uiLanguage === 'en'
                                  ? 'Remove selected lyric line and its syllables'
                                  : 'Ausgewählte Textzeile inklusive ihrer Silben entfernen'
                            }
                            className="py-1 px-1.5 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {selectedRows.length > 1
                                ? uiLanguage === 'en'
                                  ? `Remove (${selectedRows.length})`
                                  : `Weg (${selectedRows.length})`
                                : uiLanguage === 'en'
                                  ? 'Remove'
                                  : 'Zeile weg'}
                            </span>
                          </button>
                        </div>

                        {/* Verse assignment (single-click exclusive; Ctrl/Cmd+Click multi-select) */}
                        <div className="space-y-1">
                          <span className="block text-[10px] text-slate-600">
                            {uiLanguage === 'en' ? (
                              <>
                                Verse(s){' '}
                                <span className="text-slate-400">
                                  (Ctrl+Click for multi-select)
                                </span>
                                :
                              </>
                            ) : (
                              <>
                                Strophe(n){' '}
                                <span className="text-slate-400">
                                  (Strg+Klick für Mehrfachauswahl)
                                </span>
                                :
                              </>
                            )}
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {[1, 2, 3, 4].map((v) => {
                              const matchCount = selectedRows.filter((r) =>
                                r.verses.includes(v)
                              ).length;
                              const allActive = matchCount === selectedRows.length;
                              const someActive = matchCount > 0 && !allActive;
                              return (
                                <button
                                  key={`row-v-${v}`}
                                  type="button"
                                  disabled={isCurrentLocked}
                                  title={
                                    uiLanguage === 'en'
                                      ? `Verse ${v} (Ctrl+Click for multi-select)`
                                      : `Strophe ${v} (Strg+Klick für Mehrfachauswahl)`
                                  }
                                  onClick={(e) => {
                                    const isMulti = e.ctrlKey || e.metaKey;
                                    updateRowsMeta(selectedRows, (r) => {
                                      if (!isMulti) {
                                        return { verses: [v] };
                                      }
                                      const hasV = r.verses.includes(v);
                                      const next = hasV
                                        ? r.verses.filter((item) => item !== v)
                                        : [...r.verses, v];
                                      return next.length > 0 ? { verses: next } : {};
                                    });
                                  }}
                                  className={`py-1 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-45 ${
                                    allActive
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : someActive
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-400 border-dashed'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {uiLanguage === 'en' ? 'V.' : 'Str.'} {v}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Repeat pass assignment (single-click exclusive; Ctrl/Cmd+Click multi-select) */}
                        <div className="space-y-1">
                          <span className="block text-[10px] text-slate-600">
                            {uiLanguage === 'en' ? (
                              <>
                                Repeat{' '}
                                <span className="text-slate-400">
                                  (Ctrl+Click for multi-select)
                                </span>
                                :
                              </>
                            ) : (
                              <>
                                Wiederholung{' '}
                                <span className="text-slate-400">
                                  (Strg+Klick für Mehrfachauswahl)
                                </span>
                                :
                              </>
                            )}
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {([0, 1, 2, 3] as const).map((rep) => {
                              const matchCount = selectedRows.filter((r) => {
                                const reps = r.repeats ?? [];
                                return rep === 0 ? reps.length === 0 : reps.includes(rep);
                              }).length;
                              const allActive = matchCount === selectedRows.length;
                              const someActive = matchCount > 0 && !allActive;
                              return (
                                <button
                                  key={`row-rep-${rep}`}
                                  type="button"
                                  disabled={isCurrentLocked}
                                  title={
                                    rep === 0
                                      ? uiLanguage === 'en'
                                        ? 'Show on all passes'
                                        : 'Bei allen Durchgängen anzeigen'
                                      : uiLanguage === 'en'
                                        ? `Repeat pass ${rep} (Ctrl+Click for multi-select)`
                                        : `${rep}. Durchgang (Strg+Klick für Mehrfachauswahl)`
                                  }
                                  onClick={(e) => {
                                    if (rep === 0) {
                                      updateRowsMeta(selectedRows, () => ({ repeats: undefined }));
                                      return;
                                    }
                                    const isMulti = e.ctrlKey || e.metaKey;
                                    updateRowsMeta(selectedRows, (r) => {
                                      if (!isMulti) {
                                        return { repeats: [rep] };
                                      }
                                      const reps = r.repeats ?? [];
                                      const next = reps.includes(rep)
                                        ? reps.filter((item) => item !== rep)
                                        : [...reps, rep].sort((a, b) => a - b);
                                      return { repeats: next.length > 0 ? next : undefined };
                                    });
                                  }}
                                  className={`py-1 rounded border text-[10px] font-medium cursor-pointer disabled:opacity-45 ${
                                    allActive
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : someActive
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-400 border-dashed'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {rep === 0
                                    ? uiLanguage === 'en'
                                      ? 'All'
                                      : 'Alle'
                                    : uiLanguage === 'en'
                                      ? `${rep}x`
                                      : `${rep}. Mal`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Editable Verse Text Window with numeric-only tabs */}
                  {(() => {
                    const draftLines = verseTextDraft.split('\n');
                    const draftSyllableCount = draftLines.reduce(
                      (sum, line) => sum + parseRunningLineToParsedSyllables(line).length,
                      0
                    );

                    const handleApplyVerseText = () => {
                      if (!session || isCurrentLocked) return;
                      const effVerse = verseEditorInfo.effectiveVerse;
                      const targetRows = verseEditorInfo.rows;
                      const rawLines = verseTextDraft.split('\n');

                      commitDiscreteMutation();
                      let appliedCount = 0;

                      setSession((prev) => {
                        if (!prev) return prev;
                        const bands = { ...(prev.lyricSearchBands ?? {}) };
                        let effectiveTargets = targetRows;

                        // If no row exists for this verse yet and the user typed text, create one on the first system with notes
                        if (effectiveTargets.length === 0) {
                          const hasAnyText = rawLines.some((l) => l.trim().length > 0);
                          if (!hasAnyText) return prev;
                          const sysList = [...prev.systems].sort((a, b) => a.leftTopY - b.leftTopY);
                          const targetSys =
                            sysList.find((s) => prev.noteheads.some((n) => n.systemId === s.id)) ??
                            sysList[0];
                          if (!targetSys) return prev;
                          const avgGap = getSystemGeometryAtX(
                            targetSys,
                            (targetSys.leftX + targetSys.rightX) / 2
                          ).lineGap;
                          const rowH = Math.max(17, Math.round(avgGap * 1.48));
                          const staffBot = Math.round(
                            Math.max(targetSys.leftBottomY, targetSys.rightBottomY)
                          );
                          const existingSysRows = bands[targetSys.id]?.rows ?? [];
                          const yTop =
                            existingSysRows.length > 0
                              ? Math.max(...existingSysRows.map((r) => r.yBottom)) +
                                Math.max(3, Math.round(avgGap * 0.25))
                              : Math.round(staffBot + avgGap * 0.65);
                          const newRow: LyricRowBand = {
                            id: `row-${targetSys.id}-v${effVerse}-${Date.now()}`,
                            systemId: targetSys.id,
                            yTop,
                            yBottom: yTop + rowH,
                            verses: [effVerse],
                          };
                          const updatedRows = [...existingSysRows, newRow].sort(
                            (a, b) => a.yTop - b.yTop
                          );
                          bands[targetSys.id] = {
                            topY: Math.min(
                              bands[targetSys.id]?.topY ?? yTop - 3,
                              yTop - 2
                            ),
                            bottomY: Math.max(
                              bands[targetSys.id]?.bottomY ?? yTop + rowH + 3,
                              yTop + rowH + 2
                            ),
                            rows: updatedRows,
                          };
                          effectiveTargets = [{ sys: targetSys, row: newRow, items: [] }];
                        }

                        const removeRowIds = new Set(effectiveTargets.map((t) => t.row.id));
                        const keptLyrics = (prev.lyrics ?? []).filter((ly) => {
                          if (ly.rowId && removeRowIds.has(ly.rowId)) return false;
                          if (!ly.rowId) {
                            return !effectiveTargets.some(
                              (t) =>
                                t.sys.id === ly.systemId &&
                                (t.row.verses.length > 0 ? t.row.verses : [1]).includes(ly.verse)
                            );
                          }
                          return true;
                        });

                        const addedLyrics: GuidedLyricItem[] = [];
                        for (let ri = 0; ri < effectiveTargets.length; ri++) {
                          const { sys, row } = effectiveTargets[ri];
                          const avgGap = getSystemGeometryAtX(
                            sys,
                            (sys.leftX + sys.rightX) / 2
                          ).lineGap;
                          const slots = getLyricNoteSlotsForSystem(
                            sys.id,
                            prev.noteheads,
                            avgGap
                          );
                          const lineText =
                            ri === effectiveTargets.length - 1 &&
                            rawLines.length > effectiveTargets.length
                              ? rawLines.slice(ri).join(' ')
                              : (rawLines[ri] ?? '');
                          const parsed = parseRunningLineToParsedSyllables(lineText);
                          if (parsed.length === 0) continue;

                          const rowVerses = row.verses.length > 0 ? row.verses : [effVerse];
                          const rowLabel = formatLyricRowLabel(
                            rowVerses,
                            row.repeats,
                            row.label,
                            uiLanguage
                          );
                          const built: GuidedLyricItem[] = [];
                          const fallbackStartX =
                            slots.length > 0 ? slots[0].x : sys.leftX + Math.round(avgGap * 3);
                          const fallbackStepX = Math.max(20, Math.round(avgGap * 2.4));

                          for (let si = 0; si < parsed.length; si++) {
                            const p = parsed[si];
                            const slot = si < slots.length ? slots[si] : null;
                            const estW = Math.max(
                              16,
                              Math.round(Math.max(2, p.rawText.length) * avgGap * 0.62)
                            );
                            const cx = slot
                              ? slot.x
                              : (slots.length > 0 ? slots[slots.length - 1].x : fallbackStartX) +
                                (si - Math.max(0, slots.length - 1)) * fallbackStepX;
                            built.push({
                              id: `lyr-${sys.id}-v${effVerse}-${row.id}-${si}-${Date.now()}`,
                              systemId: sys.id,
                              rowId: row.id,
                              verse: rowVerses[0] ?? effVerse,
                              verses: rowVerses,
                              repeats: row.repeats,
                              rowLabel,
                              x: Math.round(cx - estW / 2),
                              y: row.yTop,
                              width: estW,
                              height: Math.max(12, Math.round(avgGap * 1.15)),
                              rawText: p.rawText,
                              displayText: p.displayText,
                              syllabic: p.syllabic,
                              text: p.text,
                              extend: p.extend || undefined,
                              isExtendContinuation: p.isExtendContinuation || undefined,
                              anchorNoteId: slot?.anchorNoteId,
                              source: 'manual',
                            });
                          }

                          const resolved = resolveRowSyllabics(built);
                          for (const item of resolved) {
                            item.rowId = row.id;
                            item.verse = rowVerses[0] ?? effVerse;
                            item.verses = rowVerses;
                            item.repeats = row.repeats;
                            item.rowLabel = rowLabel;
                            addedLyrics.push(item);
                          }
                          appliedCount += resolved.length;
                        }

                        return {
                          ...prev,
                          lyricSearchBands: bands,
                          lyrics: sortGuidedLyrics([...keptLyrics, ...addedLyrics]),
                        };
                      });

                      setIsVerseDraftDirty(false);
                      setLyricError(null);
                      setLyricsStatusMessage(
                        uiLanguage === 'en'
                          ? `${appliedCount} syllable${appliedCount === 1 ? '' : 's'} applied to verse ${effVerse}.`
                          : `${appliedCount} Silbe${appliedCount === 1 ? '' : 'n'} in Strophe ${effVerse} übernommen.`
                      );
                    };

                    return (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 text-[11px]">
                            {uiLanguage === 'en' ? 'Edit verse text' : 'Strophentext bearbeiten'}
                          </span>
                          <div
                            className="flex items-center gap-1"
                            role="tablist"
                            aria-label={uiLanguage === 'en' ? 'Verses' : 'Strophen'}
                          >
                            {verseEditorInfo.verseNumbers.map((vNum) => {
                              const isActiveTab = vNum === verseEditorInfo.effectiveVerse;
                              return (
                                <button
                                  key={`verse-tab-${vNum}`}
                                  type="button"
                                  role="tab"
                                  aria-selected={isActiveTab}
                                  title={
                                    uiLanguage === 'en'
                                      ? `Edit verse ${vNum}`
                                      : `Strophe ${vNum} bearbeiten`
                                  }
                                  onClick={() => {
                                    setActiveVerseTab(vNum);
                                    setIsVerseDraftDirty(false);
                                    setLyricError(null);
                                  }}
                                  className={`min-w-[24px] h-6 px-1.5 rounded border text-[11px] font-semibold cursor-pointer transition-colors ${
                                    isActiveTab
                                      ? 'bg-emerald-700 border-emerald-700 text-white'
                                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {vNum}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <textarea
                          value={verseTextDraft}
                          disabled={isCurrentLocked}
                          rows={Math.min(8, Math.max(3, verseEditorInfo.rows.length || 3))}
                          onChange={(e) => {
                            setVerseTextDraft(e.target.value);
                            setIsVerseDraftDirty(true);
                          }}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isVerseDraftDirty) {
                              e.preventDefault();
                              handleApplyVerseText();
                            }
                          }}
                          placeholder="Oh Tan-nen-baum, o, Tan-nen-baum..."
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 disabled:bg-slate-100"
                        />

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-500">
                            {uiLanguage === 'en'
                              ? `${draftSyllableCount} syllable${draftSyllableCount === 1 ? '' : 's'}`
                              : `${draftSyllableCount} Silbe${draftSyllableCount === 1 ? '' : 'n'}`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isVerseDraftDirty && (
                              <button
                                type="button"
                                title={
                                  uiLanguage === 'en'
                                    ? 'Discard unapplied lyric text changes'
                                    : 'Nicht übernommene Textänderungen verwerfen'
                                }
                                onClick={() => {
                                  setVerseTextDraft(verseEditorInfo.computedText);
                                  setIsVerseDraftDirty(false);
                                }}
                                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 text-[10px] font-medium cursor-pointer"
                              >
                                {uiLanguage === 'en' ? 'Reset' : 'Zurücksetzen'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isCurrentLocked || !isVerseDraftDirty}
                              title={
                                uiLanguage === 'en'
                                  ? 'Apply verse text to score (Ctrl+Enter)'
                                  : 'Strophentext ins Blatt übernehmen (Strg+Enter)'
                              }
                              onClick={handleApplyVerseText}
                              className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-[10px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                            >
                              {uiLanguage === 'en' ? 'Apply' : 'Übernehmen'}
                            </button>
                          </div>
                        </div>

                        <p className="text-[10px] text-slate-500">
                          {uiLanguage === 'en' ? (
                            <>
                              One lyric line per staff. Split syllables with{' '}
                              <code className="font-mono">-</code> (e.g.,{' '}
                              <code className="font-mono">Si-lent night</code>), extend with{' '}
                              <code className="font-mono">_</code> (e.g.,{' '}
                              <code className="font-mono">sing _ _</code>).
                            </>
                          ) : (
                            <>
                              Eine Textzeile pro Notenzeile. Silben mit{' '}
                              <code className="font-mono">-</code> trennen (z.&nbsp;B.{' '}
                              <code className="font-mono">Tan-nen-baum</code>), Melisma mit{' '}
                              <code className="font-mono">_</code> (z.&nbsp;B.{' '}
                              <code className="font-mono">neu _ _</code>).
                            </>
                          )}
                        </p>
                      </div>
                    );
                  })()}

                  <p className="text-[10px] text-slate-500 border-t border-slate-200 pt-2">
                    {uiLanguage === 'en' ? (
                      <>
                        Type directly into table cells below the notes (trailing{' '}
                        <code className="font-mono">-</code> splits and jumps to the next note,{' '}
                        <code className="font-mono">_</code> adds a melisma extender and jumps
                        next).
                      </>
                    ) : (
                      <>
                        Texteingabe direkt in der Tabellenzelle unter den Noten (
                        <code className="font-mono">-</code> am Ende trennt und springt weiter,{' '}
                        <code className="font-mono">_</code> verlängert die vorherige Silbe als
                        Melisma und springt weiter).
                      </>
                    )}
                  </p>
                </div>
              );
            })()}

            {/* OMR STEP 12 (UI STEP 13) CONTROLS: Finale Kontrolle */}
            {omrStep === 12 && !isLyricsStep && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-slate-500">
                      {uiLanguage === 'en' ? 'Measures' : 'Takte'}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                      {measureAnalysis.okMeasureCount} / {measureAnalysis.measureCount} OK
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-slate-500">
                      {uiLanguage === 'en' ? 'Voice mode' : 'Stimmenmodus'}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {(() => {
                        const used = new Set<VoiceNumber>();
                        session.noteheads.forEach((n) =>
                          getNoteheadVoices(n).forEach((v) => used.add(v))
                        );
                        (session.rests ?? []).forEach((r) =>
                          getRestVoices(r).forEach((v) => used.add(v))
                        );
                        const count = Math.max(1, used.size);
                        return uiLanguage === 'en'
                          ? count === 1
                            ? '1 voice'
                            : `${count} voices`
                          : count === 1
                            ? '1 Stimme'
                            : `${count} Stimmen`;
                      })()}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block font-medium text-slate-700">
                      {uiLanguage === 'en' ? 'Voice filter in editor:' : 'Stimmen-Filter im Editor:'}
                    </span>
                    <div
                      className="inline-flex rounded border border-slate-300 bg-slate-50 p-0.5 shrink-0"
                      role="group"
                      aria-label={
                        uiLanguage === 'en'
                          ? 'Display of selected voice'
                          : 'Darstellung gewählter Stimme'
                      }
                    >
                      {(
                        [
                          ['filter', 'Filter'],
                          ['highlight', 'Highlight'],
                        ] as const
                      ).map(([modeKey, modeLabel]) => (
                        <button
                          key={modeKey}
                          type="button"
                          onClick={() => setVoiceDisplayMode(modeKey)}
                          aria-pressed={voiceDisplayMode === modeKey}
                          title={
                            modeKey === 'filter'
                              ? uiLanguage === 'en'
                                ? 'Dim/hide other voices in the editor'
                                : 'Andere Stimmen im Editor ausblenden/abschwächen'
                              : uiLanguage === 'en'
                                ? 'Highlight selected voice in green while keeping others visible'
                                : 'Gewählte Stimme grün hervorheben, alle anderen Stimmen sichtbar lassen'
                          }
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded cursor-pointer transition-colors ${
                            voiceDisplayMode === modeKey
                              ? 'bg-emerald-700 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {modeLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        ['all', uiLanguage === 'en' ? 'All' : 'Alle'],
                        [1, '1 ↑'],
                        [2, '2 ↓'],
                        [3, '3 ↑'],
                        [4, '4 ↓'],
                      ] as const
                    ).map(([vf, label]) => (
                      <button
                        key={String(vf)}
                        type="button"
                        title={
                          vf === 'all'
                            ? uiLanguage === 'en'
                              ? 'Show all voices'
                              : 'Alle Stimmen anzeigen'
                            : `${uiLanguage === 'en' ? 'Filter voice' : 'Stimme filtern'}: ${label}`
                        }
                        onClick={() => setVoiceFilter(vf)}
                        className={`py-1.5 px-1 rounded border text-center font-medium cursor-pointer ${
                          voiceFilter === vf
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 8-Button Input Mode Bar */}
                <div className="space-y-1.5 pt-1 border-t border-slate-200">
                  <div
                    className="grid grid-cols-8 gap-1"
                    role="tablist"
                    aria-label={
                      uiLanguage === 'en' ? 'Control input mode' : 'Eingabemodus in der Kontrolle'
                    }
                  >
                    {(
                      [
                        {
                          mode: 'note',
                          label: uiLanguage === 'en' ? 'Note values' : 'Notenwerte',
                          icon: <NoteValueModeIcon className="w-4 h-4" />,
                        },
                        {
                          mode: 'rest',
                          label: uiLanguage === 'en' ? 'Rests' : 'Pausen',
                          icon: <EighthRestModeIcon className="w-4 h-4" />,
                        },
                        {
                          mode: 'arc',
                          label: uiLanguage === 'en' ? 'Ties & slurs' : 'Bögen',
                          icon: <ArcModeIcon className="w-4 h-4" />,
                        },
                        {
                          mode: 'clef',
                          label: uiLanguage === 'en' ? 'Clefs' : 'Notenschlüssel',
                          icon: <ClefSvgIcon clef="treble" className="w-4 h-4" />,
                        },
                        {
                          mode: 'key',
                          label: uiLanguage === 'en' ? 'Key signature' : 'Tonart',
                          icon: <KeySignatureModeIcon className="w-5 h-4" />,
                        },
                        {
                          mode: 'time',
                          label: uiLanguage === 'en' ? 'Time signature' : 'Taktangabe',
                          icon: <MetronomeModeIcon className="w-4 h-4" />,
                        },
                        {
                          mode: 'accidental',
                          label: uiLanguage === 'en' ? 'Accidentals' : 'Vorzeichen',
                          icon: <AccidentalSvgIcon kind="sharp" className="w-3.5 h-4" />,
                        },
                        {
                          mode: 'harmony',
                          label: uiLanguage === 'en' ? 'Chords' : 'Akkorde',
                          icon: <ChordStackModeIcon className="w-4 h-4" />,
                        },
                      ] as const
                    ).map((item) => {
                      const active = controlInputMode === item.mode;
                      return (
                        <button
                          key={item.mode}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={item.label}
                          title={item.label}
                          onClick={() => switchControlMode(item.mode)}
                          className={`h-9 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {item.icon}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode-specific Menu */}
                {controlInputMode === 'note' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 tabular-nums">
                        {uiLanguage === 'en'
                          ? `Noteheads: ${session.noteheads.length} · Dotted: ${session.noteheads.filter((n) => n.dots > 0).length}`
                          : `Notenköpfe: ${session.noteheads.length} · Punktiert: ${session.noteheads.filter((n) => n.dots > 0).length}`}
                      </span>
                      {session.noteheads.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => selectNeighborNotehead(-1)}
                            title={wt.previousItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                          </button>
                          <button
                            type="button"
                            onClick={() => selectNeighborNotehead(1)}
                            title={wt.nextItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                          </button>
                        </div>
                      )}
                    </div>

                    {!isCurrentLocked && toolMode === 'add' ? (
                      <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2.5">
                        <span className="block font-semibold text-violet-950">
                          {uiLanguage === 'en' ? '+ Add note value' : '+ Eingabe-Werkzeug'}
                        </span>
                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Note value:' : 'Notenwert:'}
                          </span>
                          <div className="grid grid-cols-7 gap-1">
                            {(
                              [
                                ['whole', '1/1'],
                                ['half', '1/2'],
                                ['quarter', '1/4'],
                                ['eighth', '1/8'],
                                ['16th', '1/16'],
                                ['32nd', '1/32'],
                                ['64th', '1/64'],
                              ] as [NoteType, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                title={NOTE_TYPE_DE[val]}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, noteType: val }))
                                }
                                className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer ${
                                  stemInputPreset.noteType === val
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from(
                              {
                                length: session.systems.reduce(
                                  (mx, s) => Math.max(mx, getSystemVoiceCount(s)),
                                  1
                                ),
                              },
                              (_, i) => (i + 1) as VoiceNumber
                            ).map((v) => {
                              const active = stemInputPreset.voices.includes(v);
                              const arrow = v === 1 || v === 3 ? '↑' : '↓';
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={active}
                                  title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                  onClick={() =>
                                    setStemInputPreset((p) => {
                                      if (p.voices.includes(v)) {
                                        const next = p.voices.filter((cv) => cv !== v);
                                        return { ...p, voices: next.length > 0 ? next : p.voices };
                                      }
                                      return {
                                        ...p,
                                        voices: [...p.voices, v].sort((a, b) => a - b) as VoiceNumber[],
                                      };
                                    })
                                  }
                                  className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                    active
                                      ? 'bg-violet-700 text-white border-violet-700'
                                      : 'bg-white border-violet-200 text-slate-700'
                                  }`}
                                >
                                  {v} {arrow}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                [undefined, uiLanguage === 'en' ? 'Keep' : 'Behalten'],
                                [0, uiLanguage === 'en' ? 'None' : 'Ohne'],
                                [1, '·'],
                                [2, '··'],
                              ] as Array<[0 | 1 | 2 | undefined, string]>
                            ).map(([dotVal, label]) => (
                              <button
                                key={String(dotVal)}
                                type="button"
                                title={label}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, dots: dotVal }))
                                }
                                className={`py-1 px-1 rounded border text-center font-medium cursor-pointer ${
                                  stemInputPreset.dots === dotVal
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en'
                              ? 'Stem side on notehead (chords / seconds):'
                              : 'Halsseite am Notenkopf (Sekunden im Akkord):'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ['auto', uiLanguage === 'en' ? 'Default' : 'Standard'],
                                ['left', uiLanguage === 'en' ? 'Left' : 'Links'],
                                ['right', uiLanguage === 'en' ? 'Right' : 'Rechts'],
                              ] as const
                            ).map(([side, label]) => (
                              <button
                                key={side}
                                type="button"
                                title={label}
                                onClick={() =>
                                  setStemInputPreset((p) => ({ ...p, stemSide: side }))
                                }
                                className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                  (stemInputPreset.stemSide ?? 'auto') === side
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (selectedNoteheads.length > 0 || selectedRests.length > 0) ? (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                        <div className="font-semibold text-slate-800">
                          {selectedNoteheads.length > 0 && selectedRests.length > 0
                            ? uiLanguage === 'en'
                              ? `${selectedNoteheads.length} notes & ${selectedRests.length} rests selected`
                              : `${selectedNoteheads.length} Noten & ${selectedRests.length} Pausen ausgewählt`
                            : selectedNoteheads.length === 1 && selectedNotehead
                              ? `Note: ${formatPitchLabel(selectedNotehead.finalPitch)} · ${NOTE_TYPE_DE[selectedNotehead.noteType]}${selectedNotehead.dots > 0 ? '.'.repeat(selectedNotehead.dots) : ''}`
                              : selectedNoteheads.length > 1
                                ? uiLanguage === 'en'
                                  ? `${selectedNoteheads.length} noteheads selected`
                                  : `${selectedNoteheads.length} Notenköpfe ausgewählt`
                                : selectedRest
                                  ? `${uiLanguage === 'en' ? 'Rest' : 'Pause'}: ${NOTE_TYPE_DE[selectedRest.restType]}${selectedRest.dots > 0 ? '.'.repeat(selectedRest.dots) : ''}`
                                  : uiLanguage === 'en'
                                    ? `${selectedRests.length} rests selected`
                                    : `${selectedRests.length} Pausen ausgewählt`}
                        </div>

                        {!isCurrentLocked && (
                          <div className="space-y-2.5">
                            {selectedNoteheads.length > 0 && selectedRests.length === 0 ? (
                              <>
                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Note value:' : 'Notenwert:'}
                                  </span>
                                  <div className="grid grid-cols-7 gap-1">
                                    {(
                                      [
                                        ['whole', '1/1'],
                                        ['half', '1/2'],
                                        ['quarter', '1/4'],
                                        ['eighth', '1/8'],
                                        ['16th', '1/16'],
                                        ['32nd', '1/32'],
                                        ['64th', '1/64'],
                                      ] as [NoteType, string][]
                                    ).map(([val, label]) => (
                                      <button
                                        key={val}
                                        type="button"
                                        title={`${NOTE_TYPE_DE[val]} (Alt+↑ / Alt+↓)`}
                                        onClick={() => applySelectedNoteDuration(val, true)}
                                        className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer transition-colors ${
                                          selectedNoteheads.every((n) => n.noteType === val)
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung der Note:'}
                                  </span>
                                  <div className="grid grid-cols-3 gap-1">
                                    {([0, 1, 2] as const).map((d) => (
                                      <button
                                        key={d}
                                        type="button"
                                        title={
                                          d === 0
                                            ? uiLanguage === 'en'
                                              ? 'No dots (,)'
                                              : 'Ohne Punktierung (,)'
                                            : d === 1
                                              ? uiLanguage === 'en'
                                                ? '1 dot (. / ,)'
                                                : '1 Punkt (. / ,)'
                                              : uiLanguage === 'en'
                                                ? '2 dots (.)'
                                                : '2 Punkte (.)'
                                        }
                                        onClick={() => updateSelectedNoteheads({ dots: d })}
                                        className={`py-1 px-2 rounded border text-center cursor-pointer transition-colors ${
                                          selectedNoteheads.every((n) => n.dots === d)
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        {d === 0
                                          ? uiLanguage === 'en'
                                            ? 'None'
                                            : 'Ohne'
                                          : d === 1
                                            ? uiLanguage === 'en'
                                              ? '1 dot (·)'
                                              : '1 Punkt (·)'
                                            : uiLanguage === 'en'
                                              ? '2 dots (··)'
                                              : '2 Punkte (··)'}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                                  </span>
                                  <div className="grid grid-cols-2 gap-1">
                                    {Array.from(
                                      {
                                        length: selectedNoteheads.reduce(
                                          (mx, nh) =>
                                            Math.max(
                                              mx,
                                              getSystemVoiceCount(
                                                session.systems.find((s) => s.id === nh.systemId)
                                              )
                                            ),
                                          1
                                        ),
                                      },
                                      (_, i) => (i + 1) as VoiceNumber
                                    ).map((v) => {
                                      const allActive = selectedNoteheads.every((n) =>
                                        getNoteheadVoices(n).includes(v)
                                      );
                                      const someActive =
                                        !allActive &&
                                        selectedNoteheads.some((n) =>
                                          getNoteheadVoices(n).includes(v)
                                        );
                                      const arrow = v === 1 || v === 3 ? '↑' : '↓';
                                      return (
                                        <button
                                          key={v}
                                          type="button"
                                          aria-pressed={allActive}
                                          title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                          onClick={() => toggleSelectedNoteheadVoice(v)}
                                          className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                                            allActive
                                              ? 'bg-blue-700 text-white border-blue-700'
                                              : someActive
                                                ? 'bg-blue-50 text-blue-800 border-blue-400'
                                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                          }`}
                                        >
                                          {v} {arrow}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-1">
                                    {uiLanguage === 'en'
                                      ? 'Single-voice staves allow Voice 1 only (automatic stem direction).'
                                      : 'Bei einstimmigen Zeilen ist nur Stimme 1 verfügbar (automatische Halsrichtung).'}
                                  </p>
                                </div>

                                {selectedNoteheads.some((n) => n.stemDirection !== 'none') && (
                                  <div>
                                    <span className="block text-slate-600 mb-1">
                                      {uiLanguage === 'en'
                                        ? 'Stem side on notehead (chord seconds):'
                                        : 'Halsseite am Notenkopf (Akkord-Sekunden):'}
                                    </span>
                                    <div className="grid grid-cols-3 gap-1">
                                      {(
                                        [
                                          ['auto', uiLanguage === 'en' ? 'Default' : 'Standard'],
                                          ['left', uiLanguage === 'en' ? 'Left' : 'Links'],
                                          ['right', uiLanguage === 'en' ? 'Right' : 'Rechts'],
                                        ] as const
                                      ).map(([side, label]) => {
                                        const isActiveSide = selectedNoteheads.every((n) => {
                                          if (n.stemDirection === 'none') return true;
                                          if (side === 'auto') return !n.upStemSide && !n.downStemSide;
                                          if (n.stemDirection === 'up') return n.upStemSide === side;
                                          if (n.stemDirection === 'down') return n.downStemSide === side;
                                          return n.upStemSide === side && n.downStemSide === side;
                                        });
                                        return (
                                          <button
                                            key={side}
                                            type="button"
                                            title={label}
                                            onClick={() => applySelectedNoteStemSide(side)}
                                            className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                              isActiveSide
                                                ? 'bg-emerald-700 text-white border-emerald-700'
                                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                            }`}
                                          >
                                            {label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                                  </span>
                                  <div className="grid grid-cols-2 gap-1">
                                    {Array.from(
                                      {
                                        length: [...selectedNoteheads, ...selectedRests].reduce(
                                          (mx, el) =>
                                            Math.max(
                                              mx,
                                              getSystemVoiceCount(
                                                session.systems.find((s) => s.id === el.systemId)
                                              )
                                            ),
                                          1
                                        ),
                                      },
                                      (_, i) => (i + 1) as VoiceNumber
                                    ).map((v) => {
                                      const allActive =
                                        (selectedNoteheads.length === 0 ||
                                          selectedNoteheads.every((n) =>
                                            getNoteheadVoices(n).includes(v)
                                          )) &&
                                        (selectedRests.length === 0 ||
                                          selectedRests.every((r) => getRestVoices(r).includes(v)));
                                      const someActive =
                                        !allActive &&
                                        (selectedNoteheads.some((n) =>
                                          getNoteheadVoices(n).includes(v)
                                        ) ||
                                          selectedRests.some((r) => getRestVoices(r).includes(v)));
                                      const arrow = v === 1 || v === 3 ? '↑' : '↓';
                                      return (
                                        <button
                                          key={v}
                                          type="button"
                                          aria-pressed={allActive}
                                          title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                          onClick={() => {
                                            if (
                                              selectedNoteheads.length > 0 &&
                                              selectedRests.length > 0
                                            ) {
                                              toggleSelectedNoteheadVoice(v);
                                              toggleSelectedRestVoice(v);
                                            } else if (selectedNoteheads.length > 0) {
                                              toggleSelectedNoteheadVoice(v);
                                            } else if (selectedRests.length > 0) {
                                              toggleSelectedRestVoice(v);
                                            }
                                          }}
                                          className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                                            allActive
                                              ? 'bg-blue-700 text-white border-blue-700'
                                              : someActive
                                                ? 'bg-blue-50 text-blue-800 border-blue-400'
                                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                          }`}
                                        >
                                          {v} {arrow}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Value:' : 'Notenwert:'}
                                  </span>
                                  <div className="grid grid-cols-7 gap-1">
                                    {(
                                      [
                                        ['whole', '1/1'],
                                        ['half', '1/2'],
                                        ['quarter', '1/4'],
                                        ['eighth', '1/8'],
                                        ['16th', '1/16'],
                                        ['32nd', '1/32'],
                                        ['64th', '1/64'],
                                      ] as [NoteType, string][]
                                    ).map(([val, label]) => (
                                      <button
                                        key={val}
                                        type="button"
                                        title={`${NOTE_TYPE_DE[val]} (Alt+↑ / Alt+↓)`}
                                        onClick={() => {
                                          if (selectedNoteheads.length > 0) {
                                            applySelectedNoteDuration(val, true);
                                          }
                                          if (selectedRests.length > 0) {
                                            updateSelectedRests({ restType: val });
                                          }
                                        }}
                                        className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer transition-colors ${
                                          (selectedNoteheads.length === 0 ||
                                            selectedNoteheads.every((n) => n.noteType === val)) &&
                                          (selectedRests.length === 0 ||
                                            selectedRests.every((r) => r.restType === val))
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div>
                                  <span className="block text-slate-600 mb-1">
                                    {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                                  </span>
                                  <div className="grid grid-cols-3 gap-1">
                                    {([0, 1, 2] as const).map((d) => (
                                      <button
                                        key={d}
                                        type="button"
                                        title={
                                          d === 0
                                            ? uiLanguage === 'en'
                                              ? 'No dots (,)'
                                              : 'Ohne Punktierung (,)'
                                            : d === 1
                                              ? uiLanguage === 'en'
                                                ? '1 dot (. / ,)'
                                                : '1 Punkt (. / ,)'
                                              : uiLanguage === 'en'
                                                ? '2 dots (.)'
                                                : '2 Punkte (.)'
                                        }
                                        onClick={() => {
                                          if (selectedNoteheads.length > 0) {
                                            updateSelectedNoteheads({ dots: d });
                                          }
                                          if (selectedRests.length > 0) {
                                            updateSelectedRests({ dots: d });
                                          }
                                        }}
                                        className={`py-1 rounded border text-center cursor-pointer ${
                                          (selectedNoteheads.length === 0 ||
                                            selectedNoteheads.every((n) => n.dots === d)) &&
                                          (selectedRests.length === 0 ||
                                            selectedRests.every((r) => r.dots === d))
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white border-slate-300 text-slate-700'
                                        }`}
                                      >
                                        {d === 0 ? '0·' : d === 1 ? '1·' : '2·'}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        {uiLanguage === 'en'
                          ? 'Click a measure below or a note on the score (Ctrl/Shift for multi-select), or use "+" to add a note.'
                          : 'Klicke auf einen Takt unten oder auf eine Note im Blatt (Strg/Umschalt für Mehrfachauswahl) oder nutze „+“, um eine Note zu setzen.'}
                      </p>
                    )}

                    {renderCompactMeasureChecklist()}
                  </div>
                )}

                {controlInputMode === 'rest' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-700 tabular-nums">
                        {uiLanguage === 'en'
                          ? `Rests: ${(session.rests ?? []).length} · Dotted: ${(session.rests ?? []).filter((r) => r.dots > 0).length}`
                          : `Pausen: ${(session.rests ?? []).length} · Punktiert: ${(session.rests ?? []).filter((r) => r.dots > 0).length}`}
                      </span>
                      {(session.rests ?? []).length > 0 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => selectNeighborRest(-1)}
                            title={wt.previousItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                          </button>
                          <button
                            type="button"
                            onClick={() => selectNeighborRest(1)}
                            title={wt.nextItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                          </button>
                        </div>
                      )}
                    </div>

                    {!isCurrentLocked && toolMode === 'add' ? (
                      <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2.5">
                        <span className="block font-semibold text-violet-950">
                          {uiLanguage === 'en' ? '+ Add rest' : '+ Eingabe-Werkzeug'}
                        </span>
                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Rest value:' : 'Pausenwert:'}
                          </span>
                          <div className="grid grid-cols-7 gap-1">
                            {(
                              [
                                ['whole', '1/1'],
                                ['half', '1/2'],
                                ['quarter', '1/4'],
                                ['eighth', '1/8'],
                                ['16th', '1/16'],
                                ['32nd', '1/32'],
                                ['64th', '1/64'],
                              ] as [NoteType, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                title={NOTE_TYPE_DE[val]}
                                onClick={() =>
                                  setRestInputPreset((p) => ({ ...p, restType: val }))
                                }
                                className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer ${
                                  restInputPreset.restType === val
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {([0, 1, 2] as const).map((d) => (
                              <button
                                key={d}
                                type="button"
                                title={
                                  d === 0
                                    ? uiLanguage === 'en'
                                      ? 'None'
                                      : 'Ohne'
                                    : d === 1
                                      ? uiLanguage === 'en'
                                        ? '1 dot (·)'
                                        : '1 Punkt (·)'
                                      : uiLanguage === 'en'
                                        ? '2 dots (··)'
                                        : '2 Punkte (··)'
                                }
                                onClick={() => setRestInputPreset((p) => ({ ...p, dots: d }))}
                                className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                  restInputPreset.dots === d
                                    ? 'bg-violet-700 text-white border-violet-700'
                                    : 'bg-white border-violet-200 text-slate-700'
                                }`}
                              >
                                {d === 0
                                  ? uiLanguage === 'en'
                                    ? 'None'
                                    : 'Ohne'
                                  : d === 1
                                    ? uiLanguage === 'en'
                                      ? '1 dot (·)'
                                      : '1 Punkt (·)'
                                    : uiLanguage === 'en'
                                      ? '2 dots (··)'
                                      : '2 Punkte (··)'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-violet-900/80 mb-1">
                            {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {Array.from(
                              {
                                length: session.systems.reduce(
                                  (mx, s) => Math.max(mx, getSystemVoiceCount(s)),
                                  1
                                ),
                              },
                              (_, i) => (i + 1) as VoiceNumber
                            ).map((v) => {
                              const active = restInputPreset.voices.includes(v);
                              const arrow = v === 1 || v === 3 ? '↑' : '↓';
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  aria-pressed={active}
                                  title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                  onClick={() =>
                                    setRestInputPreset((p) => {
                                      if (p.voices.includes(v)) {
                                        const next = p.voices.filter((cv) => cv !== v);
                                        return { ...p, voices: next.length > 0 ? next : p.voices };
                                      }
                                      return {
                                        ...p,
                                        voices: [...p.voices, v].sort((a, b) => a - b) as VoiceNumber[],
                                      };
                                    })
                                  }
                                  className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer ${
                                    active
                                      ? 'bg-violet-700 text-white border-violet-700'
                                      : 'bg-white border-violet-200 text-slate-700'
                                  }`}
                                >
                                  {v} {arrow}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : selectedRests.length > 0 ? (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {selectedRests.length === 1 && selectedRest
                              ? uiLanguage === 'en'
                                ? `${NOTE_TYPE_DE[selectedRest.restType]}${selectedRest.dots > 0 ? '.'.repeat(selectedRest.dots) : ''} rest (X: ${selectedRest.x} px)`
                                : `${NOTE_TYPE_DE[selectedRest.restType]}${selectedRest.dots > 0 ? '.'.repeat(selectedRest.dots) : ''}-Pause (X: ${selectedRest.x} px)`
                              : uiLanguage === 'en'
                                ? `${selectedRests.length} rests selected`
                                : `${selectedRests.length} Pausen ausgewählt`}
                          </span>
                        </div>

                        {!isCurrentLocked && (
                          <div className="space-y-2.5">
                            <div>
                              <span className="block text-slate-600 mb-1">
                                {uiLanguage === 'en' ? 'Rest value:' : 'Pausenwert:'}
                              </span>
                              <div className="grid grid-cols-7 gap-1">
                                {(
                                  [
                                    ['whole', '1/1'],
                                    ['half', '1/2'],
                                    ['quarter', '1/4'],
                                    ['eighth', '1/8'],
                                    ['16th', '1/16'],
                                    ['32nd', '1/32'],
                                    ['64th', '1/64'],
                                  ] as [NoteType, string][]
                                ).map(([val, label]) => (
                                  <button
                                    key={val}
                                    type="button"
                                    title={`${NOTE_TYPE_DE[val]} (Alt+↑ / Alt+↓)`}
                                    onClick={() => updateSelectedRests({ restType: val })}
                                    className={`py-1 px-0.5 rounded border text-center text-[11px] font-medium cursor-pointer transition-colors ${
                                      selectedRests.every((r) => r.restType === val)
                                        ? 'bg-emerald-700 text-white border-emerald-700'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-slate-600 mb-1">
                                {uiLanguage === 'en' ? 'Augmentation dot:' : 'Punktierung:'}
                              </span>
                              <div className="grid grid-cols-3 gap-1">
                                {([0, 1, 2] as const).map((d) => (
                                  <button
                                    key={d}
                                    type="button"
                                    title={
                                      d === 0
                                        ? uiLanguage === 'en'
                                          ? 'No dots (,)'
                                          : 'Ohne Punktierung (,)'
                                        : d === 1
                                          ? uiLanguage === 'en'
                                            ? '1 dot (. / ,)'
                                            : '1 Punkt (. / ,)'
                                          : uiLanguage === 'en'
                                            ? '2 dots (.)'
                                            : '2 Punkte (.)'
                                    }
                                    onClick={() => updateSelectedRests({ dots: d })}
                                    className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                      selectedRests.every((r) => r.dots === d)
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-white border-slate-300 text-slate-700'
                                    }`}
                                  >
                                    {d === 0
                                      ? uiLanguage === 'en'
                                        ? 'None'
                                        : 'Ohne'
                                      : d === 1
                                        ? uiLanguage === 'en'
                                          ? '1 dot (·)'
                                          : '1 Punkt (·)'
                                        : uiLanguage === 'en'
                                          ? '2 dots (··)'
                                          : '2 Punkte (··)'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-slate-600 mb-1">
                                {uiLanguage === 'en' ? 'Voice:' : 'Stimme:'}
                              </span>
                              <div className="grid grid-cols-2 gap-1">
                                {Array.from(
                                  {
                                    length: selectedRests.reduce(
                                      (mx, r) =>
                                        Math.max(
                                          mx,
                                          getSystemVoiceCount(
                                            session.systems.find((s) => s.id === r.systemId)
                                          )
                                        ),
                                      1
                                    ),
                                  },
                                  (_, i) => (i + 1) as VoiceNumber
                                ).map((v) => {
                                  const allActive = selectedRests.every((r) =>
                                    getRestVoices(r).includes(v)
                                  );
                                  const someActive =
                                    !allActive &&
                                    selectedRests.some((r) => getRestVoices(r).includes(v));
                                  const arrow = v === 1 || v === 3 ? '↑' : '↓';
                                  return (
                                    <button
                                      key={v}
                                      type="button"
                                      aria-pressed={allActive}
                                      title={`${uiLanguage === 'en' ? 'Voice' : 'Stimme'} ${v} ${arrow}`}
                                      onClick={() => toggleSelectedRestVoice(v)}
                                      className={`py-1 px-1.5 rounded border text-center font-medium cursor-pointer transition-colors ${
                                        allActive
                                          ? 'bg-blue-700 text-white border-blue-700'
                                          : someActive
                                            ? 'bg-blue-50 text-blue-800 border-blue-400'
                                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      {v} {arrow}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {selectedRest && (
                              <p className="text-slate-600 tabular-nums">
                                {uiLanguage === 'en'
                                  ? `Duration: ${selectedRest.durationBeats} quarter beats`
                                  : `Dauer: ${selectedRest.durationBeats} Viertelschläge`}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-500">
                        {uiLanguage === 'en'
                          ? 'Drag a rest along the staff, click to adjust it, or use "+" to add a rest.'
                          : 'Ziehe eine Pause entlang der Notenzeile, klicke sie zur Anpassung an oder nutze „+“, um eine Pause zu setzen.'}
                      </p>
                    )}

                    {renderCompactMeasureChecklist()}
                  </div>
                )}

                {controlInputMode === 'arc' && renderArcsPanel()}
                {controlInputMode === 'clef' && renderClefsPanel(true)}
                {controlInputMode === 'key' && renderKeySignaturesPanel(true)}
                {controlInputMode === 'time' && renderTimeSignaturesPanel(true)}
                {controlInputMode === 'accidental' && (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 tabular-nums">
                        {uiLanguage === 'en'
                          ? `Accidentals: ${session.noteheads.filter((n) => n.localAccidental !== 'none').length}`
                          : `Vorzeichen: ${session.noteheads.filter((n) => n.localAccidental !== 'none').length}`}
                      </span>
                      {session.noteheads.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => selectNeighborNotehead(-1)}
                            title={wt.previousItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? '← Prev' : '← Vorherige'}
                          </button>
                          <button
                            type="button"
                            onClick={() => selectNeighborNotehead(1)}
                            title={wt.nextItemTitle}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {uiLanguage === 'en' ? 'Next →' : 'Nächste →'}
                          </button>
                        </div>
                      )}
                    </div>

                    {!isCurrentLocked && toolMode === 'add' && (
                      <div className="bg-violet-50/80 border border-violet-200 rounded-lg p-3 space-y-2">
                        <span className="block font-semibold text-violet-950">
                          {uiLanguage === 'en'
                            ? 'Input preset (+ click on notehead)'
                            : 'Eingabe-Voreinstellung (+ Klick auf Notenkopf)'}
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              ['none', uiLanguage === 'en' ? 'Key sig' : 'Tonart'],
                              ['sharp', '♯'],
                              ['flat', '♭'],
                              ['natural', '♮'],
                            ] as const
                          ).map(([acc, label]) => (
                            <button
                              key={acc}
                              type="button"
                              title={
                                acc === 'sharp'
                                  ? `${label} (#)`
                                  : acc === 'flat'
                                    ? `${label} (b)`
                                    : label
                              }
                              onClick={() => setAccidentalInputPreset(acc)}
                              className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                accidentalInputPreset === acc
                                  ? 'bg-violet-700 text-white border-violet-700'
                                  : 'bg-white border-violet-200 text-slate-700'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {toolMode !== 'add' && selectedNoteheads.length > 0 ? (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                        <div className="font-semibold text-slate-800 tabular-nums">
                          {selectedNoteheads.length === 1 && selectedNotehead
                            ? uiLanguage === 'en'
                              ? `Final: ${formatPitchLabel(selectedNotehead.finalPitch)}`
                              : `Endgültig: ${formatPitchLabel(selectedNotehead.finalPitch)}`
                            : uiLanguage === 'en'
                              ? `${selectedNoteheads.length} noteheads selected`
                              : `${selectedNoteheads.length} Notenköpfe ausgewählt`}
                        </div>
                        {!isCurrentLocked && (
                          <div className="space-y-1.5">
                            <span className="block text-slate-600">
                              {uiLanguage === 'en'
                                ? 'Local accidental on this note:'
                                : 'Lokales Vorzeichen an dieser Note:'}
                            </span>
                            <div className="grid grid-cols-4 gap-1">
                              {(
                                [
                                  ['none', uiLanguage === 'en' ? 'Key sig' : 'Tonart'],
                                  ['sharp', '♯'],
                                  ['flat', '♭'],
                                  ['natural', '♮'],
                                ] as const
                              ).map(([acc, label]) => (
                                <button
                                  key={acc}
                                  type="button"
                                  title={
                                    acc === 'sharp'
                                      ? `${label} (#)`
                                      : acc === 'flat'
                                        ? `${label} (b)`
                                        : label
                                  }
                                  onClick={() => updateSelectedNoteheads({ localAccidental: acc })}
                                  className={`py-1 px-2 rounded border text-center cursor-pointer ${
                                    selectedNoteheads.every((n) => n.localAccidental === acc)
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : 'bg-white border-slate-300 text-slate-700'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : toolMode !== 'add' ? (
                      <p className="text-slate-500">
                        {uiLanguage === 'en'
                          ? 'Click a notehead (Ctrl/Shift for multi-select) or use "+" for direct accidental input (♯ / ♭ / ♮).'
                          : 'Klicke auf einen Notenkopf (Strg/Umschalt für Mehrfachauswahl) oder nutze „+“ für direkte Vorzeichen-Eingabe (♯ / ♭ / ♮).'}
                      </p>
                    ) : null}
                  </div>
                )}
                {controlInputMode === 'harmony' && renderHarmoniesPanel(true)}
              </div>
            )}

            {(omrStep === 7 || omrStep === 9) && (
              <div className="text-xs">{renderCompactMeasureChecklist()}</div>
            )}

            {omrStep >= 6 && (
              <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-1.5">
                <span className="block text-[11px] font-semibold text-slate-800">
                  {uiLanguage === 'en' ? 'Highlight' : 'Hervorheben'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <div
                    role="group"
                    aria-label={uiLanguage === 'en' ? 'Ledger lines' : 'Hilfslinien'}
                    className={`inline-flex items-stretch max-w-full rounded-md border overflow-hidden transition-colors ${
                      showLedgerLines
                        ? 'border-amber-400'
                        : eraseTargetOverlay === 'ledger'
                          ? 'border-red-400'
                          : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={showLedgerLines}
                      onClick={() => {
                        setShowLedgerLines((prev) => {
                          const next = !prev;
                          if (!next && eraseTargetOverlay === 'ledger') {
                            setEraseTargetOverlay('none');
                          }
                          return next;
                        });
                      }}
                      title={
                        uiLanguage === 'en'
                          ? `Highlight ledger lines (${session.ledgerLines?.length ?? 0})`
                          : `Hilfslinien hervorheben (${session.ledgerLines?.length ?? 0})`
                      }
                      className={`min-w-0 px-2 py-1 text-[11px] font-medium truncate cursor-pointer transition-colors ${
                        showLedgerLines
                          ? 'bg-amber-100 text-amber-900 hover:bg-amber-200/70'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {uiLanguage === 'en' ? 'Ledger lines' : 'Hilfslinien'} ({session.ledgerLines?.length ?? 0})
                    </button>
                    {!isCurrentLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowLedgerLines(true);
                          setEraseTargetOverlay((prev) => (prev === 'ledger' ? 'none' : 'ledger'));
                        }}
                        className={`shrink-0 px-1.5 py-1 border-l transition-colors cursor-pointer flex items-center justify-center ${
                          eraseTargetOverlay === 'ledger'
                            ? 'bg-red-100 border-red-300 text-red-700'
                            : showLedgerLines
                              ? 'bg-white border-amber-300 text-red-500 hover:bg-red-50'
                              : 'bg-white border-slate-200 text-red-500 hover:bg-red-50'
                        }`}
                        title={
                          uiLanguage === 'en'
                            ? 'Erase detected ledger lines on click'
                            : 'Erkannte Hilfslinien per Klick entfernen'
                        }
                        aria-label={
                          uiLanguage === 'en'
                            ? 'Erase detected ledger lines'
                            : 'Erkannte Hilfslinien entfernen'
                        }
                        aria-pressed={eraseTargetOverlay === 'ledger'}
                      >
                        <Eraser className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div
                    role="group"
                    aria-label={uiLanguage === 'en' ? 'Beams' : 'Balken'}
                    className={`inline-flex items-stretch max-w-full rounded-md border overflow-hidden transition-colors ${
                      showBeamSpans
                        ? 'border-cyan-400'
                        : eraseTargetOverlay === 'beam'
                          ? 'border-red-400'
                          : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={showBeamSpans}
                      onClick={() => {
                        setShowBeamSpans((prev) => {
                          const next = !prev;
                          if (!next && eraseTargetOverlay === 'beam') {
                            setEraseTargetOverlay('none');
                          }
                          return next;
                        });
                      }}
                      title={
                        uiLanguage === 'en'
                          ? `Highlight beams (${session.beamSpans?.length ?? 0})`
                          : `Balken hervorheben (${session.beamSpans?.length ?? 0})`
                      }
                      className={`min-w-0 px-2 py-1 text-[11px] font-medium truncate cursor-pointer transition-colors ${
                        showBeamSpans
                          ? 'bg-cyan-100 text-cyan-900 hover:bg-cyan-200/70'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {uiLanguage === 'en' ? 'Beams' : 'Balken'} ({session.beamSpans?.length ?? 0})
                    </button>
                    {!isCurrentLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowBeamSpans(true);
                          setEraseTargetOverlay((prev) => (prev === 'beam' ? 'none' : 'beam'));
                        }}
                        className={`shrink-0 px-1.5 py-1 border-l transition-colors cursor-pointer flex items-center justify-center ${
                          eraseTargetOverlay === 'beam'
                            ? 'bg-red-100 border-red-300 text-red-700'
                            : showBeamSpans
                              ? 'bg-white border-cyan-300 text-red-500 hover:bg-red-50'
                              : 'bg-white border-slate-200 text-red-500 hover:bg-red-50'
                        }`}
                        title={
                          uiLanguage === 'en'
                            ? 'Erase detected beams on click'
                            : 'Erkannte Balken per Klick entfernen'
                        }
                        aria-label={
                          uiLanguage === 'en'
                            ? 'Erase detected beams'
                            : 'Erkannte Balken entfernen'
                        }
                        aria-pressed={eraseTargetOverlay === 'beam'}
                      >
                        <Eraser className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

              </div>

              {/* Pinned Bottom Step Navigation Footer */}
              <div className="shrink-0 p-3.5 border-t border-slate-200 bg-white space-y-2">
                {stepError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                    {stepError}
                  </p>
                )}

                {renderAutoDetectGroup(true)}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isStepLoading || activeStep <= 1}
                    title={activeStep > 1 ? wt.backToStep(activeStep - 1) : wt.back}
                    onClick={handleGoToPreviousStep}
                    className="py-2.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 text-slate-800 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>{wt.back}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isStepLoading || (omrStep === 1 && session.systems.length === 0)}
                    onClick={handleConfirmAndAdvance}
                    title={
                      activeStep === 14
                        ? wt.advanceBuildScore
                        : activeStep === 13
                          ? wt.advanceLyrics
                          : activeStep === 12
                            ? wt.advanceVerify
                            : activeStep === 11
                              ? wt.advanceChords
                              : wt.advanceToStep(activeStep + 1)
                    }
                    className="py-2.5 px-3 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isStepLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>{wt.detecting}</span>
                      </>
                    ) : (
                      <>
                        <span>{wt.next}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </aside>
          )}
              </>
            ) : null}
          </div>
        </div>
      )}

      <AutoDetectProgressModal
        state={autoDetectState}
        onCancel={handleCancelAutoDetect}
        onClose={handleCloseAutoDetectModal}
        onOpenLastStep={handleOpenLastAutoDetectStep}
      />
    </div>
  );
};
