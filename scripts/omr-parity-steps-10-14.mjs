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

async function loadBundledModules() {
  const cacheParent = path.join(REPO_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheParent, 'sb-rust-adapter-steps1014-'));
  const adapterFile = path.join(tmpDir, 'rustOmrAdapter.mjs');
  const workerFile = path.join(tmpDir, 'rustOmrWorker.mjs');
  const workerClientFile = path.join(tmpDir, 'rustOmrWorkerClient.mjs');
  try {
    await Promise.all([
      esbuild.build({
        entryPoints: [path.join(REPO_ROOT, 'src', 'omr', 'rustOmrAdapter.ts')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node22',
        outfile: adapterFile,
        logLevel: 'silent',
      }),
      esbuild.build({
        entryPoints: [path.join(REPO_ROOT, 'src', 'omr', 'rustOmrWorker.ts')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node22',
        outfile: workerFile,
        logLevel: 'silent',
      }),
      esbuild.build({
        entryPoints: [path.join(REPO_ROOT, 'src', 'omr', 'rustOmrWorkerClient.ts')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node22',
        outfile: workerClientFile,
        logLevel: 'silent',
      }),
    ]);
    const [adapterMod, workerClientMod] = await Promise.all([
      import(pathToFileURL(adapterFile).href),
      import(pathToFileURL(workerClientFile).href),
    ]);
    return {
      adapterMod,
      workerClientMod,
      workerUrl: pathToFileURL(workerFile),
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

function compareArcs(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'kind', 'startNoteId', 'endNoteId', 'placement', 'voice']) {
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
    const diff = Math.abs((a.archHeight ?? 0) - (e.archHeight ?? 0));
    if (diff > maxCoordDiff) maxCoordDiff = diff;
    if (diff > COORD_TOLERANCE_PX) {
      errs.push(`${label}[${i}].archHeight: got ${a.archHeight}, expected ${e.archHeight}`);
    }
  }
  return { errs, maxCoordDiff };
}

function compareAccidentals(label, actual, expected) {
  const errs = [];
  if (actual.length !== expected.length) {
    errs.push(`${label}.length: got ${actual.length}, expected ${expected.length}`);
    return { errs };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'localAccidental']) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(
          `${label}[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`
        );
      }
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
  }
  return { errs };
}

function compareLyricBands(label, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    errs.push(
      `${label}.keys: got ${JSON.stringify(actualKeys)}, expected ${JSON.stringify(expectedKeys)}`
    );
    return { errs, maxCoordDiff };
  }
  for (const sysId of expectedKeys) {
    const ab = actual[sysId];
    const eb = expected[sysId];
    for (const key of ['topY', 'bottomY']) {
      const diff = Math.abs((ab[key] ?? 0) - (eb[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${label}[${sysId}].${key}: got ${ab[key]}, expected ${eb[key]}`);
      }
    }
    const aRows = ab.rows ?? [];
    const eRows = eb.rows ?? [];
    if (aRows.length !== eRows.length) {
      errs.push(`${label}[${sysId}].rows.length: got ${aRows.length}, expected ${eRows.length}`);
      continue;
    }
    for (let i = 0; i < eRows.length; i++) {
      const ar = aRows[i];
      const er = eRows[i];
      if (ar.systemId !== er.systemId) {
        errs.push(
          `${label}[${sysId}].rows[${i}].systemId: got ${JSON.stringify(ar.systemId)}, expected ${JSON.stringify(er.systemId)}`
        );
      }
      if (JSON.stringify(ar.verses) !== JSON.stringify(er.verses)) {
        errs.push(
          `${label}[${sysId}].rows[${i}].verses: got ${JSON.stringify(ar.verses)}, expected ${JSON.stringify(er.verses)}`
        );
      }
      if (JSON.stringify(ar.repeats ?? []) !== JSON.stringify(er.repeats ?? [])) {
        errs.push(
          `${label}[${sysId}].rows[${i}].repeats: got ${JSON.stringify(ar.repeats)}, expected ${JSON.stringify(er.repeats)}`
        );
      }
      for (const key of ['yTop', 'yBottom']) {
        const diff = Math.abs((ar[key] ?? 0) - (er[key] ?? 0));
        if (diff > maxCoordDiff) maxCoordDiff = diff;
        if (diff > COORD_TOLERANCE_PX) {
          errs.push(`${label}[${sysId}].rows[${i}].${key}: got ${ar[key]}, expected ${er[key]}`);
        }
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareClassicalResult(label, actual, expectedSnapshot) {
  const errs = [];
  if (!expectedSnapshot?.ok || !expectedSnapshot?.result) {
    return errs;
  }
  const exp = expectedSnapshot.result;
  for (const key of ['keyFifths', 'timeBeats', 'timeBeatType', 'clef']) {
    if (actual[key] !== exp[key]) {
      errs.push(
        `${label}.${key}: got ${JSON.stringify(actual[key])}, expected ${JSON.stringify(exp[key])}`
      );
    }
  }
  if (actual.measures.length !== exp.measures.length) {
    errs.push(
      `${label}.measures.length: got ${actual.measures.length}, expected ${exp.measures.length}`
    );
    return errs;
  }
  for (let i = 0; i < exp.measures.length; i++) {
    const am = actual.measures[i];
    const em = exp.measures[i];
    for (const key of ['number', 'confidence', 'isPickup', 'implicit', 'noteHint']) {
      if ((am[key] ?? undefined) !== (em[key] ?? undefined)) {
        errs.push(
          `${label}.measures[${i}].${key}: got ${JSON.stringify(am[key])}, expected ${JSON.stringify(em[key])}`
        );
      }
    }
    if (am.notes.length !== em.notes.length) {
      errs.push(
        `${label}.measures[${i}].notes.length: got ${am.notes.length}, expected ${em.notes.length}`
      );
      continue;
    }
    for (let j = 0; j < em.notes.length; j++) {
      const an = am.notes[j];
      const en = em.notes[j];
      for (const key of ['id', 'isRest', 'type', 'dots']) {
        if ((an[key] ?? undefined) !== (en[key] ?? undefined)) {
          errs.push(
            `${label}.measures[${i}].notes[${j}].${key}: got ${JSON.stringify(an[key])}, expected ${JSON.stringify(en[key])}`
          );
        }
      }
      if (Math.abs((an.durationBeats ?? 0) - (en.durationBeats ?? 0)) > FLOAT_TOLERANCE) {
        errs.push(
          `${label}.measures[${i}].notes[${j}].durationBeats: got ${an.durationBeats}, expected ${en.durationBeats}`
        );
      }
      if (!samePitch(an.pitch, en.pitch)) {
        errs.push(
          `${label}.measures[${i}].notes[${j}].pitch: got ${JSON.stringify(an.pitch)}, expected ${JSON.stringify(en.pitch)}`
        );
      }
      const ac = an.chordPitches ?? [];
      const ec = en.chordPitches ?? [];
      if (ac.length !== ec.length || ac.some((p, k) => !samePitch(p, ec[k]))) {
        errs.push(
          `${label}.measures[${i}].notes[${j}].chordPitches: got ${JSON.stringify(ac)}, expected ${JSON.stringify(ec)}`
        );
      }
    }
  }
  if (JSON.stringify(actual.diagnostics) !== JSON.stringify(exp.diagnostics)) {
    errs.push(
      `${label}.diagnostics: got ${JSON.stringify(actual.diagnostics)}, expected ${JSON.stringify(exp.diagnostics)}`
    );
  }
  return errs;
}

async function main() {
  if (!fs.existsSync(WASM_ENTRY)) {
    throw new Error(
      `Missing compiled omr-wasm package at ${WASM_ENTRY}. Run: npm run build:wasm`
    );
  }

  const wasmModuleUrl = pathToFileURL(WASM_ENTRY).href;
  const rawWasm = await import(wasmModuleUrl);
  const wasmExports =
    typeof rawWasm.init_session_from_image === 'function' ? rawWasm : rawWasm.default;
  const { adapterMod, workerClientMod, workerUrl, cleanup } = await loadBundledModules();

  try {
    const adapter = adapterMod.createRustOmrAdapter(wasmExports);
    adapter.clearSessions();

    const snapshotFiles = fs
      .readdirSync(SNAPSHOTS_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();

    if (snapshotFiles.length === 0) {
      throw new Error('No Increment 1 baseline snapshots found.');
    }

    const failures = [];
    let workerSmokeFixture = null;

    for (const file of snapshotFiles) {
      const fixtureId = file.replace(/\.json$/, '');
      const snapshot = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, file), 'utf-8'));
      const pngBytes = fs.readFileSync(path.join(FIXTURES_DIR, `${fixtureId}.png`));
      const imageBytes = new Uint8Array(pngBytes);

      const meta = adapter.initSessionFromImage(imageBytes, 'image/png', snapshot.filename, {
        includePngDataUrl: false,
      });

      const systems = snapshot.steps.staves.systems;
      const barlines = snapshot.steps.barlines;
      const clefs = snapshot.steps.clefs;
      const keyFifths = snapshot.steps.keyBoxes.keyFifths;
      const keyBoxes = snapshot.steps.keyBoxes.keyBoxes;
      const timeSignature = snapshot.steps.timeSignatures.timeSignature;
      const timeSignatures = snapshot.steps.timeSignatures.timeSignatures;
      const noteheadsAfterDots = snapshot.steps.beams.noteheadsAfterDots;
      const beams = snapshot.steps.beams.beams;
      const beamSpans = snapshot.steps.beams.beamSpans;
      const rests = snapshot.steps.rests;

      const tArcs0 = performance.now();
      const arcs = adapter.detectArcs(meta.sessionId, systems, barlines, noteheadsAfterDots, beams, {
        existingBeamSpans: beamSpans,
      });
      const arcsMs = (performance.now() - tArcs0).toFixed(2);

      const tAcc0 = performance.now();
      const accidentals = adapter.detectLocalAccidentals(
        meta.sessionId,
        systems,
        barlines,
        noteheadsAfterDots,
        {
          clefs,
          keyFifths,
          keyBoxes,
          timeSignature,
          timeSignatures,
        }
      );
      const accMs = (performance.now() - tAcc0).toFixed(2);

      const tLb0 = performance.now();
      const lyricBands = adapter.detectLyricBands(meta.sessionId, systems, {
        clefs,
        keyBoxes,
        timeSignature,
        timeSignatures,
        barlines,
        noteheads: snapshot.steps.accidentals,
        beams,
        rests,
        arcs: snapshot.steps.arcs,
      });
      const lbMs = (performance.now() - tLb0).toFixed(2);

      const tCls0 = performance.now();
      const classical = adapter.runClassicalOfflineOmr(imageBytes, 'image/png', {
        filename: snapshot.filename,
      });
      const clsMs = (performance.now() - tCls0).toFixed(2);

      // Verify runGuidedGeometryStep dispatch parity for Steps 10, 11, 12
      const step10 = adapter.runGuidedGeometryStep(meta.sessionId, 10, {
        systems,
        barlines,
        noteheads: noteheadsAfterDots,
        beams,
        beamSpans,
      });
      const step11 = adapter.runGuidedGeometryStep(meta.sessionId, 11, {
        systems,
        barlines,
        noteheads: noteheadsAfterDots,
        clefs,
        keyFifths,
        keyBoxes,
        timeSignature,
        timeSignatures,
      });
      const step12 = adapter.runGuidedGeometryStep(meta.sessionId, 12, { systems });

      if (
        JSON.stringify(step10.arcs) !== JSON.stringify(arcs) ||
        JSON.stringify(step11.noteheads) !== JSON.stringify(accidentals) ||
        step12.sessionId !== meta.sessionId
      ) {
        failures.push(`${fixtureId}: runGuidedGeometryStep (10..12) diverged from direct WASM calls.`);
      }

      const arcsCmp = compareArcs(`${fixtureId}.arcs`, arcs, snapshot.steps.arcs);
      const accCmp = compareAccidentals(
        `${fixtureId}.accidentals`,
        accidentals,
        snapshot.steps.accidentals
      );
      const lbCmp = compareLyricBands(
        `${fixtureId}.lyric-bands`,
        lyricBands,
        snapshot.steps['lyric-bands']
      );
      const clsErrs = compareClassicalResult(
        `${fixtureId}.classicalSingleShot`,
        classical,
        snapshot.steps.classicalSingleShot
      );

      failures.push(...arcsCmp.errs, ...accCmp.errs, ...lbCmp.errs, ...clsErrs);

      if (!workerSmokeFixture) {
        workerSmokeFixture = {
          fixtureId,
          filename: snapshot.filename,
          imageBytes,
          systems,
          barlines,
          noteheadsAfterDots,
          beams,
          beamSpans,
          clefs,
          keyFifths,
          keyBoxes,
          timeSignature,
          timeSignatures,
          rests,
          expectedArcs: arcs,
          expectedAccidentals: accidentals,
          expectedLyricBands: lyricBands,
          expectedClassicalMeasures: classical.measures.length,
        };
      }

      const accCount = accidentals.filter((n) => n.localAccidental !== 'none').length;
      const lbRows = Object.values(lyricBands).reduce(
        (sum, b) => sum + (b.rows?.length ?? 0),
        0
      );
      const maxDiff = Math.max(arcsCmp.maxCoordDiff, lbCmp.maxCoordDiff);

      console.log(
        `[steps 10-14 parity] ${fixtureId}: arcs=${arcs.length} (${arcsMs}ms), localAcc=${accCount} (${accMs}ms), lyricBands=${Object.keys(lyricBands).length}/${lbRows} rows (${lbMs}ms), classicalMeasures=${classical.measures.length} (${clsMs}ms), maxCoordDiff=${maxDiff}px`
      );
    }

    // Smoke-test dedicated Node Worker Thread execution against first fixture
    if (workerSmokeFixture) {
      const client = workerClientMod.createRustOmrWorkerClient({
        wasmModuleUrl,
        workerUrl,
      });
      try {
        const wMeta = await client.initSessionFromImage(
          workerSmokeFixture.imageBytes,
          'image/png',
          workerSmokeFixture.filename,
          { includePngDataUrl: false }
        );
        const wArcs = await client.detectArcs(
          wMeta.sessionId,
          workerSmokeFixture.systems,
          workerSmokeFixture.barlines,
          workerSmokeFixture.noteheadsAfterDots,
          workerSmokeFixture.beams,
          { existingBeamSpans: workerSmokeFixture.beamSpans }
        );
        const wAcc = await client.detectLocalAccidentals(
          wMeta.sessionId,
          workerSmokeFixture.systems,
          workerSmokeFixture.barlines,
          workerSmokeFixture.noteheadsAfterDots,
          {
            clefs: workerSmokeFixture.clefs,
            keyFifths: workerSmokeFixture.keyFifths,
            keyBoxes: workerSmokeFixture.keyBoxes,
            timeSignature: workerSmokeFixture.timeSignature,
            timeSignatures: workerSmokeFixture.timeSignatures,
          }
        );
        const wCls = await client.runClassicalOfflineOmr(
          workerSmokeFixture.imageBytes,
          'image/png',
          { filename: workerSmokeFixture.filename }
        );
        const wBin = await client.getSessionBin(wMeta.sessionId);
        if (
          JSON.stringify(wArcs) !== JSON.stringify(workerSmokeFixture.expectedArcs) ||
          JSON.stringify(wAcc) !== JSON.stringify(workerSmokeFixture.expectedAccidentals) ||
          wCls.measures.length !== workerSmokeFixture.expectedClassicalMeasures ||
          wBin.byteLength !== wMeta.imageWidth * wMeta.imageHeight
        ) {
          failures.push(
            `worker-thread smoke test (${workerSmokeFixture.fixtureId}) diverged from direct adapter calls.`
          );
        } else {
          console.log(
            `[worker smoke] ${workerSmokeFixture.fixtureId}: worker_threads omr-wasm round-trip OK (bin=${wBin.byteLength}B).`
          );
        }
      } finally {
        await client.terminate();
      }
    }

    if (failures.length > 0) {
      console.error('Increment 5 Steps 10-14 & classical parity FAILED:\n - ' + failures.join('\n - '));
      process.exit(1);
    }

    console.log(
      'Increment 5 Steps 10-14, classical single-shot, and Node Worker parity PASSED across all baseline fixtures.'
    );
  } finally {
    cleanup();
  }
}

await main();
