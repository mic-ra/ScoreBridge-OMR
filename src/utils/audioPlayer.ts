import type { InstrumentTranspose, OmrScoreResult, Pitch } from '../types/omr.ts';
import { getInstrumentMidiProgram, getInstrumentTranspose } from '../data/instruments.ts';

const STEP_SEMITONES: Record<Pitch['step'], number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function pitchToFrequency(pitch: Pitch, transpose?: InstrumentTranspose): number {
  const transposeSemitones = transpose
    ? transpose.chromatic + (transpose.octaveChange ?? 0) * 12
    : 0;
  const semitone = STEP_SEMITONES[pitch.step] + (pitch.alter ?? 0);
  const midi = (pitch.octave + 1) * 12 + semitone + transposeSemitones;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getTimbreForMidiProgram(midiProgram?: number): {
  osc1: OscillatorType;
  osc2: OscillatorType;
  osc2Level: number;
  filterMult: number;
} {
  const p = midiProgram ?? 1;
  if (p >= 41 && p <= 52) {
    // Strings / harp: warm sawtooth-lite + subtle octave sine
    return { osc1: 'sawtooth', osc2: 'sine', osc2Level: 0.14, filterMult: 4.5 };
  }
  if (p >= 57 && p <= 64) {
    // Brass: brighter focused tone
    return { osc1: 'sawtooth', osc2: 'triangle', osc2Level: 0.2, filterMult: 5.5 };
  }
  if (p >= 65 && p <= 80) {
    // Woodwinds: smoother sine/triangle blend
    return { osc1: 'sine', osc2: 'triangle', osc2Level: 0.18, filterMult: 3.8 };
  }
  return { osc1: 'triangle', osc2: 'sine', osc2Level: 0.18, filterMult: 6.0 };
}

export interface PlaybackFilterOptions {
  mutedPartIds?: string[];
  soloPartIds?: string[];
}

export class ScoreAudioPlayer {
  private ctx: AudioContext | null = null;
  private timers: number[] = [];
  private isPlaying = false;

  public stop(): void {
    this.isPlaying = false;
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  public play(
    score: OmrScoreResult,
    onProgress: (measureIndex: number | null, noteIndex: number | null) => void,
    onComplete: () => void,
    options: PlaybackFilterOptions = {}
  ): void {
    this.stop();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      onComplete();
      return;
    }

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.isPlaying = true;

    const mutedSet = new Set(options.mutedPartIds ?? []);
    const soloSet = new Set(options.soloPartIds ?? []);
    const hasSolo = soloSet.size > 0;

    const secPerBeat = 60 / Math.max(40, Math.min(220, score.tempoBpm || 100));
    let elapsedSec = 0.05;

    type LaneEvent = {
      mIdx: number;
      nIdx: number;
      emitProgress: boolean;
      audible: boolean;
      startSec: number;
      durSec: number;
      transpose?: InstrumentTranspose;
      midiProgram?: number;
      note: OmrScoreResult['measures'][number]['notes'][number];
    };

    const partsToPlay =
      score.parts && score.parts.length > 0
        ? score.parts
        : [
            {
              id: 'P1',
              name: 'Partitur',
              staffCount: 1,
              staffGroupType: 'single' as const,
              clef: score.clef,
              keyFifths: score.keyFifths,
              measures: score.measures,
            },
          ];

    const measureCount = Math.max(score.measures.length, ...partsToPlay.map((p) => p.measures.length));
    const lanes = new Map<string, LaneEvent[]>();
    const activePlayableTracks = Math.max(
      1,
      partsToPlay.reduce((acc, p) => {
        const audible = hasSolo ? soloSet.has(p.id) : !mutedSet.has(p.id);
        return audible ? acc + Math.max(1, p.staffCount || 1) : acc;
      }, 0)
    );
    const polyphonyGain = Math.min(0.22, 0.28 / Math.sqrt(activePlayableTracks));

    for (let mIdx = 0; mIdx < measureCount; mIdx++) {
      const measureStartSec = elapsedSec;
      let maxMeasureEnd = measureStartSec;
      let progressAssigned = false;

      partsToPlay.forEach((part, pIdx) => {
        const measure = part.measures[mIdx];
        if (!measure) return;
        const staffCount = Math.max(1, part.staffCount || 1);
        const audible = hasSolo ? soloSet.has(part.id) : !mutedSet.has(part.id);
        const partTranspose = part.transpose ?? getInstrumentTranspose(part.name);
        const partMidi = part.midiProgram ?? getInstrumentMidiProgram(part.name);

        for (let staffNum = 1; staffNum <= staffCount; staffNum++) {
          for (const vNum of [1, 2, 3, 4] as const) {
            const laneEntries: { note: (typeof measure.notes)[number]; nIdx: number }[] = [];
            measure.notes.forEach((note, nIdx) => {
              if ((note.staff ?? 1) === staffNum && (note.voice ?? 1) === vNum) {
                laneEntries.push({ note, nIdx });
              }
            });
            if (laneEntries.length === 0) continue;

            const laneKey = `${pIdx}:${staffNum}:${vNum}`;
            const bucket = lanes.get(laneKey) ?? [];
            const shouldEmitProgress = !progressAssigned;
            if (shouldEmitProgress) progressAssigned = true;

            let cursor = measureStartSec;
            for (const entry of laneEntries) {
              const durSec = Math.max(0.1, entry.note.durationBeats * secPerBeat);
              bucket.push({
                mIdx,
                nIdx: entry.nIdx,
                emitProgress: shouldEmitProgress,
                audible,
                startSec: cursor,
                durSec,
                transpose: partTranspose,
                midiProgram: partMidi,
                note: entry.note,
              });
              cursor += durSec;
            }
            lanes.set(laneKey, bucket);
            if (cursor > maxMeasureEnd) maxMeasureEnd = cursor;
          }
        }
      });

      elapsedSec = maxMeasureEnd > measureStartSec
        ? maxMeasureEnd
        : measureStartSec + score.timeBeats * (4 / score.timeBeatType) * secPerBeat;
    }

    const scheduleVoiceEvents = (events: LaneEvent[]) => {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.emitProgress) {
          const uiTimer = window.setTimeout(() => {
            if (this.isPlaying) {
              onProgress(ev.mIdx, ev.nIdx);
            }
          }, Math.round(ev.startSec * 1000));
          this.timers.push(uiTimer);
        }

        if (!ev.audible || ev.note.isRest || !ev.note.pitch) continue;

        // If this note is a continuation/end of an active tie, its sound is already sustained
        const prev = i > 0 ? events[i - 1] : null;
        const continuesPrevTie =
          (ev.note.tie === 'stop' || ev.note.tie === 'continue') &&
          prev &&
          !prev.note.isRest &&
          (prev.note.tie === 'start' || prev.note.tie === 'continue');
        if (continuesPrevTie) continue;

        // Merge duration forward across any tied continuation notes
        let totalDurSec = ev.durSec;
        if (ev.note.tie === 'start') {
          let k = i + 1;
          while (k < events.length) {
            const nxt = events[k];
            if (nxt.note.isRest || (nxt.note.tie !== 'continue' && nxt.note.tie !== 'stop')) {
              break;
            }
            totalDurSec += nxt.durSec;
            if (nxt.note.tie === 'stop') break;
            k++;
          }
        }

        const pitches = [ev.note.pitch, ...(ev.note.chordPitches ?? [])];
        pitches.forEach((p) => {
          this.scheduleTone(
            ctx,
            pitchToFrequency(p, ev.transpose),
            ctx.currentTime + ev.startSec,
            totalDurSec * 0.94,
            polyphonyGain,
            ev.midiProgram
          );
        });
      }
    };

    lanes.forEach((events) => scheduleVoiceEvents(events));

    const endTimer = window.setTimeout(() => {
      this.stop();
      onProgress(null, null);
      onComplete();
    }, Math.round((elapsedSec + 0.15) * 1000));
    this.timers.push(endTimer);
  }

  private scheduleTone(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    peakGain = 0.2,
    midiProgram?: number
  ): void {
    const timbre = getTimbreForMidiProgram(midiProgram);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = timbre.osc1;
    osc1.frequency.setValueAtTime(freq, startTime);

    osc2.type = timbre.osc2;
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4400, freq * timbre.filterMult), startTime);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(timbre.osc2Level, startTime);

    const adjPeak = timbre.osc1 === 'sawtooth' ? peakGain * 0.55 : peakGain;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(adjPeak, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(adjPeak * 0.36, startTime + Math.min(0.25, duration * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.03);
    osc2.stop(startTime + duration + 0.03);
  }
}
