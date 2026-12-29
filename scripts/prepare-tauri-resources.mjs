import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..');
const targetDir = path.join(repoRoot, 'src-tauri', 'resources', 'tessdata');
fs.mkdirSync(targetDir, { recursive: true });

for (const lang of ['deu', 'eng']) {
  const pkgBase = path.join(repoRoot, 'node_modules', `@tesseract.js-data/${lang}`);
  const candidates = [
    path.join(pkgBase, '4.0.0_best_int', `${lang}.traineddata.gz`),
    path.join(pkgBase, '4.0.0', `${lang}.traineddata.gz`),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      `Offline OCR language file missing for "${lang}". Run npm install --legacy-peer-deps first.`
    );
  }
  const dest = path.join(targetDir, `${lang}.traineddata.gz`);
  fs.copyFileSync(found, dest);
  const sizeKb = Math.round(fs.statSync(dest).size / 1024);
  console.log(`Staged ${lang}.traineddata.gz -> src-tauri/resources/tessdata/ (${sizeKb} KB)`);
}
