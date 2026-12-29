import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BENCHMARK_DIR = path.join(REPO_ROOT, 'benchmarks', 'baseline');
const FIXTURES_DIR = path.join(BENCHMARK_DIR, 'fixtures');
const SNAPSHOTS_DIR = path.join(BENCHMARK_DIR, 'snapshots');
const WASM_ENTRY = path.join(REPO_ROOT, 'pkg-omr-wasm', 'omr_wasm.js');

const COORD_TOLERANCE_PX = 2;
const FLOAT_TOLERANCE = 0.5;

async function loadAdapterModule() {
  const cacheParent = path.join(REPO_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheParent, 'sb-rust-adapter-steps79-'));
  const outfile = path.join(tmpDir, 'rustOmrAdapter.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src', 'omr', 'rustOmrAdapter.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      outfile,
      logLevel: 'silent',
    });
    const mod = await import(pathToFileURL(outfile).href);
    return {
      mod,
      cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
    };
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

function samePitch(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.step === b.step && (a.alter ?? 0) === (b.alter ?? 0) && a.octave === b.octave;
}

function compareNoteheads(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of [
      'id',
      'systemId',
      'fill',
      'staffPos',
      'stemDirection',
      'beamLevel',
      'upStemSide',
      'downStemSide',
      'downBeamLevel',
      'dots',
      'noteType',
      'durationBeats',
      'localAccidental',
      'voice',
    ]) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(
          `${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`
        );
      }
    }
    if (JSON.stringify(a.voices ?? undefined) !== JSON.stringify(e.voices ?? undefined)) {
      errs.push(
        `${label}[${i}].voices: got ${JSON.stringify(a.voices)}, expected ${JSON.stringify(e.voices)}`
      );
    }
    if (!samePitch(a.preliminaryPitch, e.preliminaryPitch)) {
      errs.push(
        `${label}[${i}].preliminaryPitch: got ${JSON.stringify(a.preliminaryPitch)}, expected ${JSON.stringify(e.preliminaryPitch)}`
      );
    }
    if (!samePitch(a.finalPitch, e.finalPitch)) {
      errs.push(
        `${label}[${i}].finalPitch: got ${JSON.stringify(a.finalPitch)}, expected ${JSON.stringify(e.finalPitch)}`
      );
    }
    for (const key of ['x', 'y', 'stemLength']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
    if (a.downStemLength !== undefined || e.downStemLength !== undefined) {
      const diff = Math.abs((a.downStemLength ?? 0) - (e.downStemLength ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(
          `${label}[${i}].downStemLength: got ${a.downStemLength}, expected ${e.downStemLength}`
        );
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareLedgerLines(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'staffPos']) {
      if (a[key] !== e[key]) {
        errs.push(`${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['x0', 'x1', 'y']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareBeamSpans(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId']) {
      if (a[key] !== e[key]) {
        errs.push(`${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['startX', 'endX', 'startY', 'endY']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
    const tDiff = Math.abs((a.meanThickness ?? 0) - (e.meanThickness ?? 0));
    if (tDiff > FLOAT_TOLERANCE) {
      errs.push(`${label}[${i}].meanThickness: got ${a.meanThickness}, expected ${e.meanThickness}`);
    }
  }
  return { errs, maxCoordDiff };
}

function compareBeams(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'stemSide', 'beamLevel']) {
      if (a[key] !== e[key]) {
        errs.push(`${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    if (JSON.stringify(a.noteIds) !== JSON.stringify(e.noteIds)) {
      errs.push(`${label}[${i}].noteIds: got ${JSON.stringify(a.noteIds)}, expected ${JSON.stringify(e.noteIds)}`);
    }
    for (const key of ['startX', 'startY', 'endX', 'endY']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareRests(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'restType', 'dots', 'durationBeats', 'voice']) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(`${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['x', 'y']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  }
  return { errs, maxCoordDiff };
}

async function main() {
  if (!fs.existsSync(WASM_ENTRY)) {
    throw new Error(
      `Missing compiled omr-wasm package at ${WASM_ENTRY}. Run: (cd rust && wasm-pack build crates/omr-wasm --target nodejs --out-dir ../../../pkg-omr-wasm)`
    );
  }

  const rawWasm = await import(pathToFileURL(WASM_ENTRY).href);
  const wasmExports =
    typeof rawWasm.init_session_from_image === 'function' ? rawWasm : rawWasm.default;
  const { mod, cleanup } = await loadAdapterModule();

  try {
    const adapter = mod.createRustOmrAdapter(wasmExports);
    adapter.clearSessions();

    const snapshotFiles = fs
      .readdirSync(SNAPSHOTS_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();

    if (snapshotFiles.length === 0) {
      throw new Error('No Increment 1 baseline snapshots found.');
    }

    const failures = [];

    for (const file of snapshotFiles) {
      const fixtureId = file.replace(/\.json$/, '');
      const snapshot = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, file), 'utf-8'));
      const pngBytes = fs.readFileSync(path.join(FIXTURES_DIR, `${fixtureId}.png`));

      const meta = adapter.initSessionFromImage(
        new Uint8Array(pngBytes),
        'image/png',
        snapshot.filename,
        { includePngDataUrl: false }
      );

      // Feed frozen Increment 1 baseline Steps 1-5 geometry so Steps 7-9 parity is isolated cleanly
      const systems = snapshot.steps.staves.systems;
      const barlines = snapshot.steps.barlines;
      const clefs = snapshot.steps.clefs;
      const keyFifths = snapshot.steps.keyBoxes.keyFifths;
      const keyBoxes = snapshot.steps.keyBoxes.keyBoxes;
      const timeSignature = snapshot.steps.timeSignatures.timeSignature;
      const timeSignatures = snapshot.steps.timeSignatures.timeSignatures;

      const t0 = performance.now();
      // Match scripts/omr-benchmark.mjs passing empty arrays for initial existingLedgerLines/existingBeamSpans
      const nhRes = adapter.detectNoteheads(meta.sessionId, systems, barlines, {
        clefs,
        keyFifths,
        keyBoxes,
        timeSignature,
        timeSignatures,
        existingLedgerLines: [],
        existingBeamSpans: [],
      });

      const sbRes = adapter.detectStemsAndBeams(meta.sessionId, systems, nhRes.noteheads, {
        barlines,
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });

      const dotRes = adapter.detectDots(meta.sessionId, systems, sbRes.noteheads, {
        barlines,
        beams: sbRes.beams,
        rests: [],
      });

      const rawRests = adapter.detectRests(meta.sessionId, systems, barlines, dotRes.noteheads, {
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });
      const restDotRes = adapter.detectDots(meta.sessionId, systems, dotRes.noteheads, {
        barlines,
        beams: sbRes.beams,
        rests: rawRests,
      });
      const elapsedMs = (performance.now() - t0).toFixed(2);

      // Smoke-test fresh internal ledger-line and beam-span pre-passes (existing* = undefined)
      const freshNhRes = adapter.detectNoteheads(meta.sessionId, systems, barlines, {
        clefs,
        keyFifths,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });
      if (!Array.isArray(freshNhRes.noteheads) || !Array.isArray(freshNhRes.ledgerLines) || !Array.isArray(freshNhRes.beamSpans)) {
        failures.push(`${fixtureId}: fresh detectNoteheads pre-pass returned invalid structure.`);
      }

      // Verify runGuidedGeometryStep parity for Steps 6..9
      const step6 = adapter.runGuidedGeometryStep(meta.sessionId, 6, {
        systems,
        barlines,
        clefs,
        keyFifths,
        keyBoxes,
        timeSignature,
        timeSignatures,
        ledgerLines: [],
        beamSpans: [],
      });
      const step7 = adapter.runGuidedGeometryStep(meta.sessionId, 7, {
        systems,
        noteheads: nhRes.noteheads,
        barlines,
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });
      const step8 = adapter.runGuidedGeometryStep(meta.sessionId, 8, {
        systems,
        noteheads: sbRes.noteheads,
        barlines,
        beams: sbRes.beams,
      });
      const step9 = adapter.runGuidedGeometryStep(meta.sessionId, 9, {
        systems,
        barlines,
        noteheads: dotRes.noteheads,
        beams: sbRes.beams,
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });

      if (
        JSON.stringify(step6.noteheads) !== JSON.stringify(nhRes.noteheads) ||
        JSON.stringify(step6.ledgerLines) !== JSON.stringify(nhRes.ledgerLines) ||
        JSON.stringify(step6.beamSpans) !== JSON.stringify(nhRes.beamSpans) ||
        JSON.stringify(step7.noteheads) !== JSON.stringify(sbRes.noteheads) ||
        JSON.stringify(step7.beams) !== JSON.stringify(sbRes.beams) ||
        JSON.stringify(step7.beamSpans) !== JSON.stringify(sbRes.beamSpans) ||
        JSON.stringify(step8.noteheads) !== JSON.stringify(dotRes.noteheads) ||
        JSON.stringify(step9.rests) !== JSON.stringify(restDotRes.rests)
      ) {
        failures.push(`${fixtureId}: runGuidedGeometryStep (6..9) diverged from direct WASM calls.`);
      }

      const nhCmp = compareNoteheads(`${fixtureId}.noteheads`, nhRes.noteheads, snapshot.steps.noteheads);
      const llCmp = compareLedgerLines(`${fixtureId}.ledgerLines`, nhRes.ledgerLines, snapshot.steps.ledgerLines);
      const bsCmp = compareBeamSpans(`${fixtureId}.beamSpans`, nhRes.beamSpans, snapshot.steps.beamSpans);
      const bmCmp = compareBeams(`${fixtureId}.beams.beams`, sbRes.beams, snapshot.steps.beams.beams);
      const bmSpansCmp = compareBeamSpans(
        `${fixtureId}.beams.beamSpans`,
        sbRes.beamSpans,
        snapshot.steps.beams.beamSpans
      );
      const nhStemsCmp = compareNoteheads(
        `${fixtureId}.beams.noteheadsAfterStems`,
        sbRes.noteheads,
        snapshot.steps.beams.noteheadsAfterStems
      );
      const nhDotsCmp = compareNoteheads(
        `${fixtureId}.beams.noteheadsAfterDots`,
        dotRes.noteheads,
        snapshot.steps.beams.noteheadsAfterDots
      );
      const restsCmp = compareRests(`${fixtureId}.rests`, restDotRes.rests, snapshot.steps.rests);

      failures.push(
        ...nhCmp.errs,
        ...llCmp.errs,
        ...bsCmp.errs,
        ...bmCmp.errs,
        ...bmSpansCmp.errs,
        ...nhStemsCmp.errs,
        ...nhDotsCmp.errs,
        ...restsCmp.errs
      );

      const maxDiff = Math.max(
        nhCmp.maxCoordDiff,
        llCmp.maxCoordDiff,
        bsCmp.maxCoordDiff,
        bmCmp.maxCoordDiff,
        bmSpansCmp.maxCoordDiff,
        nhStemsCmp.maxCoordDiff,
        nhDotsCmp.maxCoordDiff,
        restsCmp.maxCoordDiff
      );

      const noteDotsCount = dotRes.noteheads.filter((n) => n.dots > 0).length;
      const restDotsCount = restDotRes.rests.filter((r) => r.dots > 0).length;

      console.log(
        `[steps 7-9 parity] ${fixtureId}: noteheads=${nhRes.noteheads.length}, freshLedgers=${freshNhRes.ledgerLines.length}, freshBeamSpans=${freshNhRes.beamSpans.length}, beams=${sbRes.beams.length}, noteDots=${noteDotsCount}, rests=${restDotRes.rests.length} (restDots=${restDotsCount}), maxCoordDiff=${maxDiff}px, time=${elapsedMs}ms`
      );
    }

    if (failures.length > 0) {
      console.error('Increment 4 Steps 7-9 parity FAILED:\n - ' + failures.join('\n - '));
      process.exit(1);
    }

    console.log('Increment 4 Steps 7-9 structural JSON parity PASSED across all baseline fixtures.');
  } finally {
    cleanup();
  }
}

await main();
