import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');
const distSource = path.join(repoRoot, 'dist');
const desktopOutDir = path.join(repoRoot, 'dist-desktop');
const appStageDir = path.join(repoRoot, 'dist-electron-app');
const iconPngSource = path.join(repoRoot, 'electron-resources', 'icon.png');

const requiredFiles = [
  path.join(distSource, 'index.html'),
  path.join(desktopOutDir, 'scorebridge-desktop.mjs'),
  path.join(desktopOutDir, 'electron-main.cjs'),
  path.join(desktopOutDir, 'electron-preload.cjs'),
];

for (const file of requiredFiles) {
  if (!fs.existsSync(file)) {
    throw new Error(`Missing build artifact: ${file}. Run Vite and esbuild steps first.`);
  }
}

const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
const appVersion = String(rootPkg.version || '2.5.1').replace(/^v/i, '');

fs.rmSync(appStageDir, { recursive: true, force: true });
fs.mkdirSync(appStageDir, { recursive: true });
fs.mkdirSync(path.join(appStageDir, 'tessdata'), { recursive: true });
fs.mkdirSync(path.join(appStageDir, 'node_modules'), { recursive: true });

fs.cpSync(distSource, path.join(appStageDir, 'dist'), { recursive: true, force: true });
fs.copyFileSync(
  path.join(desktopOutDir, 'scorebridge-desktop.mjs'),
  path.join(appStageDir, 'scorebridge-desktop.mjs')
);
fs.copyFileSync(
  path.join(desktopOutDir, 'electron-main.cjs'),
  path.join(appStageDir, 'electron-main.cjs')
);
fs.copyFileSync(
  path.join(desktopOutDir, 'electron-preload.cjs'),
  path.join(appStageDir, 'electron-preload.cjs')
);

if (fs.existsSync(iconPngSource)) {
  fs.copyFileSync(iconPngSource, path.join(appStageDir, 'icon.png'));
}

const workerBundleSource = path.join(desktopOutDir, 'rustOmrWorker.mjs');
const hasWorkerBundle = fs.existsSync(workerBundleSource);
if (hasWorkerBundle) {
  fs.copyFileSync(workerBundleSource, path.join(appStageDir, 'rustOmrWorker.mjs'));
}

const wasmPkgSource = path.join(repoRoot, 'pkg-omr-wasm');
if (fs.existsSync(path.join(wasmPkgSource, 'omr_wasm.js'))) {
  fs.cpSync(wasmPkgSource, path.join(appStageDir, 'pkg-omr-wasm'), {
    recursive: true,
    force: true,
  });
}

const copiedPackages = new Set();

function copyRuntimePackageTree(pkgName, searchFromDir) {
  if (copiedPackages.has(pkgName)) return;

  const candidates = [
    path.join(searchFromDir, 'node_modules', pkgName),
    path.join(repoRoot, 'node_modules', pkgName),
  ];
  const srcDir = candidates.find((c) => fs.existsSync(path.join(c, 'package.json')));
  if (!srcDir) {
    throw new Error(`Required offline OCR dependency "${pkgName}" not found in node_modules.`);
  }

  copiedPackages.add(pkgName);
  const dstDir = path.join(appStageDir, 'node_modules', pkgName);
  fs.mkdirSync(path.dirname(dstDir), { recursive: true });
  fs.cpSync(srcDir, dstDir, { recursive: true, force: true, dereference: true });

  const pkgJson = JSON.parse(fs.readFileSync(path.join(srcDir, 'package.json'), 'utf-8'));
  for (const dep of Object.keys(pkgJson.dependencies ?? {})) {
    copyRuntimePackageTree(dep, srcDir);
  }
}

for (const rootRuntimePkg of ['tesseract.js', '@tesseract.js-data/deu', '@tesseract.js-data/eng']) {
  copyRuntimePackageTree(rootRuntimePkg, repoRoot);
}

for (const lang of ['deu', 'eng']) {
  const pkgBase = path.join(appStageDir, 'node_modules', `@tesseract.js-data/${lang}`);
  const candidates = [
    path.join(pkgBase, '4.0.0_best_int', `${lang}.traineddata.gz`),
    path.join(pkgBase, '4.0.0', `${lang}.traineddata.gz`),
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) {
    throw new Error(`Offline OCR language file missing for "${lang}".`);
  }
  fs.copyFileSync(found, path.join(appStageDir, 'tessdata', `${lang}.traineddata.gz`));
}

const appManifestPkg = {
  name: 'scorebridge-omr',
  productName: 'ScoreBridge OMR',
  description: 'Offline Standalone Optical Music Recognition Desktop App',
  author: 'ScoreBridge OMR',
  private: true,
  version: appVersion,
  main: 'electron-main.cjs',
  type: 'module',
  dependencies: {
    'tesseract.js': '^7.0.0',
    '@tesseract.js-data/deu': '^1.0.0',
    '@tesseract.js-data/eng': '^1.0.0',
  },
};
fs.writeFileSync(
  path.join(appStageDir, 'package.json'),
  JSON.stringify(appManifestPkg, null, 2) + '\n',
  'utf-8'
);

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const manifestLines = [
  '# ScoreBridge OMR Standalone Integrity Manifest (SHA-256)',
  `${sha256File(path.join(appStageDir, 'scorebridge-desktop.mjs'))}  scorebridge-desktop.mjs`,
  ...(hasWorkerBundle
    ? [`${sha256File(path.join(appStageDir, 'rustOmrWorker.mjs'))}  rustOmrWorker.mjs`]
    : []),
  `${sha256File(path.join(appStageDir, 'electron-main.cjs'))}  electron-main.cjs`,
  `${sha256File(path.join(appStageDir, 'electron-preload.cjs'))}  electron-preload.cjs`,
  `${sha256File(path.join(appStageDir, 'dist', 'index.html'))}  dist/index.html`,
];
fs.writeFileSync(
  path.join(appStageDir, 'manifest.sha256'),
  manifestLines.join('\n') + '\n',
  'utf-8'
);

console.log(
  `Prepared Electron app staging directory dist-electron-app/ (v${appVersion}, ${copiedPackages.size} runtime packages).`
);
