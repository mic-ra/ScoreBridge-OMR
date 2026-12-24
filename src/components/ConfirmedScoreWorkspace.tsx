import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Square,
} from 'lucide-react';
import { getTransposeLabel } from '../data/instruments.ts';
import type { NoteType, OmrScoreResult, Pitch } from '../types/omr.ts';
import {
  formatKeySignatureLabel,
  noteTypeToBeats,
  rebuildScoreWithMusicXml,
} from '../utils/musicXmlBuilder.ts';
import { rasterizePdfPageToPng } from '../utils/pdfRasterizer.ts';
import { ScoreAudioPlayer } from '../utils/audioPlayer.ts';
import { SheetMusicSvg } from './SheetMusicSvg.tsx';
import {
  DEFAULT_SIDE_PANEL_WIDTH,
  SidePanelResizeHandle,
} from './SidePanelResizeHandle.tsx';

interface ConfirmedScoreWorkspaceProps {
  score: OmrScoreResult;
  onChangeScore: (nextScore: OmrScoreResult) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isFullscreenPanelOpen: boolean;
  onToggleFullscreenPanel: () => void;
  sidePanelWidth?: number;
  isResizingSidePanel?: boolean;
  onSidePanelResizePointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onSidePanelResizeDoubleClick?: () => void;
  onSidePanelResizeKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  pdfFile: File | null;
  pdfPageCount: number;
  currentPdfPage: number;
  processedPdfPages: number[];
  completedPdfPages?: number[];
  isNextPageLoading: boolean;
  nextPageError: string | null;
  onConfirmNextPdfPage: (pageNum: number) => void;
}

const NOTE_LABELS: Record<NoteType, string> = {
  whole: 'Ganze (1/1)',
  half: 'Halbe (1/2)',
  quarter: 'Viertel (1/4)',
  eighth: 'Achtel (1/8)',
  '16th': 'Sechzehntel (1/16)',
  '32nd': 'Zweiunddreißigstel (1/32)',
  '64th': 'Vierundsechzigstel (1/64)',
};

const NOTE_TYPES_ORDER: NoteType[] = [
  'whole',
  'half',
  'quarter',
  'eighth',
  '16th',
  '32nd',
  '64th',
];

function pickDefaultNextPdfPage(
  currentPdfPage: number,
  pdfPageCount: number,
  processedPdfPages: number[]
): number {
  const processedSet = new Set(processedPdfPages);
  for (let p = currentPdfPage + 1; p <= pdfPageCount; p += 1) {
    if (!processedSet.has(p)) return p;
  }
  for (let p = 1; p <= pdfPageCount; p += 1) {
    if (!processedSet.has(p)) return p;
  }
  return Math.min(pdfPageCount, currentPdfPage + 1);
}

export const ConfirmedScoreWorkspace: React.FC<ConfirmedScoreWorkspaceProps> = ({
  score,
  onChangeScore,
  isFullscreen,
  onToggleFullscreen,
  isFullscreenPanelOpen,
  onToggleFullscreenPanel,
  sidePanelWidth = DEFAULT_SIDE_PANEL_WIDTH,
  isResizingSidePanel = false,
  onSidePanelResizePointerDown,
  onSidePanelResizeDoubleClick,
  onSidePanelResizeKeyDown,
  pdfFile,
  pdfPageCount,
  currentPdfPage,
  processedPdfPages,
  completedPdfPages,
  isNextPageLoading,
  nextPageError,
  onConfirmNextPdfPage,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [activePos, setActivePos] = useState<{ measureIdx: number | null; noteIdx: number | null }>({
    measureIdx: null,
    noteIdx: null,
  });
  const [selectedNote, setSelectedNote] = useState<{
    partIdx?: number;
    measureIdx: number;
    noteIdx: number;
  } | null>(null);
  const [tablePartIdx, setTablePartIdx] = useState<number>(0);
  const [mutedPartIds, setMutedPartIds] = useState<string[]>([]);
  const [soloPartIds, setSoloPartIds] = useState<string[]>([]);
  const [copiedXml, setCopiedXml] = useState(false);
  const [showXmlDrawer, setShowXmlDrawer] = useState(false);
  const [isOpeningMuseScore, setIsOpeningMuseScore] = useState(false);
  const [museScoreNotice, setMuseScoreNotice] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const audioRef = useRef<ScoreAudioPlayer | null>(null);

  // Multi-page PDF "Nächste Seite auswählen" picker state
  const isMultiPagePdf = Boolean(pdfFile && pdfPageCount > 1);
  const [pickerPage, setPickerPage] = useState<number>(() =>
    pickDefaultNextPdfPage(currentPdfPage, pdfPageCount, processedPdfPages)
  );
  const [thumbCache, setThumbCache] = useState<Record<number, string>>({});
  const [isThumbLoading, setIsThumbLoading] = useState(false);
  const [thumbError, setThumbError] = useState<string | null>(null);
  const lastFileRef = useRef<File | null>(null);

  useEffect(() => {
    audioRef.current = new ScoreAudioPlayer();
    return () => {
      audioRef.current?.stop();
    };
  }, []);

  // Reset thumbnail cache when a new PDF file is selected
  useEffect(() => {
    if (lastFileRef.current !== pdfFile) {
      lastFileRef.current = pdfFile;
      setThumbCache({});
      setThumbError(null);
    }
  }, [pdfFile]);

  // Keep picker defaulted to the next unprocessed page when entering Step 13 or changing pages
  useEffect(() => {
    if (!isMultiPagePdf) return;
    setPickerPage(pickDefaultNextPdfPage(currentPdfPage, pdfPageCount, processedPdfPages));
  }, [isMultiPagePdf, currentPdfPage, pdfPageCount, processedPdfPages.length]);

  // Rasterize preview thumbnail for the page currently shown in "Nächste Seite auswählen"
  useEffect(() => {
    if (!pdfFile || !isMultiPagePdf) return;
    if (thumbCache[pickerPage]) {
      setThumbError(null);
      return;
    }
    let cancelled = false;
    setIsThumbLoading(true);
    setThumbError(null);
    rasterizePdfPageToPng(pdfFile, pickerPage, 1.0)
      .then((res) => {
        if (cancelled) return;
        setThumbCache((prev) => ({ ...prev, [pickerPage]: res.dataUrl }));
      })
      .catch((err) => {
        if (cancelled) return;
        setThumbError(
          err instanceof Error ? err.message : 'Seitenvorschau konnte nicht geladen werden.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsThumbLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfFile, isMultiPagePdf, pickerPage, thumbCache]);

  const togglePartMute = (partId: string) => {
    setMutedPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  };

  const togglePartSolo = (partId: string) => {
    setSoloPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  };

  const togglePlayback = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.stop();
      setIsPlaying(false);
      setActivePos({ measureIdx: null, noteIdx: null });
    } else {
      setIsPlaying(true);
      audioRef.current.play(
        score,
        (mIdx, nIdx) => setActivePos({ measureIdx: mIdx, noteIdx: nIdx }),
        () => {
          setIsPlaying(false);
          setActivePos({ measureIdx: null, noteIdx: null });
        },
        { mutedPartIds, soloPartIds }
      );
    }
  };

  const updateSelectedNote = (patch: {
    step?: Pitch['step'];
    alter?: number;
    octave?: number;
    type?: NoteType;
    isRest?: boolean;
  }) => {
    if (!selectedNote) return;
    const { partIdx, measureIdx, noteIdx } = selectedNote;

    const patchMeasuresList = (list: typeof score.measures) =>
      list.map((m, mI) => {
        if (mI !== measureIdx) return m;
        return {
          ...m,
          notes: m.notes.map((n, nI) => {
            if (nI !== noteIdx) return n;
            const nextType = patch.type ?? n.type;
            const nextIsRest = patch.isRest ?? n.isRest;
            const currentPitch = n.pitch ?? { step: 'C', alter: 0, octave: 4 };
            return {
              ...n,
              isRest: nextIsRest,
              type: nextType,
              durationBeats: noteTypeToBeats(nextType, n.dots ?? 0),
              pitch: nextIsRest
                ? undefined
                : {
                    step: patch.step ?? currentPitch.step,
                    alter: patch.alter ?? currentPitch.alter ?? 0,
                    octave: patch.octave ?? currentPitch.octave,
                  },
            };
          }),
        };
      });

    if (score.parts && score.parts.length > 0 && partIdx !== undefined) {
      const nextParts = score.parts.map((p, pI) =>
        pI === partIdx ? { ...p, measures: patchMeasuresList(p.measures) } : p
      );
      const nextPrimaryMeasures = nextParts[0]?.measures ?? score.measures;
      onChangeScore(
        rebuildScoreWithMusicXml({ ...score, parts: nextParts, measures: nextPrimaryMeasures })
      );
      return;
    }

    const nextMeasures = patchMeasuresList(score.measures);
    onChangeScore(rebuildScoreWithMusicXml({ ...score, measures: nextMeasures }));
  };

  const updateTempo = (bpm: number) => {
    const clamped = Math.max(40, Math.min(220, bpm || 100));
    onChangeScore(rebuildScoreWithMusicXml({ ...score, tempoBpm: clamped }));
  };

  const downloadMusicXml = () => {
    const blob = new Blob([score.musicXml], {
      type: 'application/vnd.recordare.musicxml+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (score.title || 'partitur').toLowerCase().replace(/[^a-z0-9]+/gi, '_');
    a.href = url;
    a.download = `${safeName}.musicxml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openInMuseScore = async () => {
    if (isOpeningMuseScore) return;
    setIsOpeningMuseScore(true);
    setMuseScoreNotice(null);
    try {
      const res = await fetch('/api/desktop/open-in-musescore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: score.title,
          musicXml: score.musicXml,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Konnte nicht an MuseScore übergeben werden.');
      }
      if (data.openedInMuseScore) {
        setMuseScoreNotice({
          kind: 'success',
          text: `In MuseScore geöffnet (${data.filePath}).`,
        });
      } else {
        setMuseScoreNotice({
          kind: 'info',
          text:
            data.message ||
            `MusicXML gespeichert (${data.filePath}). Bitte über „.musicxml exportieren“ öffnen oder den MuseScore-Pfad in den Einstellungen angeben.`,
        });
      }
    } catch (err) {
      setMuseScoreNotice({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Übergabe an MuseScore fehlgeschlagen. Bitte „.musicxml exportieren“ verwenden.',
      });
    } finally {
      setIsOpeningMuseScore(false);
    }
  };

  const copyMusicXml = async () => {
    await navigator.clipboard.writeText(score.musicXml);
    setCopiedXml(true);
    setTimeout(() => setCopiedXml(false), 1800);
  };

  const selectedNoteObj = useMemo(() => {
    if (!selectedNote) return null;
    if (score.parts && score.parts.length > 0 && selectedNote.partIdx !== undefined) {
      return (
        score.parts[selectedNote.partIdx]?.measures[selectedNote.measureIdx]?.notes[
          selectedNote.noteIdx
        ] ?? null
      );
    }
    return score.measures[selectedNote.measureIdx]?.notes[selectedNote.noteIdx] ?? null;
  }, [score, selectedNote]);

  const totalNotesCount = useMemo(() => {
    if (score.parts && score.parts.length > 0) {
      return score.parts.reduce(
        (pAcc, p) => pAcc + p.measures.reduce((acc, m) => acc + m.notes.length, 0),
        0
      );
    }
    return score.measures.reduce((acc, m) => acc + m.notes.length, 0);
  }, [score]);

  const totalStavesCount = useMemo(() => {
    if (score.parts && score.parts.length > 0) {
      return score.parts.reduce((acc, p) => acc + Math.max(1, p.staffCount || 1), 0);
    }
    return 1;
  }, [score]);

  const effectiveTableMeasures = useMemo(() => {
    if (score.parts && score.parts.length > 0) {
      const clampedIdx = Math.min(tablePartIdx, score.parts.length - 1);
      return score.parts[clampedIdx]?.measures ?? score.measures;
    }
    return score.measures;
  }, [score, tablePartIdx]);

  const effectiveCompletedPages = completedPdfPages ?? processedPdfPages;
  const isPickerPageProcessed = processedPdfPages.includes(pickerPage);
  const isPickerPageCompleted = effectiveCompletedPages.includes(pickerPage);
  const currentThumb = thumbCache[pickerPage] ?? null;
  const sortedProcessedPages = useMemo(
    () => [...effectiveCompletedPages].sort((a, b) => a - b),
    [effectiveCompletedPages]
  );

  return (
    <>
      {/* Main / Left: Score Preview (replaces Overlay Editor in Step 15) */}
      <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col bg-slate-100">
        <div className="flex-1 min-h-0 flex flex-col bg-white overflow-hidden">
          {/* Preview Toolbar (matches GuidedOverlayCanvas toolbar pattern) */}
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                Partitur-Vorschau
              </h3>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-600 truncate tabular-nums">
                {score.measures.length} Takte · {totalNotesCount} Noten/Pausen
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Vollbild beenden (Esc)' : 'Vollbild öffnen'}
                aria-label={isFullscreen ? 'Vollbild beenden' : 'Vollbild öffnen'}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer transition-colors"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleFullscreenPanel}
                aria-pressed={isFullscreenPanelOpen}
                title={
                  isFullscreenPanelOpen
                    ? 'Schritt-Menü einklappen'
                    : 'Schritt-Menü ausklappen'
                }
                aria-label={
                  isFullscreenPanelOpen
                    ? 'Schritt-Menü einklappen'
                    : 'Schritt-Menü ausklappen'
                }
                className={`p-1.5 border rounded-lg cursor-pointer transition-colors ${
                  isFullscreenPanelOpen
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isFullscreenPanelOpen ? (
                  <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Scrollable Preview Area */}
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                Erkannte Noten (Partitur-Vorschau & Export)
              </h4>
              <span className="text-xs text-slate-500">Klicken für optionale Feinkorrektur</span>
            </div>

            <SheetMusicSvg
              score={score}
              activeMeasureIdx={activePos.measureIdx}
              activeNoteIdx={activePos.noteIdx}
              selectedPosition={selectedNote}
              onSelectNote={(mIdx, nIdx, partIdx) =>
                setSelectedNote({ partIdx, measureIdx: mIdx, noteIdx: nIdx })
              }
            />

            {/* Measure Confidence Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
              {score.parts && score.parts.length > 1 && (
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700">Instrumente & Wiedergabe (M = Stumm, S = Solo):</span>
                  <div className="flex flex-wrap gap-1.5">
                    {score.parts.map((p, idx) => {
                      const isMuted = mutedPartIds.includes(p.id);
                      const isSolo = soloPartIds.includes(p.id);
                      const tLabel = getTransposeLabel(p.transpose);
                      const active = Math.min(tablePartIdx, score.parts!.length - 1) === idx;
                      return (
                        <div
                          key={p.id}
                          className={`inline-flex items-center rounded border overflow-hidden ${
                            active ? 'border-blue-700 bg-blue-50' : 'border-slate-300 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setTablePartIdx(idx)}
                            title={`${p.name || p.id}${p.abbreviation ? ` (${p.abbreviation})` : ''}${tLabel ? ` · ${tLabel}` : ''}`}
                            className={`px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                              active ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {p.name || p.id}
                            {tLabel ? ` · ${tLabel}` : ''}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePartMute(p.id)}
                            title={`${p.name || p.id} stummschalten`}
                            aria-pressed={isMuted}
                            className={`px-1.5 py-1 text-[10px] font-bold border-l border-slate-200 cursor-pointer transition-colors ${
                              isMuted
                                ? 'bg-red-600 text-white'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePartSolo(p.id)}
                            title={`${p.name || p.id} solo abspielen`}
                            aria-pressed={isSolo}
                            className={`px-1.5 py-1 text-[10px] font-bold border-l border-slate-200 cursor-pointer transition-colors ${
                              isSolo
                                ? 'bg-amber-500 text-white'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            S
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Takt</th>
                    <th className="py-2 px-3 font-medium">Elemente</th>
                    <th className="py-2 px-3 font-medium">Erkannte Tonfolge</th>
                    <th className="py-2 px-3 font-medium text-right">Sicherheit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {effectiveTableMeasures.map((m, mIdx) => (
                    <tr key={`${m.number}-${mIdx}`} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-900">
                        {m.isPickup ? 'Auftakt' : `Takt ${m.number}`}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">{m.notes.length}</td>
                      <td className="py-2 px-3 font-mono text-slate-700 truncate max-w-[320px]">
                        {m.notes
                          .map((n) =>
                            n.isRest
                              ? `Pause(${n.type})`
                              : `${n.pitch?.step}${
                                  n.pitch?.alter === 1 ? '#' : n.pitch?.alter === -1 ? 'b' : ''
                                }${n.pitch?.octave}`
                          )
                          .join(' · ')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            m.confidence >= 85
                              ? 'text-emerald-700 font-medium'
                              : m.confidence >= 65
                                ? 'text-amber-700 font-medium'
                                : 'text-red-700 font-medium'
                          }
                        >
                          {m.confidence}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* MusicXML Code Output Drawer */}
            {showXmlDrawer && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Generiertes MusicXML 4.0 (MuseScore-kompatibel)
                  </h4>
                  <button
                    type="button"
                    onClick={copyMusicXml}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedXml ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Kopiert</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>XML kopieren</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto max-h-[320px]">
                  {score.musicXml}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Side Menu: "Bestätigte Partitur" (flush right, full height below breadcrumb, drag-resizable) */}
      {isFullscreenPanelOpen && (
        <aside
          style={{ width: `${sidePanelWidth}px` }}
          className="relative shrink-0 h-full min-h-0 max-w-[65vw] bg-white border-l border-slate-200 flex flex-col overflow-hidden"
        >
          {onSidePanelResizePointerDown &&
            onSidePanelResizeDoubleClick &&
            onSidePanelResizeKeyDown && (
              <SidePanelResizeHandle
                width={sidePanelWidth}
                isResizing={isResizingSidePanel}
                onPointerDown={onSidePanelResizePointerDown}
                onDoubleClick={onSidePanelResizeDoubleClick}
                onKeyDown={onSidePanelResizeKeyDown}
              />
            )}
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-800 truncate">
              Schritt 15: Partitur
            </span>
            <button
              type="button"
              onClick={onToggleFullscreenPanel}
              title="Schritt-Menü einklappen"
              aria-label="Schritt-Menü einklappen"
              className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer transition-colors"
            >
              <PanelRightClose className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
            {/* Header: Bestätigte Partitur */}
            <div className="pb-3 border-b border-slate-200 space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Bestätigte Partitur: {score.title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span>{score.composer}</span>
                <span aria-hidden="true">·</span>
                <span>{formatKeySignatureLabel(score.keyFifths)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {score.timeBeats}/{score.timeBeatType}-Takt
                </span>
                <span aria-hidden="true">·</span>
                <span>{score.measures.length} Takte</span>
                {score.parts && score.parts.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {score.parts.length} Instrumente ({totalStavesCount} Systeme)
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{totalNotesCount} Noten/Pausen</span>
              </div>
              {isMultiPagePdf && sortedProcessedPages.length > 0 && (
                <p className="text-[11px] font-mono text-blue-700 pt-0.5 tabular-nums">
                  Zusammengeführte PDF-Seiten: {sortedProcessedPages.join(', ')} (
                  {sortedProcessedPages.length} / {pdfPageCount})
                </p>
              )}
            </div>

            {/* Playback & Export Controls */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 bg-slate-100 rounded-lg px-2.5 py-1.5">
                  <label htmlFor="bpm-input" className="text-xs text-slate-600">
                    BPM
                  </label>
                  <input
                    id="bpm-input"
                    type="number"
                    min={40}
                    max={220}
                    value={score.tempoBpm}
                    onChange={(e) => updateTempo(Number(e.target.value))}
                    className="w-14 text-center text-xs font-mono tabular-nums bg-white border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={togglePlayback}
                  className="flex-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Square className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                      <span>Stopp</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>Anhören</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowXmlDrawer((prev) => !prev)}
                className="w-full px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 whitespace-nowrap cursor-pointer"
              >
                {showXmlDrawer ? 'MusicXML ausblenden' : 'MusicXML anzeigen'}
              </button>

              <button
                type="button"
                onClick={downloadMusicXml}
                className="w-full px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>.musicxml exportieren</span>
              </button>

              <button
                type="button"
                disabled={isOpeningMuseScore}
                onClick={openInMuseScore}
                className="w-full px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              >
                {isOpeningMuseScore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Öffne MuseScore…</span>
                  </>
                ) : (
                  <>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>In MuseScore öffnen</span>
                  </>
                )}
              </button>

              {museScoreNotice && (
                <p
                  className={`text-[11px] leading-snug rounded-lg border p-2.5 break-all ${
                    museScoreNotice.kind === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : museScoreNotice.kind === 'error'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {museScoreNotice.text}
                </p>
              )}
            </div>

            {/* Selected Note Fine-Tuning Inspector */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">Noten-Feinkorrektur</span>
                {selectedNoteObj && selectedNote && (
                  <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                    {score.parts && selectedNote.partIdx !== undefined
                      ? `${score.parts[selectedNote.partIdx]?.name || `P${selectedNote.partIdx + 1}`} · `
                      : ''}
                    {score.measures[selectedNote.measureIdx]?.isPickup
                      ? 'Auftakt'
                      : `Takt ${score.measures[selectedNote.measureIdx]?.number ?? selectedNote.measureIdx + 1}`}{' '}
                    · #{selectedNote.noteIdx + 1}
                  </span>
                )}
              </div>

              {selectedNoteObj && selectedNote ? (
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={selectedNoteObj.isRest}
                      onChange={(e) => updateSelectedNote({ isRest: e.target.checked })}
                      className="accent-blue-700"
                    />
                    Pause
                  </label>

                  {!selectedNoteObj.isRest && selectedNoteObj.pitch && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        aria-label="Tonhöhe"
                        value={selectedNoteObj.pitch.step}
                        onChange={(e) =>
                          updateSelectedNote({ step: e.target.value as Pitch['step'] })
                        }
                        className="text-xs bg-white border border-slate-300 rounded px-2 py-1"
                      >
                        {(['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Vorzeichen"
                        value={selectedNoteObj.pitch.alter ?? 0}
                        onChange={(e) => updateSelectedNote({ alter: Number(e.target.value) })}
                        className="text-xs bg-white border border-slate-300 rounded px-2 py-1"
                      >
                        <option value={0}>♮</option>
                        <option value={1}>♯</option>
                        <option value={-1}>♭</option>
                      </select>

                      <select
                        aria-label="Oktave"
                        value={selectedNoteObj.pitch.octave}
                        onChange={(e) => updateSelectedNote({ octave: Number(e.target.value) })}
                        className="text-xs bg-white border border-slate-300 rounded px-2 py-1 tabular-nums"
                      >
                        {[2, 3, 4, 5, 6].map((oct) => (
                          <option key={oct} value={oct}>
                            Okt. {oct}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Notenwert:</label>
                    <select
                      aria-label="Notenwert"
                      value={selectedNoteObj.type}
                      onChange={(e) => updateSelectedNote({ type: e.target.value as NoteType })}
                      className="w-full text-xs bg-white border border-slate-300 rounded px-2 py-1.5"
                    >
                      {NOTE_TYPES_ORDER.map((t) => (
                        <option key={t} value={t}>
                          {NOTE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Klicke auf eine Note oder Pause in der Partitur-Vorschau, um Tonhöhe oder
                  Notenwert vor dem MuseScore-Export direkt anzupassen.
                </p>
              )}
            </div>

            {/* Multi-Page PDF: "Nächste Seite auswählen" (same selector pattern as Step 1) */}
            {isMultiPagePdf && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-semibold text-slate-900">Nächste Seite auswählen</h4>
                  <p className="text-[11px] text-slate-600">
                    Wähle eine weitere PDF-Seite aus. Nach Bestätigung startet Schritt 2 erneut und
                    die Takte werden angehängt.
                  </p>
                </div>

                {/* Exact Step 1 PDF-Seite picker control */}
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="text-slate-600">PDF-Seite:</span>
                  <button
                    type="button"
                    disabled={pickerPage <= 1 || isNextPageLoading}
                    onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                    aria-label="Vorherige PDF-Seite"
                    className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    ‹
                  </button>
                  <span className="text-slate-800 font-mono">
                    {pickerPage} / {pdfPageCount}
                  </span>
                  <button
                    type="button"
                    disabled={pickerPage >= pdfPageCount || isNextPageLoading}
                    onClick={() => setPickerPage((p) => Math.min(pdfPageCount, p + 1))}
                    aria-label="Nächste PDF-Seite"
                    className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    ›
                  </button>
                </div>

                {/* Thumbnail preview card (matches Step 1) */}
                <div className="relative border border-slate-200 bg-white rounded-md p-2 flex items-center justify-center min-h-[140px] overflow-hidden">
                  {isThumbLoading ? (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400 text-[11px]">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                      <span>Vorschau wird geladen…</span>
                    </div>
                  ) : currentThumb ? (
                    <>
                      <img
                        src={currentThumb}
                        alt={`Vorschau PDF-Seite ${pickerPage}`}
                        className="max-h-40 w-auto object-contain"
                      />
                      {isPickerPageCompleted && (
                        <div
                          className="absolute inset-0 flex items-center justify-center pointer-events-none"
                          aria-label={`Seite ${pickerPage} bereits abgeschlossen`}
                        >
                          <Check
                            className="w-24 h-24 text-emerald-500/60 drop-shadow-[0_1px_4px_rgba(255,255,255,0.9)]"
                            strokeWidth={3}
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      {thumbError || 'Keine Vorschau verfügbar'}
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-600">
                  {isPickerPageCompleted
                    ? `Seite ${pickerPage} ist bereits abgeschlossen (öffnet gespeicherten Stand).`
                    : isPickerPageProcessed
                      ? `Seite ${pickerPage} wurde bereits begonnen (öffnet gespeicherten Stand).`
                      : `Seite ${pickerPage} ist noch nicht bearbeitet (startet ab Schritt 2).`}
                </p>

                {nextPageError && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded p-2">
                    {nextPageError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={isNextPageLoading}
                  onClick={() => onConfirmNextPdfPage(pickerPage)}
                  className="w-full py-2.5 px-3 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  {isNextPageLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Seite {pickerPage} wird vorbereitet…</span>
                    </>
                  ) : isPickerPageProcessed ? (
                    <>
                      <span>Seite {pickerPage} öffnen</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <span>Seite {pickerPage} bestätigen & ab Schritt 2 starten</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
};
