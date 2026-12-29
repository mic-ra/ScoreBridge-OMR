import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const RUST_DIR = path.join(REPO_ROOT, 'rust');
const OUT_DIR = path.join(REPO_ROOT, 'pkg-omr-wasm');
const OPTIONAL = process.argv.includes('--optional');

function hasCommand(cmd) {
  const probe = spawnSync(cmd, ['--version'], {
    stdio: 'ignore',
    shell: false,
  });
  return probe.status === 0;
}

if (!fs.existsSync(path.join(RUST_DIR, 'Cargo.toml'))) {
  console.error(`Missing Rust workspace at ${RUST_DIR}`);
  process.exit(1);
}

if (!hasCommand('wasm-pack')) {
  if (OPTIONAL) {
    console.warn(
      '[build:wasm] wasm-pack not found; skipping optional omr-wasm build. Run "npm run build:wasm" in an environment with Rust + wasm-pack.'
    );
    process.exit(0);
  }
  console.error(
    '[build:wasm] wasm-pack is required to build omr-wasm. Install via https://rustwasm.github.io/wasm-pack/installer/'
  );
  process.exit(1);
}

const args = ['build', 'crates/omr-wasm', '--target', 'nodejs', '--out-dir', OUT_DIR];
console.log(`[build:wasm] Running: wasm-pack ${args.join(' ')}`);

const res = spawnSync('wasm-pack', args, {
  cwd: RUST_DIR,
  stdio: 'inherit',
  shell: false,
});

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
