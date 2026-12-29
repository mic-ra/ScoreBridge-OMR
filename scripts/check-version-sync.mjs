import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^[vV]/, '');
}

const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
const pkgVersion = normalizeVersion(pkgJson.version);

const tauriConf = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'src-tauri', 'tauri.conf.json'), 'utf-8')
);
const tauriVersion = normalizeVersion(tauriConf.version);
const tauriWindowTitle = String(tauriConf?.app?.windows?.[0]?.title || '');

const cargoToml = fs.readFileSync(path.join(repoRoot, 'src-tauri', 'Cargo.toml'), 'utf-8');
const cargoMatch = cargoToml.match(/^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
if (!cargoMatch) {
  throw new Error('Could not parse [package] version from src-tauri/Cargo.toml.');
}
const cargoVersion = normalizeVersion(cargoMatch[1]);

const rustWorkspaceToml = fs.readFileSync(path.join(repoRoot, 'rust', 'Cargo.toml'), 'utf-8');
const rustWorkspaceMatch = rustWorkspaceToml.match(
  /^\[workspace\.package\][\s\S]*?^version\s*=\s*"([^"]+)"/m
);
if (!rustWorkspaceMatch) {
  throw new Error('Could not parse [workspace.package] version from rust/Cargo.toml.');
}
const rustWorkspaceVersion = normalizeVersion(rustWorkspaceMatch[1]);

const mismatches = [];
if (!pkgVersion) mismatches.push('package.json version is empty');
if (tauriVersion !== pkgVersion) {
  mismatches.push(`src-tauri/tauri.conf.json (${tauriVersion}) != package.json (${pkgVersion})`);
}
if (cargoVersion !== pkgVersion) {
  mismatches.push(`src-tauri/Cargo.toml (${cargoVersion}) != package.json (${pkgVersion})`);
}
if (rustWorkspaceVersion !== pkgVersion) {
  mismatches.push(`rust/Cargo.toml (${rustWorkspaceVersion}) != package.json (${pkgVersion})`);
}
if (tauriWindowTitle && !tauriWindowTitle.includes(pkgVersion)) {
  mismatches.push(
    `src-tauri/tauri.conf.json window title ("${tauriWindowTitle}") does not include ${pkgVersion}`
  );
}

const tagFlagIdx = process.argv.indexOf('--tag');
if (tagFlagIdx !== -1) {
  const rawTag = process.argv[tagFlagIdx + 1] || process.env.RELEASE_TAG || '';
  const tagVersion = normalizeVersion(rawTag);
  if (!tagVersion) {
    mismatches.push('Release tag passed to --tag is empty');
  } else if (tagVersion !== pkgVersion) {
    mismatches.push(`Release tag (${rawTag}) != package.json (${pkgVersion})`);
  }
}

if (mismatches.length > 0) {
  console.error('Version consistency check failed:');
  for (const item of mismatches) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log(
  `Version consistency verified: v${pkgVersion} (package.json, rust/Cargo.toml, src-tauri/Cargo.toml, src-tauri/tauri.conf.json)`
);
