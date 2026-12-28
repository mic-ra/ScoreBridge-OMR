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
const THICKNESS_TOLERANCE = 0.5;

async function loadAdapterModule() {
  const cacheParent = path.join(REPO_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheParent, 'sb-rust-adapter-steps26-'));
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

function compareSystems(fixtureId, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${fixtureId} staves.systems.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'accoladeIndex', 'trackIndex', 'staffGroupType', 'grandStaffGroupId']) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(`${fixtureId} systems[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['leftX', 'rightX', 'leftTopY', 'leftBottomY', 'rightTopY', 'rightBottomY']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${fixtureId} systems[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
    if (Math.abs((a.lineThickness ?? 0) - (e.lineThickness ?? 0)) > THICKNESS_TOLERANCE) {
      errs.push(`${fixtureId} systems[${i}].lineThickness: got ${a.lineThickness}, expected ${e.lineThickness}`);
    }
  }
  return { errs, maxCoordDiff };
}

function compareBarlines(fixtureId, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${fixtureId} barlines.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['id', 'systemId', 'kind']) {
      if (a[key] !== e[key]) {
        errs.push(`${fixtureId} barlines[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    const diff = Math.abs((a.x ?? 0) - (e.x ?? 0));
    if (diff > maxCoordDiff) maxCoordDiff = diff;
    if (diff > COORD_TOLERANCE_PX) {
      errs.push(`${fixtureId} barlines[${i}].x: got ${a.x}, expected ${e.x}`);
    }
  }
  return { errs, maxCoordDiff };
}

function compareClefs(fixtureId, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.length !== expected.length) {
    errs.push(`${fixtureId} clefs.length: got ${actual.length}, expected ${expected.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    for (const key of ['systemId', 'clef']) {
      if (a[key] !== e[key]) {
        errs.push(`${fixtureId} clefs[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['x', 'yTop', 'yBottom', 'width']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${fixtureId} clefs[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareKeySignatures(fixtureId, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  if (actual.keyFifths !== expected.keyFifths) {
    errs.push(`${fixtureId} keyFifths: got ${actual.keyFifths}, expected ${expected.keyFifths}`);
  }
  const aBoxes = actual.keyBoxes ?? [];
  const eBoxes = expected.keyBoxes ?? [];
  if (aBoxes.length !== eBoxes.length) {
    errs.push(`${fixtureId} keyBoxes.length: got ${aBoxes.length}, expected ${eBoxes.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < eBoxes.length; i++) {
    const a = aBoxes[i];
    const e = eBoxes[i];
    for (const key of ['systemId', 'fifths']) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(`${fixtureId} keyBoxes[${i}].${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['x', 'endX', 'yTop', 'yBottom']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${fixtureId} keyBoxes[${i}].${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  }
  return { errs, maxCoordDiff };
}

function compareTimeSignatures(fixtureId, actual, expected) {
  const errs = [];
  let maxCoordDiff = 0;
  const checkItem = (label, a, e) => {
    for (const key of ['systemId', 'beats', 'beatType', 'detectedBy', 'cleared']) {
      if ((a[key] ?? undefined) !== (e[key] ?? undefined)) {
        errs.push(`${fixtureId} ${label}.${key}: got ${JSON.stringify(a[key])}, expected ${JSON.stringify(e[key])}`);
      }
    }
    for (const key of ['x', 'yTop', 'yBottom']) {
      const diff = Math.abs((a[key] ?? 0) - (e[key] ?? 0));
      if (diff > maxCoordDiff) maxCoordDiff = diff;
      if (diff > COORD_TOLERANCE_PX) {
        errs.push(`${fixtureId} ${label}.${key}: got ${a[key]}, expected ${e[key]}`);
      }
    }
  };

  checkItem('timeSignature', actual.timeSignature, expected.timeSignature);
  const aList = actual.timeSignatures ?? [];
  const eList = expected.timeSignatures ?? [];
  if (aList.length !== eList.length) {
    errs.push(`${fixtureId} timeSignatures.length: got ${aList.length}, expected ${eList.length}`);
    return { errs, maxCoordDiff };
  }
  for (let i = 0; i < eList.length; i++) {
    checkItem(`timeSignatures[${i}]`, aList[i], eList[i]);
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

      const t0 = performance.now();
      const systems = adapter.detectStaves(meta.sessionId);
      const barlines = adapter.detectBarlines(meta.sessionId, systems);
      const clefs = adapter.detectClefs(meta.sessionId, systems, barlines);
      const keyRes = adapter.detectKeySignatures(meta.sessionId, systems, barlines, clefs);
      const tsRes = adapter.detectTimeSignatures(meta.sessionId, systems, barlines, {
        keyBoxes: keyRes.keyBoxes,
        clefs,
      });
      const elapsedMs = (performance.now() - t0).toFixed(2);

      // Verify runGuidedGeometryStep parity for Steps 1..5
      const step1 = adapter.runGuidedGeometryStep(meta.sessionId, 1);
      const step2 = adapter.runGuidedGeometryStep(meta.sessionId, 2, { systems });
      const step3 = adapter.runGuidedGeometryStep(meta.sessionId, 3, { systems, barlines });
      const step4 = adapter.runGuidedGeometryStep(meta.sessionId, 4, { systems, barlines, clefs });
      const step5 = adapter.runGuidedGeometryStep(meta.sessionId, 5, {
        systems,
        barlines,
        clefs,
        keyBoxes: keyRes.keyBoxes,
      });
      if (
        JSON.stringify(step1.systems) !== JSON.stringify(systems) ||
        JSON.stringify(step2.barlines) !== JSON.stringify(barlines) ||
        JSON.stringify(step3.clefs) !== JSON.stringify(clefs) ||
        JSON.stringify(step4.keyBoxes) !== JSON.stringify(keyRes.keyBoxes) ||
        JSON.stringify(step5.timeSignatures) !== JSON.stringify(tsRes.timeSignatures)
      ) {
        failures.push(`${fixtureId}: runGuidedGeometryStep output diverged from direct WASM calls.`);
      }

      const sysCmp = compareSystems(fixtureId, systems, snapshot.steps.staves.systems);
      const barCmp = compareBarlines(fixtureId, barlines, snapshot.steps.barlines);
      const clefCmp = compareClefs(fixtureId, clefs, snapshot.steps.clefs);
      const keyCmp = compareKeySignatures(fixtureId, keyRes, snapshot.steps.keyBoxes);
      const tsCmp = compareTimeSignatures(fixtureId, tsRes, snapshot.steps.timeSignatures);

      const fixtureErrs = [
        ...sysCmp.errs,
        ...barCmp.errs,
        ...clefCmp.errs,
        ...keyCmp.errs,
        ...tsCmp.errs,
      ];
      failures.push(...fixtureErrs);

      const maxDiff = Math.max(
        sysCmp.maxCoordDiff,
        barCmp.maxCoordDiff,
        clefCmp.maxCoordDiff,
        keyCmp.maxCoordDiff,
        tsCmp.maxCoordDiff
      );

      console.log(
        `[steps 2-6 parity] ${fixtureId}: systems=${systems.length}, bars=${barlines.length}, clefs=${clefs.length}, fifths=${keyRes.keyFifths}, time=${tsRes.timeSignature.beats}/${tsRes.timeSignature.beatType} (${tsRes.timeSignature.detectedBy}), maxCoordDiff=${maxDiff}px, time=${elapsedMs}ms`
      );
    }

    if (failures.length > 0) {
      console.error('Increment 3 Steps 2-6 parity FAILED:\n - ' + failures.join('\n - '));
      process.exit(1);
    }

    console.log('Increment 3 Steps 2-6 structural JSON parity PASSED across all baseline fixtures.');
  } finally {
    cleanup();
  }
}

await main();
