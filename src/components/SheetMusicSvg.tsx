import React from 'react';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';
import { getTransposeLabel } from '../data/instruments.ts';
import type {
  ClefType,
  OmrMeasure,
  OmrNote,
  OmrScoreResult,
  Pitch,
  StaffGroupType,
} from '../types/omr.ts';

interface SheetMusicSvgProps {
  score: OmrScoreResult;
  activeMeasureIdx: number | null;
  activeNoteIdx: number | null;
  selectedPosition: { partIdx?: number; measureIdx: number; noteIdx: number } | null;
  onSelectNote: (measureIdx: number, noteIdx: number, partIdx?: number) => void;
}

const STEP_INDEX: Record<Pitch['step'], number> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
};

// Returns diatonic step offset relative to bottom staff line (0 = bottom line, 8 = top line)
function pitchToStaffPos(pitch: Pitch, clef: ClefType): number {
  const diatonic = pitch.octave * 7 + STEP_INDEX[pitch.step];
  // Treble bottom line = E4 (4*7 + 2 = 30)
  // Alto bottom line = F3 (3*7 + 3 = 24)
  // Bass bottom line = G2 (2*7 + 4 = 18)
  const base = clef === 'bass' ? 18 : clef === 'alto' ? 24 : 30;
  return diatonic - base;
}

const SHARP_POSITIONS_TREBLE = [8, 5, 9, 6, 3, 7, 4]; // F5, C5, G5, D5, A4, E5, B4
const FLAT_POSITIONS_TREBLE = [4, 7, 3, 6, 2, 5, 1]; // B4, E5, A4, D5, G4, C5, F4
const SHARP_POSITIONS_ALTO = [7, 4, 8, 5, 2, 6, 3];
const FLAT_POSITIONS_ALTO = [3, 6, 2, 5, 1, 4, 0];
const SHARP_POSITIONS_BASS = [6, 3, 7, 4, 1, 5, 2];
const FLAT_POSITIONS_BASS = [2, 5, 1, 4, 0, 3, -1];

function getKeySignaturePositions(fifths: number, clef: ClefType): number[] {
  const keyCount = Math.abs(fifths);
  if (keyCount === 0) return [];
  if (fifths >= 0) {
    return (
      clef === 'bass'
        ? SHARP_POSITIONS_BASS
        : clef === 'alto'
          ? SHARP_POSITIONS_ALTO
          : SHARP_POSITIONS_TREBLE
    ).slice(0, keyCount);
  }
  return (
    clef === 'bass'
      ? FLAT_POSITIONS_BASS
      : clef === 'alto'
        ? FLAT_POSITIONS_ALTO
        : FLAT_POSITIONS_TREBLE
  ).slice(0, keyCount);
}

interface RenderStave {
  key: string;
  partIdx: number;
  staffNum: number;
  name: string;
  abbreviation?: string;
  transposeLabel?: string | null;
  clef: ClefType;
  keyFifths: number;
  staffGroupType: StaffGroupType;
  grandStaffKey?: string;
  isGrandPrimary: boolean;
  measures: OmrMeasure[];
}

export const SheetMusicSvg: React.FC<SheetMusicSvgProps> = ({
  score,
  activeMeasureIdx,
  activeNoteIdx,
  selectedPosition,
  onSelectNote,
}) => {
  const uiLanguage = useUiLanguage();
  const renderStaves: RenderStave[] = React.useMemo(() => {
    if (score.parts && score.parts.length > 0) {
      const out: RenderStave[] = [];
      score.parts.forEach((part, partIdx) => {
        const sc = Math.max(1, part.staffCount || 1);
        const tLabel = getTransposeLabel(part.transpose, uiLanguage);
        for (let s = 0; s < sc; s++) {
          out.push({
            key: `${part.id}-s${s + 1}`,
            partIdx,
            staffNum: s + 1,
            name: part.name,
            abbreviation: part.abbreviation,
            transposeLabel: tLabel,
            clef: part.staveClefs?.[s] ?? part.clef,
            keyFifths: part.staveKeyFifths?.[s] ?? part.keyFifths,
            staffGroupType: part.staffGroupType,
            grandStaffKey: sc >= 2 ? part.id : undefined,
            isGrandPrimary: s === 0,
            measures: part.measures,
          });
        }
      });
      if (out.length > 0) return out;
    }
    return [
      {
        key: 'P1-s1',
        partIdx: 0,
        staffNum: 1,
        name: '',
        clef: score.clef,
        keyFifths: score.keyFifths,
        staffGroupType: 'single',
        isGrandPrimary: true,
        measures: score.measures,
      },
    ];
  }, [score]);

  const isMultiStaff = renderStaves.length >= 2;
  const totalMeasures = Math.max(
    score.measures.length,
    ...renderStaves.map((rs) => rs.measures.length),
    0
  );
  const measuresPerSystem = isMultiStaff && renderStaves.length >= 4 ? 3 : 4;
  const systemChunks: { startIndex: number; count: number }[] = [];
  for (let i = 0; i < totalMeasures; i += measuresPerSystem) {
    systemChunks.push({
      startIndex: i,
      count: Math.min(measuresPerSystem, totalMeasures - i),
    });
  }

  const maxLyricVerses = React.useMemo(() => {
    let maxV = 0;
    for (const rs of renderStaves) {
      for (const m of rs.measures) {
        for (const n of m.notes) {
          if ((n.staff ?? 1) !== rs.staffNum || !n.lyrics) continue;
          for (const ly of n.lyrics) {
            if (ly.verse > maxV) maxV = ly.verse;
          }
        }
      }
    }
    return maxV;
  }, [renderStaves]);

  const seenFirstVerse = new Set<number>();

  const lineGap = 11;
  const staveHeight = 4 * lineGap;
  const extraLyricsHeight = maxLyricVerses > 0 ? maxLyricVerses * 15 + 8 : 0;
  const staveRowPitch = (isMultiStaff ? 96 : 148) + extraLyricsHeight;
  const topMargin = 36;
  const systemGap = isMultiStaff ? 44 : 0;
  const systemBlockHeight = isMultiStaff
    ? renderStaves.length * staveRowPitch + systemGap
    : 148 + extraLyricsHeight;

  const svgWidth = 960;
  const svgHeight = Math.max(
    220,
    topMargin + systemChunks.length * systemBlockHeight + 28
  );
  const leftX = isMultiStaff ? 124 : 32;
  const rightX = svgWidth - 28;
  const maxKeyCount = Math.max(
    ...renderStaves.map((rs) => Math.abs(rs.keyFifths)),
    0
  );

  // Precompute bracket runs `[`, system runs `|`, and grand-staff runs `{` on renderStaves
  const bracketRuns: Array<{ startIdx: number; endIdx: number }> = [];
  const systemRuns: Array<{ startIdx: number; endIdx: number }> = [];
  if (isMultiStaff) {
    let runStart = -1;
    renderStaves.forEach((rs, idx) => {
      if (rs.staffGroupType === 'bracket') {
        if (runStart === -1) runStart = idx;
      } else {
        if (runStart !== -1 && idx - 1 > runStart) {
          bracketRuns.push({ startIdx: runStart, endIdx: idx - 1 });
        }
        runStart = -1;
      }
    });
    if (runStart !== -1 && renderStaves.length - 1 > runStart) {
      bracketRuns.push({ startIdx: runStart, endIdx: renderStaves.length - 1 });
    }

    let sysStart = -1;
    renderStaves.forEach((rs, idx) => {
      if (rs.staffGroupType === 'system') {
        if (sysStart === -1) sysStart = idx;
      } else {
        if (sysStart !== -1 && idx - 1 > sysStart) {
          systemRuns.push({ startIdx: sysStart, endIdx: idx - 1 });
        }
        sysStart = -1;
      }
    });
    if (sysStart !== -1 && renderStaves.length - 1 > sysStart) {
      systemRuns.push({ startIdx: sysStart, endIdx: renderStaves.length - 1 });
    }
  }

  const grandRuns: Array<{
    key: string;
    name: string;
    abbreviation?: string;
    transposeLabel?: string | null;
    startIdx: number;
    endIdx: number;
  }> = [];
  if (isMultiStaff) {
    const byGrand = new Map<string, number[]>();
    renderStaves.forEach((rs, idx) => {
      if (rs.grandStaffKey) {
        const arr = byGrand.get(rs.grandStaffKey) ?? [];
        arr.push(idx);
        byGrand.set(rs.grandStaffKey, arr);
      }
    });
    byGrand.forEach((idxs, gKey) => {
      if (idxs.length >= 2) {
        grandRuns.push({
          key: gKey,
          name: renderStaves[idxs[0]].name,
          abbreviation: renderStaves[idxs[0]].abbreviation,
          transposeLabel: renderStaves[idxs[0]].transposeLabel,
          startIdx: idxs[0],
          endIdx: idxs[idxs.length - 1],
        });
      }
    });
  }

  return (
    <div className="w-full overflow-x-auto bg-white border border-slate-200 rounded-lg">
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full min-w-[740px] h-auto select-none"
        role="img"
        aria-label={`Notenvorschau: ${score.title}`}
      >
        <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="#ffffff" />

        {systemChunks.map((chunk, chunkIdx) => {
          const isFirst = chunkIdx === 0;
          const chunkBaseTop = topMargin + chunkIdx * systemBlockHeight + 28;
          const getStaveTop = (staveIdx: number) => chunkBaseTop + staveIdx * staveRowPitch;

          let cursorX = leftX + 44;
          if (maxKeyCount > 0) cursorX += maxKeyCount * 11 + 8;
          if (isFirst) cursorX += 28;

          const usableWidth = rightX - cursorX;
          const measureWidth = usableWidth / Math.max(1, chunk.count);

          const firstStaveTop = getStaveTop(0);
          const lastStaveBottom = getStaveTop(renderStaves.length - 1) + staveHeight;

          return (
            <g key={`chunk-${chunkIdx}`}>
              {/* Continuous Left Accolade Spine + Brackets + Braces + Labels */}
              {isMultiStaff && (
                <g>
                  <line
                    x1={leftX}
                    y1={firstStaveTop}
                    x2={leftX}
                    y2={lastStaveBottom}
                    stroke="#0f172a"
                    strokeWidth={1.8}
                  />

                  {bracketRuns.map((br, bIdx) => {
                    const yTop = getStaveTop(br.startIdx);
                    const yBot = getStaveTop(br.endIdx) + staveHeight;
                    const bx = leftX - 10;
                    const serif = 6;
                    return (
                      <path
                        key={`br-${chunkIdx}-${bIdx}`}
                        d={`M ${bx + serif} ${yTop - 3} L ${bx} ${yTop - 3} L ${bx} ${yBot + 3} L ${bx + serif} ${yBot + 3}`}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}

                  {grandRuns.map((gr) => {
                    const yTop = getStaveTop(gr.startIdx);
                    const yBot = getStaveTop(gr.endIdx) + staveHeight;
                    const midY = (yTop + yBot) / 2;
                    const h = yBot - yTop;
                    const xEdge = leftX - 5;
                    const bulge = Math.min(13, Math.max(8, h * 0.085));
                    const tipX = xEdge - bulge * 1.15;
                    const pathD = `M ${xEdge} ${yTop} C ${xEdge - bulge} ${yTop + h * 0.08}, ${xEdge - bulge * 0.25} ${midY - h * 0.14}, ${tipX} ${midY} C ${xEdge - bulge * 0.25} ${midY + h * 0.14}, ${xEdge - bulge} ${yBot - h * 0.08}, ${xEdge} ${yBot}`;
                    return (
                      <g key={`gr-${chunkIdx}-${gr.key}`}>
                        <path
                          d={pathD}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                        />
                        {gr.name && (
                          <text
                            x={leftX - 24}
                            y={midY + 4}
                            textAnchor="end"
                            fontSize={12}
                            fontWeight={600}
                            fontFamily="Georgia, serif"
                            fill="#0f172a"
                          >
                            {((isFirst ? gr.name : gr.abbreviation || gr.name) || '').slice(0, 14)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Shared group barlines across bracket/grand-staff runs */}
                  {Array.from({ length: chunk.count }, (_, localMIdx) => {
                    const globalMIdx = chunk.startIndex + localMIdx;
                    const bx = cursorX + (localMIdx + 1) * measureWidth;
                    const sw = globalMIdx === totalMeasures - 1 ? 2.6 : 1.1;
                    return (
                      <g key={`gbar-${chunkIdx}-${localMIdx}`}>
                        {bracketRuns.map((br, bIdx) => (
                          <line
                            key={`gbr-${bIdx}`}
                            x1={bx}
                            y1={getStaveTop(br.startIdx)}
                            x2={bx}
                            y2={getStaveTop(br.endIdx) + staveHeight}
                            stroke="#0f172a"
                            strokeWidth={sw}
                          />
                        ))}
                        {systemRuns.map((sr, sIdx) => (
                          <line
                            key={`gsy-${sIdx}`}
                            x1={bx}
                            y1={getStaveTop(sr.startIdx)}
                            x2={bx}
                            y2={getStaveTop(sr.endIdx) + staveHeight}
                            stroke="#0f172a"
                            strokeWidth={sw}
                          />
                        ))}
                        {grandRuns.map((gr) => (
                          <line
                            key={`ggr-${gr.key}`}
                            x1={bx}
                            y1={getStaveTop(gr.startIdx)}
                            x2={bx}
                            y2={getStaveTop(gr.endIdx) + staveHeight}
                            stroke="#0f172a"
                            strokeWidth={sw}
                          />
                        ))}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Render each stave in this system chunk */}
              {renderStaves.map((stave, staveIdx) => {
                const staffTop = getStaveTop(staveIdx);
                const staffBottom = staffTop + staveHeight;
                const keyPositions = getKeySignaturePositions(stave.keyFifths, stave.clef);
                const staveMeasures = Array.from(
                  { length: chunk.count },
                  (_, localMIdx) => stave.measures[chunk.startIndex + localMIdx]
                );

                // Compute unified beat timeline width per measure across ALL staves in this column
                const colMaxBeats = Array.from({ length: chunk.count }, (_, localMIdx) => {
                  const gIdx = chunk.startIndex + localMIdx;
                  let maxB = score.timeBeats * (4 / score.timeBeatType);
                  renderStaves.forEach((otherStave) => {
                    const om = otherStave.measures[gIdx];
                    if (!om) return;
                    const laneBeats = new Map<string, number>();
                    om.notes.forEach((n) => {
                      if ((n.staff ?? 1) !== otherStave.staffNum) return;
                      const lk = `${n.voice ?? 1}`;
                      laneBeats.set(lk, (laneBeats.get(lk) ?? 0) + n.durationBeats);
                    });
                    laneBeats.forEach((b) => {
                      if (b > maxB) maxB = b;
                    });
                  });
                  return Math.max(0.25, maxB);
                });

                return (
                  <g key={`st-${chunkIdx}-${stave.key}`}>
                    {/* Instrument label (full name + transposition on system 1, abbreviation on follow-up systems) */}
                    {isMultiStaff && !stave.grandStaffKey && (stave.name || stave.abbreviation) && (
                      <g>
                        <text
                          x={leftX - 20}
                          y={
                            isFirst && stave.transposeLabel
                              ? (staffTop + staffBottom) / 2 - 1
                              : (staffTop + staffBottom) / 2 + 4
                          }
                          textAnchor="end"
                          fontSize={12}
                          fontWeight={600}
                          fontFamily="Georgia, serif"
                          fill="#0f172a"
                        >
                          {(isFirst ? stave.name || stave.abbreviation || '' : stave.abbreviation || stave.name).slice(0, 14)}
                        </text>
                        {isFirst && stave.transposeLabel && (
                          <text
                            x={leftX - 20}
                            y={(staffTop + staffBottom) / 2 + 11}
                            textAnchor="end"
                            fontSize={9}
                            fontWeight={500}
                            fontFamily="system-ui, sans-serif"
                            fill="#64748b"
                          >
                            {stave.transposeLabel}
                          </text>
                        )}
                      </g>
                    )}

                    {/* 5 staff lines */}
                    {[0, 1, 2, 3, 4].map((lineIdx) => (
                      <line
                        key={`line-${lineIdx}`}
                        x1={leftX}
                        y1={staffTop + lineIdx * lineGap}
                        x2={rightX}
                        y2={staffTop + lineIdx * lineGap}
                        stroke="#334155"
                        strokeWidth={1.1}
                      />
                    ))}

                    {/* Opening barline */}
                    {!isMultiStaff && (
                      <line
                        x1={leftX}
                        y1={staffTop}
                        x2={leftX}
                        y2={staffBottom}
                        stroke="#0f172a"
                        strokeWidth={1.5}
                      />
                    )}

                    {/* Clef */}
                    <text
                      x={leftX + 8}
                      y={
                        stave.clef === 'bass'
                          ? staffTop + 31
                          : stave.clef === 'alto'
                            ? staffTop + 35
                            : staffTop + 39
                      }
                      fontSize={stave.clef === 'bass' ? 36 : stave.clef === 'alto' ? 38 : 48}
                      fontFamily="Georgia, serif"
                      fill="#0f172a"
                    >
                      {stave.clef === 'bass' ? '𝄢' : stave.clef === 'alto' ? '𝄡' : '𝄞'}
                    </text>

                    {/* Key Signature */}
                    {keyPositions.map((pos, kIdx) => {
                      const kx = leftX + 46 + kIdx * 11;
                      const ky = staffBottom - pos * (lineGap / 2);
                      return (
                        <text
                          key={`key-${kIdx}`}
                          x={kx}
                          y={ky + 5}
                          fontSize={16}
                          fontWeight={700}
                          fontFamily="Georgia, serif"
                          fill="#0f172a"
                        >
                          {stave.keyFifths >= 0 ? '♯' : '♭'}
                        </text>
                      );
                    })}

                    {/* Time Signature on first system */}
                    {isFirst && (
                      <g
                        transform={`translate(${
                          leftX + 48 + (maxKeyCount > 0 ? maxKeyCount * 11 + 8 : 0)
                        }, 0)`}
                      >
                        <text
                          x={0}
                          y={staffTop + 18}
                          fontSize={20}
                          fontWeight={700}
                          fontFamily="Georgia, serif"
                          fill="#0f172a"
                        >
                          {score.timeBeats}
                        </text>
                        <text
                          x={0}
                          y={staffTop + 40}
                          fontSize={20}
                          fontWeight={700}
                          fontFamily="Georgia, serif"
                          fill="#0f172a"
                        >
                          {score.timeBeatType}
                        </text>
                      </g>
                    )}

                    {/* Measures for this stave */}
                    {(() => {
                      const activeMelismasByVerse = new Map<number, { x1: number; y: number }>();
                      return staveMeasures.map((measure, localMIdx) => {
                      if (!measure) return null;
                      const globalMIdx = chunk.startIndex + localMIdx;
                      const mX = cursorX + localMIdx * measureWidth;
                      const isMeasurePlaying = activeMeasureIdx === globalMIdx;
                      const isLastInChunk = localMIdx === staveMeasures.length - 1;

                      // Collect notes belonging to this staffNum while keeping original note index inside measure.notes
                      const staveEntries: { note: OmrNote; nIdx: number; beat: number }[] = [];
                      const beatCursorByVoice = new Map<number, number>();
                      let staveHasVoice2 = false;
                      measure.notes.forEach((n, nIdx) => {
                        if ((n.staff ?? 1) !== stave.staffNum) return;
                        const v = n.voice ?? 1;
                        if (v === 2) staveHasVoice2 = true;
                        const b = beatCursorByVoice.get(v) ?? 0;
                        staveEntries.push({ note: n, nIdx, beat: b });
                        beatCursorByVoice.set(v, b + n.durationBeats);
                      });

                      const useBeatAlignment = isMultiStaff || staveHasVoice2;
                      const noteSpacing = measureWidth / Math.max(1, staveEntries.length + 0.7);
                      const maxBeats = colMaxBeats[localMIdx] ?? 4;

                      return (
                        <g key={`m-${stave.key}-${measure.number}-${localMIdx}`}>
                          {isMeasurePlaying && (
                            <rect
                              x={mX}
                              y={staffTop - 16}
                              width={measureWidth}
                              height={staveHeight + 32}
                              rx={4}
                              fill="#dbeafe"
                              opacity={0.45}
                            />
                          )}

                          {/* Measure number on top staff only */}
                          {staveIdx === 0 && (
                            <text
                              x={mX + 4}
                              y={staffTop - 12}
                              fontSize={10}
                              fontFamily="JetBrains Mono, monospace"
                              fill="#64748b"
                            >
                              {measure.isPickup
                                ? uiLanguage === 'en'
                                  ? 'Pickup'
                                  : 'Auftakt'
                                : uiLanguage === 'en'
                                  ? `M${measure.number}`
                                  : `T${measure.number}`}
                            </text>
                          )}

                          {/* Chord symbols (harmonies) above staff */}
                          {stave.staffNum === 1 &&
                            measure.harmonies &&
                            measure.harmonies.length > 0 &&
                            measure.harmonies.map((h) => {
                              const hx =
                                mX +
                                18 +
                                (Math.max(0, h.beatOffset) / Math.max(1, maxBeats)) *
                                  Math.max(24, measureWidth - 36);
                              return (
                                <text
                                  key={h.id}
                                  x={hx}
                                  y={staffTop - 24}
                                  fontSize={13}
                                  fontWeight={700}
                                  fontFamily="Inter, system-ui, sans-serif"
                                  fill="#4338ca"
                                  textAnchor="middle"
                                >
                                  {h.parenthesized && !h.displayText.startsWith('(')
                                    ? `(${h.displayText})`
                                    : h.displayText}
                                </text>
                              );
                            })}

                          {staveEntries.map(({ note, nIdx, beat }, sNoteOrder) => {
                            const nx = useBeatAlignment
                              ? mX + 18 + (beat / maxBeats) * Math.max(24, measureWidth - 36)
                              : mX + 18 + sNoteOrder * noteSpacing;
                            const isActiveNote =
                              activeMeasureIdx === globalMIdx &&
                              activeNoteIdx === nIdx &&
                              stave.partIdx === 0;
                            const isSelected =
                              selectedPosition?.measureIdx === globalMIdx &&
                              selectedPosition?.noteIdx === nIdx &&
                              (selectedPosition.partIdx === undefined ||
                                selectedPosition.partIdx === stave.partIdx);

                            const noteColor = isActiveNote
                              ? '#1d4ed8'
                              : isSelected
                                ? '#0369a1'
                                : '#0f172a';

                            if (note.isRest || !note.pitch) {
                              const restSymbol =
                                note.type === 'whole'
                                  ? '𝄻'
                                  : note.type === 'half'
                                    ? '𝄼'
                                    : note.type === 'eighth'
                                      ? '𝄾'
                                      : note.type === '16th'
                                        ? '𝄿'
                                        : note.type === '32nd'
                                          ? '𝅀'
                                          : note.type === '64th'
                                            ? '𝅁'
                                            : '𝄽';
                              const restY =
                                staveHasVoice2 && note.voice === 2
                                  ? staffTop + 37
                                  : staveHasVoice2
                                    ? staffTop + 20
                                    : staffTop + 28;
                              return (
                                <g
                                  key={note.id}
                                  className="cursor-pointer"
                                  onClick={() => onSelectNote(globalMIdx, nIdx, stave.partIdx)}
                                >
                                  <rect
                                    x={nx - 12}
                                    y={staffTop - 10}
                                    width={24}
                                    height={staveHeight + 20}
                                    fill="transparent"
                                  />
                                  {isSelected && (
                                    <rect
                                      x={nx - 11}
                                      y={staffTop - 6}
                                      width={22}
                                      height={staveHeight + 12}
                                      rx={3}
                                      fill="#e0f2fe"
                                      stroke="#0284c7"
                                      strokeWidth={1}
                                    />
                                  )}
                                  <text
                                    x={nx - 5}
                                    y={restY}
                                    fontSize={staveHasVoice2 ? 20 : 24}
                                    fontFamily="Georgia, serif"
                                    fill={noteColor}
                                  >
                                    {restSymbol}
                                  </text>
                                  {note.dots && note.dots > 0 ? (
                                    <circle
                                      cx={nx + 10}
                                      cy={restY - 8}
                                      r={2}
                                      fill={noteColor}
                                    />
                                  ) : null}
                                </g>
                              );
                            }

                            const allPitches = [note.pitch, ...(note.chordPitches ?? [])];
                            const positions = allPitches.map((p) => pitchToStaffPos(p, stave.clef));
                            const primaryPos = positions[0];
                            const stemDown =
                              note.stemDirection === 'down'
                                ? true
                                : note.stemDirection === 'up'
                                  ? false
                                  : staveHasVoice2
                                    ? note.voice === 2
                                    : primaryPos >= 4;
                            const isHollow = note.type === 'whole' || note.type === 'half';
                            const hasStem = note.type !== 'whole' && note.stemDirection !== 'none';

                            const topPos = Math.max(...positions);
                            const bottomPos = Math.min(...positions);
                            const topY = staffBottom - topPos * (lineGap / 2);
                            const bottomY = staffBottom - bottomPos * (lineGap / 2);

                            return (
                              <g
                                key={note.id}
                                className="cursor-pointer"
                                onClick={() => onSelectNote(globalMIdx, nIdx, stave.partIdx)}
                              >
                                <rect
                                  x={nx - 12}
                                  y={staffTop - 16}
                                  width={24}
                                  height={staveHeight + 32}
                                  fill="transparent"
                                />
                                {(isSelected || isActiveNote) && (
                                  <rect
                                    x={nx - 11}
                                    y={Math.min(staffTop, topY) - 8}
                                    width={22}
                                    height={Math.max(staveHeight, bottomY - topY + 24) + 16}
                                    rx={3}
                                    fill={isActiveNote ? '#bfdbfe' : '#e0f2fe'}
                                    opacity={0.55}
                                  />
                                )}

                                {(() => {
                                  const ordered = positions
                                    .map((pos, idx) => ({ pos, idx }))
                                    .sort((a, b) => (stemDown ? b.pos - a.pos : a.pos - b.pos));
                                  const headDx = new Array<number>(allPitches.length).fill(0);
                                  let lastUnshiftedPos: number | null = null;
                                  for (const item of ordered) {
                                    if (
                                      lastUnshiftedPos === null ||
                                      Math.abs(item.pos - lastUnshiftedPos) >= 2
                                    ) {
                                      headDx[item.idx] = 0;
                                      lastUnshiftedPos = item.pos;
                                    } else {
                                      headDx[item.idx] = stemDown ? -10.5 : 10.5;
                                    }
                                  }
                                  return allPitches.map((p, pIdx) => {
                                    const pos = positions[pIdx];
                                    const ny = staffBottom - pos * (lineGap / 2);
                                    const hx = nx + headDx[pIdx];

                                    const ledgerLines: number[] = [];
                                    if (pos <= -2) {
                                      for (let lp = -2; lp >= pos; lp -= 2) {
                                        ledgerLines.push(staffBottom - lp * (lineGap / 2));
                                      }
                                    }
                                    if (pos >= 10) {
                                      for (let lp = 10; lp <= pos; lp += 2) {
                                        ledgerLines.push(staffBottom - lp * (lineGap / 2));
                                      }
                                    }

                                    return (
                                      <g key={`${note.id}-p-${pIdx}`}>
                                        {ledgerLines.map((ly, lIdx) => (
                                          <line
                                            key={`led-${lIdx}`}
                                            x1={hx - 10}
                                            y1={ly}
                                            x2={hx + 10}
                                            y2={ly}
                                            stroke="#334155"
                                            strokeWidth={1.2}
                                          />
                                        ))}

                                        {p.alter !== undefined && p.alter !== 0 && (
                                          <text
                                            x={nx - 15}
                                            y={ny + 4}
                                            fontSize={14}
                                            fontWeight={700}
                                            fill={noteColor}
                                          >
                                            {p.alter > 0 ? '♯' : '♭'}
                                          </text>
                                        )}

                                        <ellipse
                                          cx={hx}
                                          cy={ny}
                                          rx={6}
                                          ry={4.3}
                                          transform={`rotate(-16 ${hx} ${ny})`}
                                          fill={isHollow ? '#ffffff' : noteColor}
                                          stroke={noteColor}
                                          strokeWidth={isHollow ? 1.9 : 1}
                                        />
                                      </g>
                                    );
                                  });
                                })()}

                                {note.dots && note.dots > 0 ? (
                                  <circle
                                    cx={nx + 10}
                                    cy={staffBottom - primaryPos * (lineGap / 2) - 2}
                                    r={2}
                                    fill={noteColor}
                                  />
                                ) : null}

                                {hasStem && (() => {
                                  const stemLen =
                                    note.type === '64th'
                                      ? 44
                                      : note.type === '32nd'
                                        ? 39
                                        : 33;
                                  return (
                                    <line
                                      x1={stemDown ? nx - 5.2 : nx + 5.2}
                                      y1={stemDown ? topY : bottomY}
                                      x2={stemDown ? nx - 5.2 : nx + 5.2}
                                      y2={stemDown ? bottomY + stemLen : topY - stemLen}
                                      stroke={noteColor}
                                      strokeWidth={1.5}
                                    />
                                  );
                                })()}

                                {(note.type === 'eighth' ||
                                  note.type === '16th' ||
                                  note.type === '32nd' ||
                                  note.type === '64th') && (() => {
                                  const flagCount =
                                    note.type === '64th'
                                      ? 4
                                      : note.type === '32nd'
                                        ? 3
                                        : note.type === '16th'
                                          ? 2
                                          : 1;
                                  const stemLen =
                                    note.type === '64th'
                                      ? 44
                                      : note.type === '32nd'
                                        ? 39
                                        : 33;
                                  const flagStep = flagCount >= 3 ? 6.2 : 7.5;
                                  const sx = stemDown ? nx - 5.2 : nx + 5.2;
                                  const ty = stemDown ? bottomY + stemLen : topY - stemLen;
                                  const dir = stemDown ? -1 : 1;
                                  const flagD = (offsetY: number) =>
                                    `M ${sx} ${ty + offsetY} C ${sx + 5.5} ${ty + offsetY + dir * 5.5}, ${sx + 16.5} ${ty + offsetY + dir * 14}, ${sx + 12.5} ${ty + offsetY + dir * 30} C ${sx + 13} ${ty + offsetY + dir * 19.5}, ${sx + 5} ${ty + offsetY + dir * 11.5}, ${sx} ${ty + offsetY + dir * 6.5} Z`;
                                  return (
                                    <g fill={noteColor}>
                                      {Array.from({ length: flagCount }, (_, fIdx) => (
                                        <path key={fIdx} d={flagD(dir * fIdx * flagStep)} />
                                      ))}
                                    </g>
                                  );
                                })()}

                                {note.dynamic && (
                                  <text
                                    x={nx - 5}
                                    y={staffBottom + 24}
                                    fontSize={12}
                                    fontStyle="italic"
                                    fontWeight={700}
                                    fontFamily="Georgia, serif"
                                    fill="#1e293b"
                                  >
                                    {note.dynamic}
                                  </text>
                                )}

                                {note.lyrics &&
                                  note.lyrics.length > 0 &&
                                  note.lyrics.map((ly) => {
                                    const lyY =
                                      staffBottom +
                                      (note.dynamic ? 38 : 26) +
                                      (ly.verse - 1) * 15;
                                    const isCont =
                                      ly.extendType === 'continue' ||
                                      ly.extendType === 'stop' ||
                                      (ly.text.trim() === '' && Boolean(ly.extend));
                                    if (isCont) {
                                      if (ly.extendType === 'continue') {
                                        if (!activeMelismasByVerse.has(ly.verse)) {
                                          activeMelismasByVerse.set(ly.verse, { x1: mX + 2, y: lyY });
                                        }
                                        return null;
                                      }
                                      const start = activeMelismasByVerse.get(ly.verse) ?? {
                                        x1: mX + 2,
                                        y: lyY,
                                      };
                                      activeMelismasByVerse.delete(ly.verse);
                                      const x2 = nx + 6;
                                      if (x2 <= start.x1 + 2) return null;
                                      return (
                                        <line
                                          key={`${note.id}-lyr-ext-${ly.verse}`}
                                          x1={start.x1}
                                          y1={lyY}
                                          x2={x2}
                                          y2={lyY}
                                          stroke="#0f172a"
                                          strokeWidth={1.15}
                                          strokeLinecap="round"
                                        />
                                      );
                                    }

                                    const showVerseNum =
                                      maxLyricVerses > 1 && !seenFirstVerse.has(ly.verse);
                                    if (showVerseNum) seenFirstVerse.add(ly.verse);
                                    const syllableTxt =
                                      ly.syllabic === 'begin' || ly.syllabic === 'middle'
                                        ? `${ly.text}-`
                                        : ly.text;
                                    const label = showVerseNum
                                      ? `${ly.verse}. ${syllableTxt}`
                                      : syllableTxt;
                                    const textRightX = nx + Math.max(8, label.length * 3.4) + 3;
                                    if (ly.extendType === 'start') {
                                      activeMelismasByVerse.set(ly.verse, {
                                        x1: textRightX,
                                        y: lyY,
                                      });
                                    }
                                    return (
                                      <g key={`${note.id}-lyr-${ly.verse}`}>
                                        <text
                                          x={nx}
                                          y={lyY}
                                          textAnchor="middle"
                                          fontSize={11.5}
                                          fontWeight={500}
                                          fontFamily="Georgia, serif"
                                          fill="#0f172a"
                                        >
                                          {label}
                                        </text>
                                        {ly.extend && !ly.extendType && (
                                          <line
                                            x1={textRightX}
                                            y1={lyY}
                                            x2={textRightX + 14}
                                            y2={lyY}
                                            stroke="#0f172a"
                                            strokeWidth={1.15}
                                            strokeLinecap="round"
                                          />
                                        )}
                                      </g>
                                    );
                                  })}
                              </g>
                            );
                          })}

                          {/* Close any melisma line still open at the right edge of a wrapped chunk */}
                          {isLastInChunk &&
                            Array.from(activeMelismasByVerse.entries()).map(([vNum, st]) => (
                              <line
                                key={`mel-open-${stave.key}-${vNum}`}
                                x1={st.x1}
                                y1={st.y}
                                x2={mX + measureWidth - 4}
                                y2={st.y}
                                stroke="#0f172a"
                                strokeWidth={1.15}
                                strokeLinecap="round"
                              />
                            ))}

                          {/* Closing barline */}
                          <line
                            x1={mX + measureWidth}
                            y1={staffTop}
                            x2={mX + measureWidth}
                            y2={staffBottom}
                            stroke="#0f172a"
                            strokeWidth={globalMIdx === totalMeasures - 1 ? 2.8 : 1.2}
                          />
                        </g>
                      );
                      });
                    })()}

                    {/* Ties & Slurs within this stave chunk */}
                    {(() => {
                      type PositionedNote = {
                        x: number;
                        y: number;
                        stemDown: boolean;
                        hasStem: boolean;
                        stemTipY: number;
                        tie?: OmrNote['tie'];
                        slur?: OmrNote['slur'];
                      };
                      const arcPaths: { d: string; key: string }[] = [];
                      const sysHasVoice2 = staveMeasures.some(
                        (m) =>
                          m?.notes.some(
                            (n) => (n.staff ?? 1) === stave.staffNum && n.voice === 2
                          )
                      );

                      ([1, 2] as const).forEach((vNum) => {
                        const vList: PositionedNote[] = [];
                        staveMeasures.forEach((measure, localMIdx) => {
                          if (!measure) return;
                          const mX = cursorX + localMIdx * measureWidth;
                          const staveNotes = measure.notes.filter(
                            (n) => (n.staff ?? 1) === stave.staffNum
                          );
                          const noteSpacing = measureWidth / Math.max(1, staveNotes.length + 0.7);
                          const hasVoice2 = staveNotes.some((n) => n.voice === 2);
                          let b1 = 0;
                          let b2 = 0;
                          const measurePositions: { beat: number; sIdx: number; n: OmrNote }[] = [];
                          staveNotes.forEach((n, sIdx) => {
                            if (n.voice === 2) {
                              measurePositions.push({ beat: b2, sIdx, n });
                              b2 += n.durationBeats;
                            } else {
                              measurePositions.push({ beat: b1, sIdx, n });
                              b1 += n.durationBeats;
                            }
                          });
                          const maxBeats = colMaxBeats[localMIdx] ?? Math.max(b1, b2, 0.25);

                          measurePositions.forEach(({ beat, sIdx, n }) => {
                            if ((n.voice ?? 1) !== vNum || n.isRest || !n.pitch) return;
                            const nx =
                              isMultiStaff || hasVoice2
                                ? mX + 18 + (beat / maxBeats) * Math.max(24, measureWidth - 36)
                                : mX + 18 + sIdx * noteSpacing;
                            const allP = [n.pitch, ...(n.chordPitches ?? [])];
                            const poss = allP.map((p) => pitchToStaffPos(p, stave.clef));
                            const pos = poss[0];
                            const topP = Math.max(...poss);
                            const botP = Math.min(...poss);
                            const ny = staffBottom - pos * (lineGap / 2);
                            const topY = staffBottom - topP * (lineGap / 2);
                            const botY = staffBottom - botP * (lineGap / 2);
                            const stemDown =
                              n.stemDirection === 'down'
                                ? true
                                : n.stemDirection === 'up'
                                  ? false
                                  : hasVoice2
                                    ? n.voice === 2
                                    : pos >= 4;
                            const hasStem = n.type !== 'whole' && n.stemDirection !== 'none';
                            const stemTipY = stemDown ? botY + 33 : topY - 33;
                            vList.push({
                              x: nx,
                              y: ny,
                              stemDown,
                              hasStem,
                              stemTipY,
                              tie: n.tie,
                              slur: n.slur,
                            });
                          });
                        });

                        const getArcAnchor = (
                          pt: PositionedNote,
                          dir: -1 | 1,
                          kind: 'tie' | 'slur',
                          edge: 'start' | 'end'
                        ) => {
                          const stemOnArcSide =
                            pt.hasStem &&
                            ((dir === -1 && !pt.stemDown) || (dir === 1 && pt.stemDown));
                          if (kind === 'slur' && stemOnArcSide) {
                            const stemX = pt.stemDown ? pt.x - 5.2 : pt.x + 5.2;
                            return {
                              x: stemX + (edge === 'start' ? 1 : -1),
                              y: pt.stemTipY + dir * 4,
                            };
                          }
                          const xAdj =
                            kind === 'tie' && stemOnArcSide
                              ? edge === 'start' && !pt.stemDown
                                ? 6.5
                                : edge === 'end' && pt.stemDown
                                  ? -6.5
                                  : edge === 'start'
                                    ? 3
                                    : -3
                              : edge === 'start'
                                ? 3
                                : -3;
                          return {
                            x: pt.x + xAdj,
                            y: pt.y + dir * 7,
                          };
                        };

                        const collectKind = (kind: 'tie' | 'slur') => {
                          let openFrom: PositionedNote | null = null;
                          vList.forEach((pt, idx) => {
                            const val = kind === 'tie' ? pt.tie : pt.slur;
                            if (val === 'stop' || val === 'continue') {
                              const startPt = openFrom ?? {
                                x: Math.max(cursorX + 4, pt.x - 24),
                                y: pt.y,
                                stemDown: pt.stemDown,
                                hasStem: pt.hasStem,
                                stemTipY: pt.stemTipY,
                              };
                              const dir: -1 | 1 = sysHasVoice2
                                ? vNum === 2
                                  ? 1
                                  : -1
                                : startPt.stemDown && pt.stemDown
                                  ? -1
                                  : 1;
                              const a0 = getArcAnchor(startPt, dir, kind, 'start');
                              const a1 = getArcAnchor(pt, dir, kind, 'end');
                              const cx = (a0.x + a1.x) / 2;
                              const arch = Math.min(20, Math.max(10, (a1.x - a0.x) * 0.22));
                              const cy = (a0.y + a1.y) / 2 + dir * arch;
                              arcPaths.push({
                                key: `${stave.key}-${kind}-v${vNum}-${idx}`,
                                d: `M ${a0.x} ${a0.y} Q ${cx} ${cy} ${a1.x} ${a1.y}`,
                              });
                              openFrom = null;
                            }
                            if (val === 'start' || val === 'continue') {
                              openFrom = pt;
                            }
                          });
                          if (openFrom) {
                            const sPt = openFrom as PositionedNote;
                            const dir: -1 | 1 = sysHasVoice2
                              ? vNum === 2
                                ? 1
                                : -1
                              : sPt.stemDown
                                ? -1
                                : 1;
                            const a0 = getArcAnchor(sPt, dir, kind, 'start');
                            const endX = Math.min(rightX - 4, sPt.x + 26);
                            arcPaths.push({
                              key: `${stave.key}-${kind}-v${vNum}-tail`,
                              d: `M ${a0.x} ${a0.y} Q ${(a0.x + endX) / 2} ${a0.y + dir * 10} ${endX} ${a0.y}`,
                            });
                          }
                        };

                        collectKind('tie');
                        collectKind('slur');
                      });

                      return arcPaths.map((a) => (
                        <path
                          key={a.key}
                          d={a.d}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={1.6}
                          strokeLinecap="round"
                        />
                      ));
                    })()}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
