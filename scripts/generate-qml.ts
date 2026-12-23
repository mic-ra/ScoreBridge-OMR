import fs from 'node:fs';
import path from 'node:path';
import { generateMuseScoreQml } from '../src/utils/pluginTemplates.ts';

const outDir = path.resolve('dist-plugin');
fs.mkdirSync(outDir, { recursive: true });

const qmlContent = generateMuseScoreQml({
  targetMuseScore: '4.4+',
  engineMode: 'classical-cv-offline',
  importBehavior: 'new-score',
  autoQuantize: true,
  includeDynamics: true,
  bridgeEndpoint: '',
  dpiTarget: 300,
  uiLanguage: 'en',
});

const outFile = path.join(outDir, 'ScoreBridgeOMR.qml');
fs.writeFileSync(outFile, qmlContent, 'utf-8');
console.log(`Generated ${outFile} (${Buffer.byteLength(qmlContent, 'utf-8')} bytes)`);
