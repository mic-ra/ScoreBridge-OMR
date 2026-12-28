import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BENCHMARK_DIR = path.join(REPO_ROOT, 'benchmarks', 'baseline');
const FIXTURES_DIR = path.join(BENCHMARK_DIR, 'fixtures');
const BINS_DIR = path.join(BENCHMARK_DIR, 'bins');
const SNAPSHOTS_DIR = path.join(BENCHMARK_DIR, 'snapshots');
const WASM_ENTRY = path.join(REPO_ROOT, 'pkg-omr-wasm', 'omr_wasm.js');

const MIN_PIXEL_PARITY = 0.999; // 99.9%

async function loadAdapterModule() {
  const cacheParent = path.join(REPO_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheParent, 'sb-rust-adapter-'));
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
      const expectedBin = zlib.gunzipSync(fs.readFileSync(path.join(BINS_DIR, `${fixtureId}.bin.gz`)));

      const t0 = performance.now();
      const meta = adapter.initSessionFromImage(
        new Uint8Array(pngBytes),
        'image/png',
        snapshot.filename,
        { includePngDataUrl: false }
      );
      const elapsedMs = (performance.now() - t0).toFixed(2);

      const expectedWidth = snapshot.steps.staves.imageWidth;
      const expectedHeight = snapshot.steps.staves.imageHeight;
      if (meta.imageWidth !== expectedWidth || meta.imageHeight !== expectedHeight) {
        failures.push(
          `${fixtureId}: dimension mismatch (got ${meta.imageWidth}x${meta.imageHeight}, expected ${expectedWidth}x${expectedHeight})`
        );
        continue;
      }

      const actualBin = adapter.getSessionBin(meta.sessionId);
      if (actualBin.length !== expectedBin.length) {
        failures.push(
          `${fixtureId}: binary buffer length mismatch (got ${actualBin.length}, expected ${expectedBin.length})`
        );
        continue;
      }

      let matchingPixels = 0;
      for (let i = 0; i < expectedBin.length; i++) {
        if (actualBin[i] === expectedBin[i]) matchingPixels++;
      }
      const parity = matchingPixels / expectedBin.length;
      const parityPct = (parity * 100).toFixed(4);

      console.log(
        `[parity] ${fixtureId}: ${meta.imageWidth}x${meta.imageHeight}, parity=${parityPct}% (${matchingPixels}/${expectedBin.length}), time=${elapsedMs}ms, info="${meta.preprocessingInfo}"`
      );

      if (parity < MIN_PIXEL_PARITY) {
        failures.push(`${fixtureId}: pixel parity ${parityPct}% is below 99.9000%`);
      }
    }

    // Verify bounds error & LRU cache eviction
    let emptyRejected = false;
    try {
      adapter.initSessionFromImage(new Uint8Array(0), 'image/png', 'empty.png');
    } catch {
      emptyRejected = true;
    }
    if (!emptyRejected) {
      failures.push('Expected empty image buffer to be rejected by Rust/WASM.');
    }

    adapter.clearSessions();
    const samplePng = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, 'ode-an-die-freude.png')));
    const ids = [];
    for (let i = 0; i < 9; i++) {
      const m = adapter.initSessionFromImage(samplePng, 'image/png', `lru-${i}.png`);
      ids.push(m.sessionId);
    }
    if (adapter.getSessionCount() !== 8 || adapter.hasSession(ids[0]) || !adapter.hasSession(ids[8])) {
      failures.push('Rust/WASM LRU session cache did not enforce max=8 eviction.');
    }

    if (failures.length > 0) {
      console.error('Increment 2 preprocessing parity FAILED:\n - ' + failures.join('\n - '));
      process.exit(1);
    }

    console.log('Increment 2 preprocessing parity PASSED (>= 99.9% pixel parity + exact dimensions).');
  } finally {
    cleanup();
  }
}

await main();
