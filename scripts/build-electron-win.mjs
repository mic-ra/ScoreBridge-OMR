import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');
const electronPkgPath = path.join(repoRoot, 'node_modules', 'electron', 'package.json');
const builderCliPath = path.join(repoRoot, 'node_modules', 'electron-builder', 'cli.js');
const appStageDir = path.join(repoRoot, 'dist-electron-app');
const outDir = path.join(repoRoot, 'dist-installer');

if (!fs.existsSync(electronPkgPath)) {
  throw new Error('electron package not found in node_modules. Run npm install first.');
}
if (!fs.existsSync(builderCliPath)) {
  throw new Error('electron-builder CLI not found in node_modules. Run npm install first.');
}
if (!fs.existsSync(path.join(appStageDir, 'package.json'))) {
  throw new Error('dist-electron-app is missing. Run npm run build:desktop first.');
}

const electronPkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf-8'));
const electronVersion = String(electronPkg.version || '').trim();
if (!electronVersion) {
  throw new Error('Could not determine installed Electron version.');
}

const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
const appVersion = String(rootPkg.version || '2.4.0').replace(/^v/i, '');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

console.log(`Packaging ScoreBridge OMR v${appVersion} for Windows x64 (Electron ${electronVersion})...`);
const result = spawnSync(
  process.execPath,
  [
    builderCliPath,
    '--config',
    path.join(repoRoot, 'electron-builder.yml'),
    '--win',
    'portable',
    'nsis',
    '--x64',
    '--publish',
    'never',
    `--config.electronVersion=${electronVersion}`,
    `--config.extraMetadata.version=${appVersion}`,
  ],
  {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: false,
  }
);

if (result.status !== 0) {
  throw new Error(`electron-builder exited with code ${result.status ?? 'unknown'}.`);
}

const exeFiles = fs
  .readdirSync(outDir)
  .filter((name) => name.toLowerCase().endsWith('.exe'))
  .sort();

if (exeFiles.length === 0) {
  throw new Error('No Windows .exe artifacts were generated in dist-installer.');
}

for (const fileName of exeFiles) {
  const fullPath = path.join(outDir, fileName);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
  fs.writeFileSync(`${fullPath}.sha256`, `${hash}  ${fileName}\n`, 'utf-8');
  console.log(`SHA-256: ${hash}  ${fileName}`);
}
